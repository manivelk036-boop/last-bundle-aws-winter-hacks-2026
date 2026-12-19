package techsparks.lastbundle;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * One-time-code (OTP) login service — Gmail-style email/phone code login.
 *
 * Production flow (after AWS deployment):
 *   POST /api/auth/otp/request  { role, contact }
 *     -> issue() creates a code, only its salted SHA-256 hash is stored,
 *        and the plain code is sent by Amazon SES (email) or SNS (SMS).
 *   POST /api/auth/otp/verify   { role, contact, code }
 *     -> verify() checks expiry / attempts / single-use, then the caller
 *        issues a Cognito-backed session for the role home.
 *
 * The plain code is never stored and never returned by an API response.
 * Rules mirror the frontend demo (ui/src/otp.js): 6 digits, 5-minute
 * expiry, 30-second resend cooldown, 5 attempts, single use.
 */
public final class OtpService {

    public static final int CODE_LENGTH = 6;
    public static final long TTL_SECONDS = 5 * 60;
    public static final long RESEND_COOLDOWN_SECONDS = 30;
    public static final int MAX_ATTEMPTS = 5;

    public enum VerifyResult { OK, NO_CHALLENGE, EXPIRED, LOCKED, WRONG_CODE, ALREADY_USED }

    /** Stored challenge: hash only, never the plain code. */
    public record Challenge(String key, String salt, String codeHash,
                            Instant issuedAt, Instant expiresAt,
                            int attempts, boolean used) {}

    /** Result of issue(): the plain code goes to SES/SNS only, never to the client. */
    public record Issued(String key, String plainCodeForDelivery, Instant expiresAt) {}

    private final Map<String, Challenge> store;
    private final Supplier<Instant> clock;
    private final SecureRandom random;

    public OtpService() {
        this(new ConcurrentHashMap<>(), Instant::now, new SecureRandom());
    }

    public OtpService(Map<String, Challenge> store, Supplier<Instant> clock, SecureRandom random) {
        this.store = store;
        this.clock = clock;
        this.random = random;
    }

    static String key(Roles.Role role, String contact) {
        return role.name() + ":" + contact.trim().toLowerCase();
    }

    /**
     * Issue a new code for role+contact. Returns null when the resend
     * cooldown is still running (caller responds 429 with retry seconds).
     */
    public Issued issue(Roles.Role role, String contact) {
        if (role == null || contact == null || contact.isBlank()) return null;
        Instant now = clock.get();
        String key = key(role, contact);
        Challenge existing = store.get(key);
        if (existing != null && !existing.used()
                && now.isBefore(existing.issuedAt().plusSeconds(RESEND_COOLDOWN_SECONDS))) {
            return null;
        }
        String code = String.format("%06d", random.nextInt(1_000_000));
        String salt = HexFormat.of().formatHex(randomBytes(16));
        Challenge challenge = new Challenge(key, salt, hash(salt, code),
                now, now.plusSeconds(TTL_SECONDS), 0, false);
        store.put(key, challenge);
        return new Issued(key, code, challenge.expiresAt());
    }

    /** Seconds until a new code may be requested; 0 when resend is allowed. */
    public long resendSecondsLeft(Roles.Role role, String contact) {
        if (role == null || contact == null) return 0;
        Challenge existing = store.get(key(role, contact));
        if (existing == null || existing.used()) return 0;
        long left = existing.issuedAt().plusSeconds(RESEND_COOLDOWN_SECONDS).getEpochSecond()
                - clock.get().getEpochSecond();
        return Math.max(0, left);
    }

    public VerifyResult verify(Roles.Role role, String contact, String typedCode) {
        if (role == null || contact == null || typedCode == null) return VerifyResult.NO_CHALLENGE;
        String key = key(role, contact);
        Challenge challenge = store.get(key);
        if (challenge == null) return VerifyResult.NO_CHALLENGE;
        if (challenge.used()) return VerifyResult.ALREADY_USED;
        Instant now = clock.get();
        if (now.isAfter(challenge.expiresAt())) return VerifyResult.EXPIRED;
        if (challenge.attempts() >= MAX_ATTEMPTS) return VerifyResult.LOCKED;

        String code = typedCode.replaceAll("\\D", "");
        boolean matches = code.length() == CODE_LENGTH
                && MessageDigest.isEqual(
                        hash(challenge.salt(), code).getBytes(StandardCharsets.UTF_8),
                        challenge.codeHash().getBytes(StandardCharsets.UTF_8));
        if (!matches) {
            int attempts = challenge.attempts() + 1;
            store.put(key, new Challenge(key, challenge.salt(), challenge.codeHash(),
                    challenge.issuedAt(), challenge.expiresAt(), attempts, false));
            return attempts >= MAX_ATTEMPTS ? VerifyResult.LOCKED : VerifyResult.WRONG_CODE;
        }
        store.put(key, new Challenge(key, challenge.salt(), challenge.codeHash(),
                challenge.issuedAt(), challenge.expiresAt(), challenge.attempts(), true));
        return VerifyResult.OK;
    }

    /** Visible for tests: the stored record must never contain the plain code. */
    Challenge storedChallenge(Roles.Role role, String contact) {
        return store.get(key(role, contact));
    }

    private byte[] randomBytes(int length) {
        byte[] bytes = new byte[length];
        random.nextBytes(bytes);
        return bytes;
    }

    static String hash(String salt, String code) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashed = digest.digest((salt + ":" + code).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashed);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}
