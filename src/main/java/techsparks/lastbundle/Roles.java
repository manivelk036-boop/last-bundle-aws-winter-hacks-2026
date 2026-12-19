package techsparks.lastbundle;

import java.util.Locale;
import java.util.Map;

/** Role model for Last Bundle accounts.
 * Production identity comes from Amazon Cognito (custom:role + custom:workspaceId claims);
 * until deployment the frontend sends X-LastBundle-Role as a placeholder header.
 * This class is the single source of truth for who may see/do what. */
public final class Roles {
    private Roles() {}

    public enum Role { COORDINATOR, VOLUNTEER, DONOR }

    public record UserAccount(String userId, String name, String contact, Role role) {}
    public record WorkspaceMembership(String workspaceId, String userId, Role role, boolean active) {}

    public enum Permission {
        MANAGE_WORKSPACE, CREATE_PICKUP, OFFER_PICKUP, ACCEPT_PICKUP, COMPLETE_HANDOFF,
        VIEW_EXACT_ADDRESS, VIEW_APPROX_AREA, VIEW_ALL_PICKUPS, VIEW_OWN_DONATIONS,
        CREATE_DONATION, EXPORT_PROOF, MANAGE_VOLUNTEERS
    }

    /** Parse role from Cognito claim or X-LastBundle-Role header; null when absent/unknown. */
    public static Role parse(String value) {
        if (value == null) return null;
        try { return Role.valueOf(value.trim().toUpperCase(Locale.ROOT)); }
        catch (IllegalArgumentException e) { return null; }
    }

    public static Role fromHeaders(Map<String, String> headers) {
        if (headers == null) return null;
        Role r = parse(headers.get("x-lastbundle-role"));
        return r != null ? r : parse(headers.get("X-LastBundle-Role"));
    }

    /** Static permission matrix. Context checks (assigned/own/workspace) are in canAccessPickup. */
    public static boolean can(Role role, Permission p) {
        if (role == null || p == null) return false;
        return switch (role) {
            case COORDINATOR -> true;
            case VOLUNTEER -> switch (p) {
                case ACCEPT_PICKUP, COMPLETE_HANDOFF, VIEW_APPROX_AREA -> true;
                default -> false;
            };
            case DONOR -> switch (p) {
                case CREATE_DONATION, VIEW_OWN_DONATIONS, VIEW_APPROX_AREA -> true;
                default -> false;
            };
        };
    }

    /**
     * Pickup-level access.
     * @param sameWorkspace caller belongs to the pickup's workspace
     * @param assignedVolunteer caller is the offered/assigned volunteer
     * @param accepted pickup has been accepted by that volunteer
     * @param ownDonation caller is the donor who created this donation
     */
    public static boolean canViewExactAddress(Role role, boolean sameWorkspace,
            boolean assignedVolunteer, boolean accepted, boolean ownDonation) {
        if (!sameWorkspace || role == null) return false;
        return switch (role) {
            case COORDINATOR -> true;
            case VOLUNTEER -> assignedVolunteer && accepted;
            case DONOR -> false; // donors track status, never receive handoff address/code
        };
    }

    public static boolean canViewPickup(Role role, boolean sameWorkspace,
            boolean assignedVolunteer, boolean ownDonation) {
        if (!sameWorkspace || role == null) return false;
        return switch (role) {
            case COORDINATOR -> true;
            case VOLUNTEER -> assignedVolunteer;
            case DONOR -> ownDonation;
        };
    }

    public static boolean membershipAllows(WorkspaceMembership m, String workspaceId) {
        return m != null && m.active() && workspaceId != null && workspaceId.equals(m.workspaceId());
    }

    // DynamoDB single-table key patterns (see docs/ROLES_AND_DATABASE.md)
    public static String workspacePk(String workspaceId) { return "WS#" + workspaceId; }
    public static String userPk(String userId) { return "USER#" + userId; }
    public static String membershipSk(String userId) { return "MEMBER#" + userId; }
    public static String pickupSk(String pickupId) { return "PICKUP#" + pickupId; }
    public static String shiftSk(String shiftId) { return "SHIFT#" + shiftId; }
    public static String auditSk(String pickupId, long epochMillis) {
        return "AUDIT#" + pickupId + "#" + epochMillis;
    }
}
