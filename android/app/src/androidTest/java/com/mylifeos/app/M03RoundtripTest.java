package com.mylifeos.app;

import android.content.Context;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/**
 * Isolated packaged Android backup roundtrip driver against the signed Release APK.
 * Uses the real MainActivity Capacitor WebView, real Settings file input UI, real
 * NativeStorage.load/write/timers, and real NativeSnapshotStore persistence.
 * Intercepts only NativeStorage.saveDocument via Capacitor.nativePromise so headless
 * emulator tests can capture pre-restore and export JSON without the OS SAF picker.
 */
@RunWith(AndroidJUnit4.class)
public class M03RoundtripTest {
    private static final String INPUT_NAME = "m03-input.json";
    private static final String OUTPUT_NAME = "m03-output.json";
    private static final String META_NAME = "m03-output.meta.json";

    private File exchangeFile(Context context, String name) {
        File dir = context.getExternalFilesDir(null);
        assertNotNull("External files dir must be available", dir);
        return new File(dir, name);
    }

    private String evalJs(WebView webView, String script) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> ref = new AtomicReference<>("null");
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() ->
            webView.evaluateJavascript(script, value -> {
                ref.set(value);
                latch.countDown();
            })
        );
        assertTrue("evaluateJavascript timed out", latch.await(30, TimeUnit.SECONDS));
        return ref.get();
    }

    private String evalString(WebView webView, String expr) throws Exception {
        String raw = evalJs(webView, expr);
        if (raw == null || "null".equals(raw)) return null;
        return new JSONArray("[" + raw + "]").getString(0);
    }

    private void waitFor(WebView webView, String predicate, long timeoutMs, String label) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if ("true".equals(evalJs(webView, "Boolean(" + predicate + ")"))) return;
            Thread.sleep(450);
        }
        String body = evalString(webView, "(document.body && document.body.textContent || '').slice(0, 600)");
        fail("Timed out waiting for " + label + "; body=" + body);
    }

    private void installDocumentInterceptor(WebView webView) throws Exception {
        String script = "(function(){" +
            "if (window.__m03DocPatched) return 'already';" +
            "var cap = window.Capacitor;" +
            "if (!cap || typeof cap.nativePromise !== 'function') return 'no-capacitor';" +
            "window.__m03SavedDocs = [];" +
            "var orig = cap.nativePromise.bind(cap);" +
            "cap.nativePromise = function(plugin, method, options) {" +
            "  if (plugin === 'NativeStorage' && method === 'saveDocument') {" +
            "    window.__m03SavedDocs.push({ filename: options.filename, content: options.content });" +
            "    return Promise.resolve({ canceled: false, uri: 'content://m03-test/' + options.filename });" +
            "  }" +
            "  return orig(plugin, method, options);" +
            "};" +
            "window.__m03DocPatched = true;" +
            "return 'ok';" +
            "})()";
        long deadline = System.currentTimeMillis() + 15000;
        while (System.currentTimeMillis() < deadline) {
            String res = evalString(webView, script);
            if ("ok".equals(res) || "already".equals(res)) return;
            Thread.sleep(150);
        }
        fail("Capacitor.nativePromise not available to intercept saveDocument");
    }

    private void openSettings(WebView webView) throws Exception {
        Thread.sleep(2500);
        waitFor(webView,
            "document.readyState === 'complete' && Array.from(document.querySelectorAll('button')).some(function(b){ var t=(b.textContent||'').trim(); var l=(b.getAttribute('aria-label')||'').trim(); return t==='Settings'||t==='设置'||l==='Settings'||l==='设置'; })",
            45000, "settings button");
        String clicked = evalString(webView,
            "(function(){" +
            "  var btns = Array.from(document.querySelectorAll('button'));" +
            "  var target = btns.find(function(b){ var t=(b.textContent||'').trim(); var l=(b.getAttribute('aria-label')||'').trim(); return t==='Settings'||t==='设置'||l==='Settings'||l==='设置'; });" +
            "  if (!target) return 'missing';" +
            "  target.click(); return 'ok';" +
            "})()");
        assertEquals("Settings button should exist", "ok", clicked);
        waitFor(webView, "!!document.querySelector('input[type=file]')", 15000, "settings file input");
        Thread.sleep(250);
    }

    @Test
    public void importBackup() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File inputFile = exchangeFile(context, INPUT_NAME);
        assertTrue("Missing input fixture: " + inputFile.getAbsolutePath(), inputFile.exists());
        String inputJson = new String(Files.readAllBytes(inputFile.toPath()), StandardCharsets.UTF_8);

        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<WebView> wvRef = new AtomicReference<>();
            scenario.onActivity(activity -> wvRef.set(activity.getBridge().getWebView()));
            WebView webView = wvRef.get();
            assertNotNull(webView);

            openSettings(webView);
            installDocumentInterceptor(webView);

            String encoded = JSONObject.quote(inputJson);
            String inject = "(function(){" +
                "var content = " + encoded + ";" +
                "var input = document.querySelector('input[type=file]');" +
                "if (!input) return 'no-input';" +
                "var file = new File([content], 'import.json', { type: 'application/json' });" +
                "var dt = new DataTransfer();" +
                "dt.items.add(file);" +
                "input.files = dt.files;" +
                "input.dispatchEvent(new Event('change', { bubbles: true }));" +
                "return 'ok';" +
                "})()";
            assertEquals("ok", evalString(webView, inject));

            waitFor(webView,
                "Array.from(document.querySelectorAll('[role=\"alertdialog\"]')).some(function(d){ return /Restore preview:|恢复预览：/.test(d.textContent||''); })",
                15000, "restore preview dialog");

            String clickedConfirm = evalString(webView,
                "(function(){" +
                "  var dialogs = Array.from(document.querySelectorAll('[role=\"alertdialog\"]')).filter(function(el){ return !el.closest('[inert]') && !el.closest('[data-motion-state=\"closed\"]'); });" +
                "  for (var i=0;i<dialogs.length;i++){" +
                "    var btns = Array.from(dialogs[i].querySelectorAll('button'));" +
                "    var b = btns.find(function(x){ var t=(x.textContent||'').trim(); return t==='Confirm'||t==='确认'; });" +
                "    if (b) { b.click(); return 'ok'; }" +
                "  }" +
                "  return 'missing';" +
                "})()");
            assertEquals("Confirm button should exist", "ok", clickedConfirm);

            waitFor(webView,
                "Array.from(document.querySelectorAll('[role=\"alertdialog\"]')).some(function(d){ return /Data restored successfully!|数据恢复成功。/.test(d.textContent||''); })",
                20000, "import success dialog");

            String docsJson = evalString(webView, "JSON.stringify(window.__m03SavedDocs.map(function(d){ return d.filename; }))");
            JSONArray docs = new JSONArray(docsJson);
            assertTrue("Pre-restore backup must be saved before import", docs.length() >= 1);
            assertTrue("Pre-restore backup filename mismatch: " + docsJson,
                docs.getString(0).startsWith("mylifeos_pre_restore_"));

            // Ensure native snapshot on disk contains the imported goals before test exits.
            JSONObject stored = new NativeSnapshotStore(context).load(new JSONObject(), new JSONArray());
            JSONObject entries = stored.getJSONObject("entries");
            assertTrue("Native snapshot missing goals", entries.has("mylifeos_goals"));
            assertTrue("Native snapshot missing focusSessions", entries.has("mylifeos_focus_sessions"));
            JSONObject meta = new JSONObject()
                .put("preRestoreDocs", docs)
                .put("revision", stored.getLong("revision"))
                .put("nativeHasRecoveryPoints", entries.has("mylifeos_recovery_points"));
            Files.write(exchangeFile(context, META_NAME).toPath(),
                meta.toString(2).getBytes(StandardCharsets.UTF_8));
        }
    }

    @Test
    public void exportBackup() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<WebView> wvRef = new AtomicReference<>();
            scenario.onActivity(activity -> wvRef.set(activity.getBridge().getWebView()));
            WebView webView = wvRef.get();
            assertNotNull(webView);

            openSettings(webView);
            installDocumentInterceptor(webView);

            String clickedExport = evalString(webView,
                "(function(){" +
                "  var btns = Array.from(document.querySelectorAll('button'));" +
                "  var target = btns.find(function(b){ var t=(b.textContent||'').replace(/\\s+/g,' ').trim(); return t==='Backup Data (JSON)'||t==='导出备份（JSON）'||t==='备份数据（JSON）'||t==='备份数据 (JSON)'; });" +
                "  if (!target) return btns.map(function(b){ return (b.textContent||'').trim(); }).join('|');" +
                "  target.click(); return 'ok';" +
                "})()");
            assertEquals("Backup button should exist: " + clickedExport, "ok", clickedExport);

            waitFor(webView, "window.__m03SavedDocs && window.__m03SavedDocs.length === 1", 15000, "exported backup doc");
            String docJson = evalString(webView, "JSON.stringify(window.__m03SavedDocs[0])");
            JSONObject doc = new JSONObject(docJson);
            String filename = doc.getString("filename");
            String content = doc.getString("content");
            assertTrue("Expected _v8.json filename, got: " + filename, filename.endsWith("_v8.json"));

            Files.write(exchangeFile(context, OUTPUT_NAME).toPath(),
                content.getBytes(StandardCharsets.UTF_8));
            JSONObject stored = new NativeSnapshotStore(context).load(new JSONObject(), new JSONArray());
            JSONObject meta = new JSONObject()
                .put("filename", filename)
                .put("bytes", content.getBytes(StandardCharsets.UTF_8).length)
                .put("revision", stored.getLong("revision"))
                .put("versionName", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
            Files.write(exchangeFile(context, META_NAME).toPath(),
                meta.toString(2).getBytes(StandardCharsets.UTF_8));
        }
    }
}
