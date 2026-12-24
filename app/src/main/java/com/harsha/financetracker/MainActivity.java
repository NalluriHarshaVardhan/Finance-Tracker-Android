package com.harsha.financetracker;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Finance Tracker — offline-first personal finance app.
 *
 * The UI lives in assets/ (HTML/CSS/JS). This activity only:
 *  - hosts the WebView,
 *  - persists the app's JSON data file in app-private internal storage
 *    (no database, no account, no network — the app has no INTERNET permission),
 *  - bridges Android's file picker for backup export / restore.
 */
public class MainActivity extends Activity {
    private static final int REQ_EXPORT = 1001;
    private static final int REQ_IMPORT = 1002;
    private static final String DATA_FILE = "finance-data.json";

    private WebView webView;
    private String pendingExportContent;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0B1220);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false); // data goes through the bridge file, not WebView storage
        settings.setAllowFileAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        webView.setWebViewClient(new WebViewClient());
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        setContentView(webView);

        if (savedInstanceState == null) {
            webView.loadUrl("file:///android_asset/index.html");
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private File dataFile() {
        return new File(getFilesDir(), DATA_FILE);
    }

    public class Bridge {
        /** Returns the saved JSON, or "" on first launch. */
        @JavascriptInterface
        public String loadData() {
            File f = dataFile();
            if (!f.exists()) return "";
            try (FileInputStream in = new FileInputStream(f)) {
                byte[] buf = new byte[(int) f.length()];
                int read = 0;
                while (read < buf.length) {
                    int n = in.read(buf, read, buf.length - read);
                    if (n < 0) break;
                    read += n;
                }
                return new String(buf, 0, read, StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        /** Atomic save: write to a temp file, then rename over the data file. */
        @JavascriptInterface
        public boolean saveData(String json) {
            try {
                File tmp = new File(getFilesDir(), DATA_FILE + ".tmp");
                try (FileOutputStream out = new FileOutputStream(tmp)) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                    out.getFD().sync();
                }
                if (tmp.renameTo(dataFile())) return true;
                // Fallback for filesystems that refuse rename-over.
                try (FileOutputStream out = new FileOutputStream(dataFile())) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                    out.getFD().sync();
                }
                tmp.delete();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Opens Android's "save file" picker; content is written in onActivityResult. */
        @JavascriptInterface
        public void exportFile(String filename, String content, String mime) {
            pendingExportContent = content;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(mime);
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            runOnUiThread(() -> {
                try {
                    startActivityForResult(intent, REQ_EXPORT);
                } catch (Exception e) {
                    notifyExport(false);
                }
            });
        }

        /** Opens Android's file picker to choose a backup JSON. */
        @JavascriptInterface
        public void importFile() {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain"});
            runOnUiThread(() -> {
                try {
                    startActivityForResult(intent, REQ_IMPORT);
                } catch (Exception e) {
                    // No file picker available; the UI keeps its current data.
                }
            });
        }
    }

    private void notifyExport(boolean ok) {
        webView.evaluateJavascript("window.__exportDone && window.__exportDone(" + ok + ")", null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            if (requestCode == REQ_EXPORT) notifyExport(false);
            return;
        }
        Uri uri = data.getData();
        if (requestCode == REQ_EXPORT) {
            boolean ok = false;
            if (pendingExportContent != null) {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out != null) {
                        out.write(pendingExportContent.getBytes(StandardCharsets.UTF_8));
                        ok = true;
                    }
                } catch (Exception e) {
                    ok = false;
                }
            }
            pendingExportContent = null;
            notifyExport(ok);
        } else if (requestCode == REQ_IMPORT) {
            StringBuilder sb = new StringBuilder();
            try (InputStream in = getContentResolver().openInputStream(uri);
                 BufferedReader reader = new BufferedReader(
                         new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) sb.append(line).append('\n');
            } catch (Exception e) {
                return;
            }
            String json = org.json.JSONObject.quote(sb.toString());
            webView.evaluateJavascript("window.__importData && window.__importData(" + json + ")", null);
        }
    }
}
