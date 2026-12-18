package techsparks.lastbundle;

import org.junit.jupiter.api.Test;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OtpServiceTest {

    private final AtomicReference<Instant> now =
            new AtomicReference<>(Instant.parse("2026-12-18T12:00:00Z"));

    private OtpService service() {
        return new OtpService(new ConcurrentHashMap<>(), now::get, new SecureRandom());
    }

    @Test
    void issueGeneratesSixDigitCodeAndStoresOnlyHash() {
        OtpService otp = service();
        OtpService.Issued issued = otp.issue(Roles.Role.VOLUNTEER, "Priya@Example.com");
        assertNotNull(issued);
        assertTrue(issued.plainCodeForDelivery().matches("\\d{6}"));
        OtpService.Challenge stored = otp.storedChallenge(Roles.Role.VOLUNTEER, "priya@example.com");
        assertNotNull(stored);
        assertFalse(stored.codeHash().contains(issued.plainCodeForDelivery()));
        assertEquals(64, stored.codeHash().length(), "SHA-256 hex hash");
        assertEquals(now.get().plusSeconds(OtpService.TTL_SECONDS), issued.expiresAt());
    }

    @Test
    void correctCodeVerifiesOnceOnly() {
        OtpService otp = service();
        String code = otp.issue(Roles.Role.DONOR, "arun@example.com").plainCodeForDelivery();
        assertEquals(OtpService.VerifyResult.OK, otp.verify(Roles.Role.DONOR, "arun@example.com", code));
        assertEquals(OtpService.VerifyResult.ALREADY_USED,
                otp.verify(Roles.Role.DONOR, "arun@example.com", code));
    }

    @Test
    void wrongCodesCountAttemptsAndLock() {
        OtpService otp = service();
        String code = otp.issue(Roles.Role.COORDINATOR, "meena@example.com").plainCodeForDelivery();
        String wrong = code.equals("000000") ? "111111" : "000000";
        for (int i = 1; i < OtpService.MAX_ATTEMPTS; i++) {
            assertEquals(OtpService.VerifyResult.WRONG_CODE,
                    otp.verify(Roles.Role.COORDINATOR, "meena@example.com", wrong));
        }
        assertEquals(OtpService.VerifyResult.LOCKED,
                otp.verify(Roles.Role.COORDINATOR, "meena@example.com", wrong));
        assertEquals(OtpService.VerifyResult.LOCKED,
                otp.verify(Roles.Role.COORDINATOR, "meena@example.com", code),
                "even the right code is refused after lockout");
    }

    @Test
    void expiredCodeIsRejected() {
        OtpService otp = service();
        String code = otp.issue(Roles.Role.VOLUNTEER, "+91 90000 00001").plainCodeForDelivery();
        now.set(now.get().plusSeconds(OtpService.TTL_SECONDS + 1));
        assertEquals(OtpService.VerifyResult.EXPIRED,
                otp.verify(Roles.Role.VOLUNTEER, "+91 90000 00001", code));
    }

    @Test
    void resendCooldownBlocksImmediateReissue() {
        OtpService otp = service();
        assertNotNull(otp.issue(Roles.Role.DONOR, "arun@example.com"));
        assertNull(otp.issue(Roles.Role.DONOR, "arun@example.com"), "cooldown");
        assertTrue(otp.resendSecondsLeft(Roles.Role.DONOR, "arun@example.com") > 0);
        now.set(now.get().plusSeconds(OtpService.RESEND_COOLDOWN_SECONDS + 1));
        assertEquals(0, otp.resendSecondsLeft(Roles.Role.DONOR, "arun@example.com"));
        assertNotNull(otp.issue(Roles.Role.DONOR, "arun@example.com"));
    }

    @Test
    void roleAndContactAreScopedAndUnknownChallengeFails() {
        OtpService otp = service();
        String code = otp.issue(Roles.Role.VOLUNTEER, "priya@example.com").plainCodeForDelivery();
        assertEquals(OtpService.VerifyResult.NO_CHALLENGE,
                otp.verify(Roles.Role.DONOR, "priya@example.com", code),
                "a volunteer code cannot log in as donor");
        assertEquals(OtpService.VerifyResult.NO_CHALLENGE,
                otp.verify(Roles.Role.VOLUNTEER, "other@example.com", code));
        assertNull(otp.issue(null, "priya@example.com"));
        assertNull(otp.issue(Roles.Role.DONOR, " "));
    }
}
