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
    private static final int IMPORT_MODEL = 1, SAVE = 2, OPEN = 3;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebView web;
    private String loaded, pendingText;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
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

    @Override protected void onDestroy() { Engine.stop(); worker.shutdown(); super.onDestroy(); }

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
        if (inApk(name) && (!out.exists() || getPreferences(0).getLong(name, 0) != stamp)) {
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
            for (String m : MODELS) if (inApk(m) || modelFile(m).exists()) a.put(m);
            return a.toString();
        }

        @JavascriptInterface public void generate(int id, String model, String turnsJson, float temp, float topP, int maxNew) {
            Engine.resume();
            worker.execute(() -> {
                String error = "";
                try {
                    if (!model.equals(loaded)) {
                        loaded = null;
                        File f = prepare(model);
                        if (!f.exists() || !Engine.load(f.getPath())) throw new IOException("Модель не найдена или повреждена");
                        loaded = model;
                    }
                    JSONArray a = new JSONArray(turnsJson);
                    byte[][] turns = new byte[a.length()][];
                    for (int i = 0; i < turns.length; i++) turns[i] = a.getString(i).getBytes(StandardCharsets.UTF_8);
                    Engine.generate(turns, temp, topP, maxNew,
                        p -> js("onPiece(" + id + "," + JSONObject.quote(new String(p, StandardCharsets.UTF_8)) + ")"));
                } catch (Throwable e) {
                    error = String.valueOf(e.getMessage());
                }
                js("onDone(" + id + "," + JSONObject.quote(error) + ")");
            });
        }

        @JavascriptInterface public void stop() { Engine.stop(); }

        @JavascriptInterface public void importModel() { pick(Intent.ACTION_OPEN_DOCUMENT, IMPORT_MODEL, null); }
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
                int c = dark ? 0xFF262624 : 0xFFFAF9F5;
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
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        worker.execute(() -> {
            try {
                if (code == SAVE) {
                    try (OutputStream o = getContentResolver().openOutputStream(uri, "wt")) {
                        o.write(pendingText.getBytes(StandardCharsets.UTF_8));
                    }
                    js("toast('Сохранено')");
                } else if (code == OPEN) {
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    try (InputStream i = getContentResolver().openInputStream(uri)) {
                        byte[] buf = new byte[65536];
                        for (int n; (n = i.read(buf)) > 0; ) o.write(buf, 0, n);
                    }
                    js("onBackup(" + JSONObject.quote(o.toString("UTF-8")) + ")");
                } else {
                    File tmp = new File(getFilesDir(), "import.bin");
                    copy(getContentResolver().openInputStream(uri), tmp);
                    String name = null;
                    try (DataInputStream in = new DataInputStream(new FileInputStream(tmp))) {
                        byte[] head = new byte[16];
                        in.readFully(head);
                        int dim = (head[12] & 255) | (head[13] & 255) << 8;
                        if (new String(head, 0, 4).equals("MCLM"))
                            name = dim == 512 ? "nano" : dim == 640 ? "micro" : dim == 768 ? "mini" : null;
                    }
                    if (name == null || !tmp.renameTo(modelFile(name))) throw new IOException("Это не модель MicroClaude");
                    getPreferences(0).edit().putLong(name, getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime).apply();
                    loaded = null;
                    js("onModels(); toast('Модель добавлена')");
                }
            } catch (Exception e) {
                js("toast(" + JSONObject.quote("Ошибка: " + e.getMessage()) + ")");
            }
        });
    }
}
