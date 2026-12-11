package clinic.jbeauty.pos;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String PREFS = "jbeauty_prefs";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "https://jbeauty-pos.vercel.app";
    private static final int FILE_CHOOSER_REQ = 1001;

    private WebView webView;
    private SharedPreferences prefs;
    private ValueCallback<Uri[]> filePathCallback;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(Color.parseColor("#FAF8F9"));

        // Slim native Peony top bar with clinic brand + reload + server settings
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setBackgroundColor(Color.parseColor("#F4C9D6"));
        topBar.setPadding(dp(14), dp(8), dp(14), dp(8));
        topBar.setGravity(Gravity.CENTER_VERTICAL);

        TextView title = new TextView(this);
        title.setText("jBeauty");
        title.setTextColor(Color.parseColor("#4A182B"));
        title.setTextSize(17f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        topBar.addView(title);

        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#FFFFFF"));
        pillBg.setCornerRadius(dp(8));

        TextView reloadBtn = new TextView(this);
        reloadBtn.setText("تحديث");
        reloadBtn.setTextColor(Color.parseColor("#4A182B"));
        reloadBtn.setTextSize(12.5f);
        reloadBtn.setPadding(dp(11), dp(5), dp(11), dp(5));
        reloadBtn.setBackground(pillBg);
        LinearLayout.LayoutParams reloadLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
        );
        reloadLp.setMarginEnd(dp(8));
        reloadBtn.setLayoutParams(reloadLp);
        reloadBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (webView != null) webView.reload();
            }
        });
        topBar.addView(reloadBtn);

        GradientDrawable pillBg2 = new GradientDrawable();
        pillBg2.setColor(Color.parseColor("#4A182B"));
        pillBg2.setCornerRadius(dp(8));

        TextView settingsBtn = new TextView(this);
        settingsBtn.setText("السيرفر");
        settingsBtn.setTextColor(Color.parseColor("#FFFFFF"));
        settingsBtn.setTextSize(12.5f);
        settingsBtn.setPadding(dp(12), dp(5), dp(12), dp(5));
        settingsBtn.setBackground(pillBg2);
        settingsBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showServerDialog();
            }
        });
        topBar.addView(settingsBtn);

        webView = new WebView(this);
        webView.setLayoutParams(new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        ));

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();
                if (url.startsWith("whatsapp:") || url.contains("wa.me") || url.contains("api.whatsapp.com")
                        || url.startsWith("tel:") || url.startsWith("mailto:")) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "التطبيق غير مثبت على الجهاز", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                return false;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String currentUrl = prefs.getString(KEY_URL, DEFAULT_URL);
                    String html = "<!doctype html><html dir='rtl' lang='ar'><head><meta charset='utf-8'>"
                        + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                        + "<style>body{font-family:sans-serif;background:#FAF8F9;color:#4A182B;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0;padding:24px;text-align:center}"
                        + ".card{background:#fff;border:1px solid #F4C9D6;border-radius:16px;padding:28px;max-width:360px;width:100%}"
                        + "h2{margin:0 0 8px}p{color:#7B5C68;font-size:14px;line-height:1.6}code{display:block;background:#FDF2F6;padding:8px;border-radius:8px;margin:12px 0;direction:ltr;word-break:break-all;font-size:12px}</style></head>"
                        + "<body><div class='card'><h2>تعذر الاتصال بالسيرفر</h2>"
                        + "<p>تأكد من الإنترنت أو اضغط زر <b>السيرفر</b> بالأعلى لكتابة رابط Vercel الصحيح للعيادة:</p>"
                        + "<code>" + currentUrl + "</code></div></body></html>";
                    view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("jBeauty")
                    .setMessage(message)
                    .setPositiveButton("حسناً", (d, w) -> result.confirm())
                    .setCancelable(false)
                    .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("تأكيد")
                    .setMessage(message)
                    .setPositiveButton("نعم", (d, w) -> result.confirm())
                    .setNegativeButton("إلغاء", (d, w) -> result.cancel())
                    .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue);
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle(message)
                    .setView(input)
                    .setPositiveButton("حفظ", (d, w) -> result.confirm(input.getText().toString()))
                    .setNegativeButton("إلغاء", (d, w) -> result.cancel())
                    .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    MainActivity.this.filePathCallback = null;
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                if (url.startsWith("http")) {
                    try {
                        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                        req.setMimeType(mimeType);
                        String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                        DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                        if (dm != null) dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "جاري التحميل...", Toast.LENGTH_SHORT).show();
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "تعذر التحميل", Toast.LENGTH_SHORT).show();
                    }
                }
            }
        });

        root.addView(topBar);
        root.addView(webView);
        setContentView(root);

        String savedUrl = prefs.getString(KEY_URL, "");
        if (savedUrl == null || savedUrl.trim().isEmpty()) {
            savedUrl = DEFAULT_URL;
            prefs.edit().putString(KEY_URL, savedUrl).apply();
        }
        webView.loadUrl(savedUrl);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    private void showServerDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint(DEFAULT_URL);
        input.setText(prefs.getString(KEY_URL, DEFAULT_URL));
        input.setPadding(dp(16), dp(14), dp(16), dp(14));

        new AlertDialog.Builder(this)
            .setTitle("رابط سيرفر عيادة jBeauty")
            .setMessage("أدخل رابط سيرفر Vercel الخاص بالعيادة (مثال: https://jbeauty-pos.vercel.app):")
            .setView(input)
            .setPositiveButton("حفظ واتصال", (d, w) -> {
                String url = input.getText().toString().trim();
                if (url.isEmpty()) url = DEFAULT_URL;
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    url = "https://" + url;
                }
                prefs.edit().putString(KEY_URL, url).apply();
                webView.loadUrl(url);
            })
            .setNegativeButton("إلغاء", null)
            .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
