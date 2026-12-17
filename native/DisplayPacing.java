package studio.diejing.canvas;

import android.app.Activity;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager.LayoutParams;

// One subscription per resumed canvas. Never change the system display
// settings or ask for a different resolution. All calls are on the UI thread.
public final class DisplayPacing implements DisplayManager.DisplayListener {
    private final Activity activity;
    private final Window window;
    private final DisplayManager manager;
    private final float oldRate;
    private final int oldMode;
    private View canvas;
    private float oldViewRate;
    private boolean active = true;

    private DisplayPacing(Activity activity) {
        this.activity = activity;
        window = activity.getWindow();
        LayoutParams attrs = window.getAttributes();
        oldRate = attrs.preferredRefreshRate;
        oldMode = attrs.preferredDisplayModeId;
        manager = activity.getSystemService(DisplayManager.class);
    }

    public static DisplayPacing begin(Activity activity, View web) {
        DisplayPacing request;
        try {
            request = new DisplayPacing(activity);
        } catch (RuntimeException | LinkageError unavailable) {
            return null;
        }
        try {
            if (request.manager != null) request.manager.registerDisplayListener(request, null);
        } catch (RuntimeException | LinkageError unavailable) {
            // A single request is still useful without display notifications.
        }
        bind(request, web);
        return request;
    }

    public static void bind(DisplayPacing request, View web) {
        if (request == null || !request.active) return;
        request.restoreView();
        if (web != null && Build.VERSION.SDK_INT >= 35) {
            try {
                request.oldViewRate = web.getRequestedFrameRate();
                request.canvas = web;
            } catch (RuntimeException | LinkageError ignored) {}
        } else {
            request.canvas = web;
        }
        request.update();
    }

    private void restoreView() {
        if (canvas != null && Build.VERSION.SDK_INT >= 35) {
            try { canvas.setRequestedFrameRate(oldViewRate); }
            catch (RuntimeException | LinkageError ignored) {}
        }
        canvas = null;
    }

    static Display.Mode fastest(Display.Mode current, Display.Mode[] options) {
        Display.Mode best = current;
        for (Display.Mode mode : options) {
            if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                    && mode.getPhysicalHeight() == current.getPhysicalHeight()
                    && Float.isFinite(mode.getRefreshRate())
                    && mode.getRefreshRate() > best.getRefreshRate()) best = mode;
        }
        return best;
    }

    private void setWindow(float hz, int mode) {
        try {
            LayoutParams attrs = window.getAttributes();
            if (attrs.preferredDisplayModeId == mode && attrs.preferredRefreshRate == hz) return;
            attrs.preferredDisplayModeId = mode;
            attrs.preferredRefreshRate = hz;
            window.setAttributes(attrs);
        } catch (RuntimeException | LinkageError ignored) {}
    }

    @SuppressWarnings("deprecation")
    private void update() {
        if (!active) return;
        try {
            Display display = canvas == null ? null : canvas.getDisplay();
            if (display == null) display = activity.getWindowManager().getDefaultDisplay();
            Display.Mode best = fastest(display.getMode(), display.getSupportedModes());
            float hz = best.getRefreshRate();
            if (!Float.isFinite(hz) || hz <= 0) return;
            // Modern Android can vote for a rate without pinning a mode.
            // Older releases use a supported mode at the current resolution.
            if (Build.VERSION.SDK_INT >= 34) setWindow(hz, 0);
            else setWindow(0, best.getModeId());
            if (canvas != null && Build.VERSION.SDK_INT >= 35 &&
                    canvas.getRequestedFrameRate() != hz) canvas.setRequestedFrameRate(hz);
        } catch (RuntimeException | LinkageError unavailable) {
            // WebView keeps its standard vsync if the device disallows the hint.
        }
    }

    @Override public void onDisplayChanged(int displayId) { update(); }
    @Override public void onDisplayAdded(int displayId) { update(); }
    @Override public void onDisplayRemoved(int displayId) { update(); }

    public static void end(DisplayPacing request) {
        if (request == null || !request.active) return;
        request.active = false;
        try {
            if (request.manager != null) request.manager.unregisterDisplayListener(request);
        } catch (RuntimeException | LinkageError ignored) {}
        request.restoreView();
        request.setWindow(request.oldRate, request.oldMode);
    }
}
