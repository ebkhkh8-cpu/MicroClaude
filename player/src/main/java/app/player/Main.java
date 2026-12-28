package app.player;

public class Main extends android.app.Activity {
    @Override protected void onCreate(android.os.Bundle b) {
        super.onCreate(b);
        android.webkit.WebView v = new android.webkit.WebView(this);
        v.getSettings().setJavaScriptEnabled(true);
        v.getSettings().setDomStorageEnabled(true);
        v.getSettings().setBlockNetworkLoads(true);
        setContentView(v);
        v.loadUrl("file:///android_asset/index.html");
    }
}
