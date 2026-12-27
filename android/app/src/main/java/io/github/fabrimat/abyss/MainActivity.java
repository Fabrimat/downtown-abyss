package io.github.fabrimat.abyss;

import android.os.Bundle;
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
    private static final String SCENE = "/?debug&auto&seed=7&mass=300&season=summer&fixed=";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShellPlugin.class);
        config = settings();
        super.onCreate(savedInstanceState);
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

    private CapConfig settings() {
        CapConfig.Builder b = new CapConfig.Builder(this)
            .setBackgroundColor("#e2f1df")
            .setInitialFocus(true)
            .setDisplayFeaturesPolyfill(false)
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
