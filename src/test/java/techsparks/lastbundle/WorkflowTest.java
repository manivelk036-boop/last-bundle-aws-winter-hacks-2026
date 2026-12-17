package techsparks.lastbundle;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.concurrent.atomic.AtomicReference;

class WorkflowTest {
    static final class AdjustableClock extends Clock {
        long now = 1700000000000L;
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return this; }
        public Instant instant() { return Instant.ofEpochMilli(now); }
    }
    static final class TestStore implements Workflow.Store {
        private final AtomicReference<Workflow.State> row = new AtomicReference<>(Workflow.State.empty());
        public Workflow.State read() {return row.get();}
        public boolean replace(long rev, Workflow.State updated) {
            var old = row.get();
            return old.revision()==rev && row.compareAndSet(old, updated);
        }
    }
    final AdjustableClock clock = new AdjustableClock();
    final Workflow w = new Workflow(new TestStore(),clock,12);
    @Test void boundaryAndReassignment() {
        String a=w.run("claim","A",null).pickupCode();
        assertNotNull(a);
        assertEquals("ALREADY_ASSIGNED",w.run("claim","A",null).outcome());
        clock.now+=11999;
        assertEquals("NO_REASSIGNABLE_NO_SHOW",w.run("reassign","B",null).outcome());
        clock.now++;
        assertEquals("CHECK_IN_NOT_AVAILABLE",w.run("check-in","A",null).outcome());
        assertEquals("CHECK_IN_DEADLINE_PASSED",w.run("pickup",null,a).outcome());
        String b=w.run("reassign","B",null).pickupCode();
        assertNotNull(b);assertNotEquals(a,b);
        assertEquals("STALE_CODE",w.run("pickup",null,a).outcome());
        assertEquals("COMPLETED",w.run("pickup",null,b).outcome());
        assertEquals("ALREADY_COMPLETED",w.run("pickup",null,b).outcome());
        assertEquals(1L,w.run("state",null,null).state().events().stream().filter(e->e.type().equals("COMPLETED")).count());
    }
    @Test void checkInPreventsNoShow() {
        var a=w.run("claim","A",null).pickupCode();
        assertEquals("CHECK_IN_NOT_AVAILABLE",w.run("check-in","B",null).outcome());
        assertEquals("CHECKED_IN",w.run("check-in","A",null).outcome());
        clock.now+=86400000;
        assertEquals("NO_REASSIGNABLE_NO_SHOW",w.run("reassign","B",null).outcome());
        assertEquals("COMPLETED",w.run("pickup",null,a).outcome());
    }
    @Test void invalidRequestCannotCompleteAndResetClearsRun() {
        assertEquals("DEMO_VOLUNTEER_A_REQUIRED",w.run("claim","B",null).outcome());
        assertEquals("INVALID_CODE_FORMAT",w.run("pickup",null,"wrong").outcome());
        assertEquals("WRONG_CODE",w.run("pickup",null,"A-0123456789").outcome());
        var a=w.run("claim","A",null);
        assertNotNull(a.pickupCode());
        String view=w.run("state",null,null).body().toString();
        assertFalse(view.contains(a.pickupCode()));
        assertFalse(view.contains(a.state().activeHash()));
        var reset=w.run("reset",null,null);
        assertTrue(reset.state().revision()>a.state().revision());
        assertTrue(reset.state().events().isEmpty());
        assertEquals("WRONG_CODE",w.run("pickup",null,a.pickupCode()).outcome());
    }
}
