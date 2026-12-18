package techsparks.lastbundle;

import static org.junit.jupiter.api.Assertions.*;
import java.util.Map;
import org.junit.jupiter.api.Test;
import techsparks.lastbundle.Roles.Permission;
import techsparks.lastbundle.Roles.Role;

class RoleAccessTest {
    @Test void parsesRolesFromHeader() {
        assertEquals(Role.COORDINATOR, Roles.fromHeaders(Map.of("x-lastbundle-role", "COORDINATOR")));
        assertEquals(Role.VOLUNTEER, Roles.parse("volunteer"));
        assertEquals(Role.DONOR, Roles.parse(" Donor "));
        assertNull(Roles.parse("admin"));
        assertNull(Roles.fromHeaders(Map.of()));
    }
    @Test void coordinatorCanDoEverything() {
        for (Permission p : Permission.values()) assertTrue(Roles.can(Role.COORDINATOR, p));
    }
    @Test void volunteerLimits() {
        assertTrue(Roles.can(Role.VOLUNTEER, Permission.ACCEPT_PICKUP));
        assertTrue(Roles.can(Role.VOLUNTEER, Permission.VIEW_APPROX_AREA));
        assertFalse(Roles.can(Role.VOLUNTEER, Permission.CREATE_PICKUP));
        assertFalse(Roles.can(Role.VOLUNTEER, Permission.EXPORT_PROOF));
        assertFalse(Roles.can(Role.VOLUNTEER, Permission.MANAGE_VOLUNTEERS));
    }
    @Test void donorLimits() {
        assertTrue(Roles.can(Role.DONOR, Permission.CREATE_DONATION));
        assertTrue(Roles.can(Role.DONOR, Permission.VIEW_OWN_DONATIONS));
        assertFalse(Roles.can(Role.DONOR, Permission.ACCEPT_PICKUP));
        assertFalse(Roles.can(Role.DONOR, Permission.COMPLETE_HANDOFF));
    }
    @Test void exactAddressOnlyAfterVolunteerAccepts() {
        assertFalse(Roles.canViewExactAddress(Role.VOLUNTEER, true, true, false, false));
        assertTrue(Roles.canViewExactAddress(Role.VOLUNTEER, true, true, true, false));
        assertFalse(Roles.canViewExactAddress(Role.VOLUNTEER, true, false, true, false));
        assertFalse(Roles.canViewExactAddress(Role.DONOR, true, false, true, true));
        assertTrue(Roles.canViewExactAddress(Role.COORDINATOR, true, false, false, false));
    }
    @Test void crossWorkspaceAlwaysDenied() {
        assertFalse(Roles.canViewExactAddress(Role.COORDINATOR, false, true, true, true));
        assertFalse(Roles.canViewPickup(Role.COORDINATOR, false, true, true));
        assertFalse(Roles.canViewPickup(Role.VOLUNTEER, false, true, false));
        assertFalse(Roles.canViewPickup(Role.DONOR, false, false, true));
    }
    @Test void pickupVisibilityByRole() {
        assertTrue(Roles.canViewPickup(Role.COORDINATOR, true, false, false));
        assertTrue(Roles.canViewPickup(Role.VOLUNTEER, true, true, false));
        assertFalse(Roles.canViewPickup(Role.VOLUNTEER, true, false, false));
        assertTrue(Roles.canViewPickup(Role.DONOR, true, false, true));
        assertFalse(Roles.canViewPickup(Role.DONOR, true, false, false));
    }
    @Test void membershipAndKeys() {
        var m = new Roles.WorkspaceMembership("warm-hands", "u1", Role.VOLUNTEER, true);
        assertTrue(Roles.membershipAllows(m, "warm-hands"));
        assertFalse(Roles.membershipAllows(m, "other"));
        assertEquals("WS#warm-hands", Roles.workspacePk("warm-hands"));
        assertEquals("MEMBER#u1", Roles.membershipSk("u1"));
        assertEquals("PICKUP#p1", Roles.pickupSk("p1"));
    }
}
