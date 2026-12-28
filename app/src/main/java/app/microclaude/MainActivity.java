package app.microclaude;

import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

public class MainActivity extends Activity {
    private static final String[] MODELS = {"nano", "micro", "mini"};
    private static final int SAVE = 2, OPEN = 3, ATTACH = 4, VOICE = 5;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebView web;
    private android.speech.tts.TextToSpeech tts;
    private boolean ttsReady;
    private String loaded, pendingText;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        tts = new android.speech.tts.TextToSpeech(this, status -> ttsReady = status == android.speech.tts.TextToSpeech.SUCCESS);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setBlockNetworkLoads(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
        });
        web.addJavascriptInterface(new Bridge(), "MC");
        setContentView(web);
        web.loadUrl("file:///android_asset/ui/index.html");
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onBack && window.onBack()", r -> { if (!"true".equals(r)) finish(); });
    }

    @Override protected void onDestroy() { Engine.stop(); worker.shutdown(); tts.shutdown(); super.onDestroy(); }

    private void js(String code) { runOnUiThread(() -> web.evaluateJavascript(code, null)); }

    private File modelFile(String name) { return new File(getFilesDir(), name + ".mclm"); }

    private boolean inApk(String name) {
        try { for (String f : getAssets().list("models")) if (f.equals(name + ".mclm")) return true; }
        catch (IOException ignored) { }
        return false;
    }

    /** Unpacks the bundled model once per app version. */
    private File prepare(String name) throws Exception {
        File out = modelFile(name);
        long stamp = getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
        if (!inApk(name)) throw new IOException("Этой модели нет в сборке");
        if ((!out.exists() || getPreferences(0).getLong(name, 0) != stamp)) {
            copy(getAssets().open("models/" + name + ".mclm"), out);
            getPreferences(0).edit().putLong(name, stamp).apply();
        }
        return out;
    }

    private static void copy(InputStream in, File out) throws IOException {
        File tmp = new File(out.getPath() + ".tmp");
        try (InputStream i = in; OutputStream o = new FileOutputStream(tmp)) {
            byte[] buf = new byte[1 << 20];
            for (int n; (n = i.read(buf)) > 0; ) o.write(buf, 0, n);
        }
        if (!tmp.renameTo(out)) throw new IOException("rename failed");
    }

    class Bridge {
        @JavascriptInterface public String models() {
            JSONArray a = new JSONArray();
            for (String m : MODELS) if (inApk(m)) a.put(m);
            return a.toString();
        }

        @JavascriptInterface public void generate(int id, String model, String turnsJson, float temp, float topP, int maxNew, int candidates) {
            Engine.resume();
            worker.execute(() -> {
                String error = "";
                try {
                    if (!model.equals(loaded)) {
                        loaded = null;
                        File f = prepare(model);
                        if (!Engine.load(f.getPath())) throw new IOException("Модель не найдена или повреждена");
                        loaded = model;
                    }
                    JSONArray a = new JSONArray(turnsJson);
                    byte[][] turns = new byte[a.length()][];
                    for (int i = 0; i < turns.length; i++) turns[i] = a.getString(i).getBytes(StandardCharsets.UTF_8);
                    Engine.generate(turns, temp, topP, maxNew, candidates, new Engine.Sink() {
                        @Override public void piece(byte[] p) { send("onPiece", p); }
                        @Override public void note(byte[] p) { send("onNote", p); }
                        private void send(String fn, byte[] p) {
                            js(fn + "(" + id + "," + JSONObject.quote(new String(p, StandardCharsets.UTF_8)) + ")");
                        }
                    });
                } catch (Throwable e) {
                    error = String.valueOf(e.getMessage());
                }
                js("onDone(" + id + "," + JSONObject.quote(error) + ")");
            });
        }

        @JavascriptInterface public void stop() { Engine.stop(); }

        /** Reads with the phone's own voice; a second tap stops it. */
        @JavascriptInterface public void speak(String text) {
            runOnUiThread(() -> {
                if (!ttsReady) { js("toast('На телефоне нет голосового движка')"); return; }
                if (tts.isSpeaking()) { tts.stop(); return; }
                boolean russian = text.matches("(?s).*[А-Яа-яЁё].*");
                tts.setLanguage(java.util.Locale.forLanguageTag(russian ? "ru-RU" : "en-US"));
                String part = text.length() > 3900 ? text.substring(0, 3900) : text;
                tts.speak(part, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "answer");
            });
        }

        @JavascriptInterface public void attach() { pick(Intent.ACTION_OPEN_DOCUMENT, ATTACH, null); }
        /** The phone's own speech recognition; offline if a language pack is installed. */
        @JavascriptInterface public void listen() {
            runOnUiThread(() -> {
                Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
                try { startActivityForResult(i, VOICE); }
                catch (android.content.ActivityNotFoundException e) { js("toast('На телефоне нет распознавания речи')"); }
            });
        }
        @JavascriptInterface public void openBackup() { pick(Intent.ACTION_OPEN_DOCUMENT, OPEN, null); }
        @JavascriptInterface public void saveText(String name, String text) {
            pendingText = text;
            pick(Intent.ACTION_CREATE_DOCUMENT, SAVE, name);
        }

        /** Runs generated HTML in a separate WebView with no bridge and no network. */
        @JavascriptInterface public void preview(String html) {
            runOnUiThread(() -> {
                Dialog d = new Dialog(MainActivity.this, android.R.style.Theme_Material_Light_NoActionBar);
                WebView v = new WebView(MainActivity.this);
                v.getSettings().setJavaScriptEnabled(true);
                v.getSettings().setBlockNetworkLoads(true);
                v.getSettings().setAllowFileAccess(false);
                v.setWebChromeClient(new WebChromeClient());
                v.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
                d.setContentView(v);
                d.setOnDismissListener(x -> v.destroy());
                d.show();
            });
        }

        @JavascriptInterface public void theme(boolean dark) {
            runOnUiThread(() -> {
                int c = dark ? 0xFF0D0D0D : 0xFFF0EEE6;
                getWindow().setStatusBarColor(c);
                getWindow().setNavigationBarColor(c);
                getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : 0x2000 | 0x10);
            });
        }
    }

    private void pick(String action, int code, String name) {
        Intent i = new Intent(action).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        if (name != null) i.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(i, code);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (result != RESULT_OK || data == null) return;
        if (code == VOICE) {
            java.util.ArrayList<String> heard = data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS);
            if (heard != null && !heard.isEmpty()) js("onVoice(" + JSONObject.quote(heard.get(0)) + ")");
            return;
        }
        if (data.getData() == null) return;
        Uri uri = data.getData();
        worker.execute(() -> {
            try {
                if (code == SAVE) {
                    try (OutputStream o = getContentResolver().openOutputStream(uri, "wt")) {
                        o.write(pendingText.getBytes(StandardCharsets.UTF_8));
                    }
                    js("toast('Сохранено')");
                } else if (code == OPEN || code == ATTACH) {
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    try (InputStream i = getContentResolver().openInputStream(uri)) {
                        byte[] buf = new byte[65536];
                        for (int n; (n = i.read(buf)) > 0; ) o.write(buf, 0, n);
                    }
                    js((code == OPEN ? "onBackup(" : "onAttach(") + JSONObject.quote(o.toString("UTF-8")) + ")");
                }
            } catch (Exception e) {
                js("toast(" + JSONObject.quote("Ошибка: " + e.getMessage()) + ")");
            }
        });
    }
}
