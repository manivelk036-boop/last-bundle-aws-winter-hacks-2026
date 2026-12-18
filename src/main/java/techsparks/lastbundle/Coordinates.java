package techsparks.lastbundle;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Pickup coordinate privacy, mirroring the exact-address rule: exact
 * coordinates are only exposed to the assigned volunteer after acceptance
 * (and to the coordinator who entered them). Every pre-accept / offer /
 * share view gets an approximate point snapped to a ~0.005-degree grid
 * (about 550 m of latitude) plus an explicit approximate flag, so a map can
 * draw an "approximate area" circle instead of a precise pin.
 */
final class Coordinates {
    /** Grid step in degrees for the approximate (pre-accept) point. */
    static final double APPROX_GRID_DEGREES = 0.005;
    /** Suggested radius, in metres, for the approximate-area map circle. */
    static final int APPROX_RADIUS_METERS = 500;

    private Coordinates() {}

    /**
     * A coordinate pair is valid when both values are absent (pickup has no
     * pin yet) or both are present, finite, and in range. A half pair
     * (latitude without longitude or vice versa) is rejected.
     */
    static boolean isValidPair(Double latitude, Double longitude) {
        if (latitude == null && longitude == null) return true;
        if (latitude == null || longitude == null) return false;
        return isValidLatitude(latitude) && isValidLongitude(longitude);
    }

    static boolean isValidLatitude(double latitude) {
        return Double.isFinite(latitude) && latitude >= -90.0 && latitude <= 90.0;
    }

    static boolean isValidLongitude(double longitude) {
        return Double.isFinite(longitude) && longitude >= -180.0 && longitude <= 180.0;
    }

    /**
     * Snap one coordinate to the approximate grid. If the exact value already
     * sits on the grid, nudge by half a step so the approximate point never
     * silently equals the exact point.
     */
    static double approximate(double value, double min, double max) {
        double snapped = Math.round(value / APPROX_GRID_DEGREES) * APPROX_GRID_DEGREES;
        if (Math.abs(snapped - value) < 1e-9) {
            snapped += (snapped + APPROX_GRID_DEGREES / 2.0 <= max)
                ? APPROX_GRID_DEGREES / 2.0
                : -APPROX_GRID_DEGREES / 2.0;
        }
        snapped = Math.max(min, Math.min(max, snapped));
        // Trim binary floating point noise (e.g. 13.085000000000001).
        return Math.round(snapped * 100_000.0) / 100_000.0;
    }

    static double approximateLatitude(double latitude) {
        return approximate(latitude, -90.0, 90.0);
    }

    static double approximateLongitude(double longitude) {
        return approximate(longitude, -180.0, 180.0);
    }

    /**
     * Approximate point for a pair, with a minimum separation from the exact
     * pin: if the snapped point would land within ~110 m of exact on both
     * axes, nudge latitude by half a grid step so the circle centre never
     * effectively coincides with the exact spot.
     */
    static double[] approximatePoint(double latitude, double longitude) {
        double approxLat = approximateLatitude(latitude);
        double approxLng = approximateLongitude(longitude);
        if (Math.abs(approxLat - latitude) < 0.001 && Math.abs(approxLng - longitude) < 0.001) {
            approxLat = approximateLatitude(approxLat
                + (approxLat + APPROX_GRID_DEGREES / 2.0 <= 90.0
                    ? APPROX_GRID_DEGREES / 2.0
                    : -APPROX_GRID_DEGREES / 2.0));
        }
        return new double[] { approxLat, approxLng };
    }

    /**
     * Write the map fields into a pickup view map, matching the frontend
     * geo contract: {@code latitude}/{@code longitude} carry the EXACT pin
     * and are null unless {@code exactVisible}; the approximate area is
     * always available separately as {@code approximate}
     * ({latitude, longitude, radiusMeters}) for the pre-accept map circle,
     * with {@code coordinatesApproximate} telling the UI which to draw.
     * Exact values are never put in the map when not visible. When the
     * pickup has no coordinates, all pin fields are null.
     */
    static void putView(Map<String, Object> view, Double latitude, Double longitude, boolean exactVisible) {
        view.put("approxRadiusMeters", APPROX_RADIUS_METERS);
        if (latitude == null || longitude == null) {
            view.put("latitude", null);
            view.put("longitude", null);
            view.put("approximate", null);
            view.put("coordinatesApproximate", true);
            return;
        }
        double[] approx = approximatePoint(latitude, longitude);
        var approximate = new LinkedHashMap<String, Object>();
        approximate.put("latitude", approx[0]);
        approximate.put("longitude", approx[1]);
        approximate.put("radiusMeters", APPROX_RADIUS_METERS);
        view.put("approximate", approximate);
        if (exactVisible) {
            view.put("latitude", latitude);
            view.put("longitude", longitude);
            view.put("coordinatesApproximate", false);
        } else {
            view.put("latitude", null);
            view.put("longitude", null);
            view.put("coordinatesApproximate", true);
        }
    }

    /** Standalone view map, mainly for tests and the workspace sync list. */
    static Map<String, Object> view(Double latitude, Double longitude, boolean exactVisible) {
        var view = new LinkedHashMap<String, Object>();
        putView(view, latitude, longitude, exactVisible);
        return view;
    }
}
