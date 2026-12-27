package io.github.fabrimat.abyss;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/** What a page in a browser can do and a page in an app cannot. */
@CapacitorPlugin(name = "Shell")
public class ShellPlugin extends Plugin {

    /** Runs before the first page is loaded, so shell.js is there before anything of the game. */
    @Override
    public void load() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Logger.error("This web view is too old for shell.js");
            return;
        }
        try (InputStream in = getContext().getAssets().open("shell.js")) {
            ByteArrayOutputStream script = new ByteArrayOutputStream();
            byte[] part = new byte[4096];
            for (int n = in.read(part); n > 0; n = in.read(part)) script.write(part, 0, n);
            WebViewCompat.addDocumentStartJavaScript(getBridge().getWebView(), new String(script.toByteArray(), StandardCharsets.UTF_8), Set.of("https://localhost"));
        } catch (IOException e) {
            Logger.error("shell.js is missing", e);
        }
    }

    private FrameWatch frames;

    /** Begins to measure how long the app itself works on its pictures. */
    @PluginMethod
    public void watch(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                if (frames == null) frames = new FrameWatch(getActivity());
                call.resolve();
            });
    }

    /** What the page cannot know about the device, for the frame time report. */
    @PluginMethod
    public void about(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                JSArray lines = new JSArray();
                for (String line : FrameWatch.about(getActivity(), getBridge().getWebView())) lines.put(line);
                if (frames != null) for (String line : frames.lines()) lines.put(line);
                call.resolve(new JSObject().put("lines", lines));
            });
    }

    /** Hands a text to any other app. */
    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        getActivity().startActivity(Intent.createChooser(send, null));
        call.resolve();
    }

    /** Asks the player where to put a text, and writes it there. Needs no permission. */
    @PluginMethod
    public void save(PluginCall call) {
        Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "downtown-abyss.txt"));
        startActivityForResult(call, ask, "write");
    }

    @ActivityCallback
    private void write(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (to == null) {
            call.reject("not saved");
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(to, "wt")) {
            if (out == null) throw new IOException("no stream");
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (IOException e) {
            call.reject("not saved", e);
        }
    }
}
