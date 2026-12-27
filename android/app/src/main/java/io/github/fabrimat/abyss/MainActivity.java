package io.github.fabrimat.abyss;

import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/** The window of the game. Everything else happens in the page. */
public class MainActivity extends BridgeActivity {

    /** Given by the shortcuts for measuring: the level of graphics to play the fixed scene with. */
    private static final String MEASURE = "measure";
    private static final Set<String> LEVELS = Set.of("low", "medium", "high");
    /** The same city, place, size and season every time, played by the game itself. Also in README.md. */
    private static final String SCENE = "/?debug&auto&meter&seed=7&mass=300&season=summer&fixed=";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShellPlugin.class);
        config = settings();
        super.onCreate(savedInstanceState);
        if (!getIntent().getBooleanExtra("asis", false)) quicken();
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        back();
                    }
                }
            );
    }

    /**
     * Asks for as many pictures per second as the screen can show, because Android may choose fewer without
     * that. With `steady` it asks for 60: if the phone cannot keep up with the screen, that looks calmer.
     */
    private void quicken() {
        Display display = getWindowManager().getDefaultDisplay();
        Display.Mode now = display.getMode();
        Display.Mode best = now;
        boolean steady = getIntent().getBooleanExtra("steady", false);
        for (Display.Mode m : display.getSupportedModes()) {
            if (m.getPhysicalWidth() != now.getPhysicalWidth() || m.getPhysicalHeight() != now.getPhysicalHeight()) continue;
            if (steady ? Math.abs(m.getRefreshRate() - 60) < Math.abs(best.getRefreshRate() - 60) : m.getRefreshRate() > best.getRefreshRate()) best = m;
        }
        WindowManager.LayoutParams p = getWindow().getAttributes();
        p.preferredDisplayModeId = best.getModeId();
        getWindow().setAttributes(p);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM && getBridge() != null) {
            getWindow().setFrameRatePowerSavingsBalanced(false);
            getBridge().getWebView().setRequestedFrameRate(steady ? 60 : View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
        }
    }

    private CapConfig settings() {
        CapConfig.Builder b = new CapConfig.Builder(this)
            .setBackgroundColor("#e2f1df")
            .setInitialFocus(true)
            .setDisplayFeaturesPolyfill(false)
            // Every line in the console would go over the bridge.
            .setLoggingEnabled(false)
            // Only for check.js, which starts the app with it.
            .setWebContentsDebuggingEnabled(getIntent().getBooleanExtra("inspect", false))
            // The page brings no worker, see shell.js.
            .setResolveServiceWorkerRequests(false);
        try {
            JSONObject bars = new JSONObject().put("hidden", true).put("initialViewportFitValueHint", "cover");
            b.setPluginsConfiguration(new JSONObject().put("SystemBars", bars));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        String level = getIntent().getStringExtra(MEASURE);
        if (level != null && LEVELS.contains(level)) b.setStartPath(SCENE + level);
        return b.create();
    }

    /** The page takes it like the Escape key. Where that does nothing, for example on the title, the game goes to the background. */
    private void back() {
        if (getBridge() == null) {
            finish();
            return;
        }
        getBridge()
            .getWebView()
            .evaluateJavascript("window.shellBack ? shellBack() : false", (done) -> {
                if (!"true".equals(done)) moveTaskToBack(true);
            });
    }

    /** Dialogs and the keyboard bring the bars of the system back. */
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (!focused) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
