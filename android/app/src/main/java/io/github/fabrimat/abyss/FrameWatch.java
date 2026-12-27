package io.github.fabrimat.abyss;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.view.Display;
import android.view.FrameMetrics;
import android.view.View;
import android.view.Window;
import androidx.webkit.WebViewCompat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.TreeSet;

/**
 * How long the app itself works on a picture, apart from the game. In a web view every picture of the
 * page also goes through the main thread and the drawing thread of the app, which a browser does not need.
 */
class FrameWatch implements Window.OnFrameMetricsAvailableListener {

    private long pictures;
    private long late;
    private long lost;
    private long main;
    private long mainLongest;
    private long drawing;
    private long drawingLongest;
    private long card;

    FrameWatch(Activity activity) {
        HandlerThread thread = new HandlerThread("FrameWatch");
        thread.start();
        activity.getWindow().addOnFrameMetricsAvailableListener(this, new Handler(thread.getLooper()));
    }

    @Override
    public synchronized void onFrameMetricsAvailable(Window window, FrameMetrics m, int missed) {
        long own = m.getMetric(FrameMetrics.INPUT_HANDLING_DURATION) + m.getMetric(FrameMetrics.ANIMATION_DURATION) + m.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION) + m.getMetric(FrameMetrics.DRAW_DURATION);
        long draw = m.getMetric(FrameMetrics.SYNC_DURATION) + m.getMetric(FrameMetrics.COMMAND_ISSUE_DURATION) + m.getMetric(FrameMetrics.SWAP_BUFFERS_DURATION);
        pictures++;
        lost += missed;
        main += own;
        mainLongest = Math.max(mainLongest, own);
        drawing += draw;
        drawingLongest = Math.max(drawingLongest, draw);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            card += Math.max(0, m.getMetric(FrameMetrics.GPU_DURATION));
            if (m.getMetric(FrameMetrics.TOTAL_DURATION) > m.getMetric(FrameMetrics.DEADLINE)) late++;
        }
    }

    synchronized List<String> lines() {
        if (pictures == 0) return List.of("Pictures through the app: none, the web view shows them by itself");
        List<String> out = new ArrayList<>();
        boolean told = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        out.add(String.format(Locale.ROOT, "Pictures through the app: %d, %s of them late, %d not measured", pictures, told ? String.format(Locale.ROOT, "%.1f %%", (100.0 * late) / pictures) : "unknown how many", lost));
        out.add(String.format(Locale.ROOT, "Main thread of the app: %s, drawing thread: %s, graphics card: %s", time(main, mainLongest), time(drawing, drawingLongest), told ? String.format(Locale.ROOT, "%.1f ms", card / 1e6 / pictures) : "unknown"));
        return out;
    }

    private String time(long sum, long longest) {
        return String.format(Locale.ROOT, "%.1f ms on average and %.1f at the longest", sum / 1e6 / pictures, longest / 1e6);
    }

    static List<String> about(Activity a, View view) {
        List<String> out = new ArrayList<>();
        PackageInfo web = WebViewCompat.getCurrentWebViewPackage(a);
        boolean debug = (a.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        out.add("App: " + (debug ? "debuggable" : "not debuggable") + ", web view " + (web == null ? "?" : web.packageName + " " + web.versionName) + ", Android " + Build.VERSION.RELEASE + ", " + Build.MANUFACTURER + " " + Build.MODEL);
        Display d = a.getWindowManager().getDefaultDisplay();
        TreeSet<Integer> rates = new TreeSet<>();
        for (Display.Mode m : d.getSupportedModes()) rates.add(Math.round(m.getRefreshRate()));
        out.add(String.format(Locale.ROOT, "Refresh rate: %.0f now, mode of %.0f, the screen can do %s", d.getRefreshRate(), d.getMode().getRefreshRate(), rates));
        PowerManager power = a.getSystemService(PowerManager.class);
        String heat = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ", heat level " + power.getCurrentThermalStatus() + " of 6" : "";
        out.add("Battery saver: " + (power.isPowerSaveMode() ? "on" : "off") + heat + ", drawn by the graphics card: " + (view.isHardwareAccelerated() ? "yes" : "no") + ", layer type " + view.getLayerType());
        return out;
    }
}
