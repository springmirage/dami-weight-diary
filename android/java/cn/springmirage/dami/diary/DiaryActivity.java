package cn.springmirage.dami.diary;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebBackForwardList;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.util.Collections;

public final class DiaryActivity extends Activity {
    private WebView browser;
    private LinearLayout statusView;
    private TextView status;
    private Uri diaryUrl;
    private String sitePath;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        diaryUrl = Uri.parse(getString(R.string.diary_url));
        String path = diaryUrl.getPath();
        sitePath = path == null || path.isEmpty() ? "/" : path.endsWith("/") ? path : path + "/";

        browser = new WebView(this);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) settings.setSafeBrowsingEnabled(true);
        browser.setWebViewClient(new SiteClient());

        FrameLayout root = new FrameLayout(this);
        root.addView(browser, new FrameLayout.LayoutParams(-1, -1));
        statusView = new LinearLayout(this);
        statusView.setOrientation(LinearLayout.VERTICAL);
        statusView.setGravity(Gravity.CENTER);
        statusView.setBackgroundColor(Color.rgb(252, 247, 243));
        statusView.setPadding(dp(24), dp(24), dp(24), dp(24));
        status = new TextView(this);
        status.setTextSize(16);
        status.setGravity(Gravity.CENTER);
        statusView.addView(status, new LinearLayout.LayoutParams(-1, -2));
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View ignored) {
                openDiary();
            }
        });
        LinearLayout.LayoutParams retryLayout = new LinearLayout.LayoutParams(-2, -2);
        retryLayout.topMargin = dp(12);
        statusView.addView(retry, retryLayout);
        root.addView(statusView, new FrameLayout.LayoutParams(-1, -1));
        statusView.setVisibility(View.GONE);
        setContentView(root);
        openDiary();
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }

    private void openDiary() {
        statusView.setVisibility(View.GONE);
        browser.loadUrl(diaryUrl.toString());
    }

    private void showStatus(int message) {
        status.setText(message);
        statusView.setVisibility(View.VISIBLE);
    }

    private boolean isDiary(Uri url) {
        if (url == null || !"https".equalsIgnoreCase(url.getScheme()) ||
                !diaryUrl.getHost().equalsIgnoreCase(url.getHost()) ||
                url.getUserInfo() != null || (url.getPort() != -1 && url.getPort() != 443)) {
            return false;
        }
        for (String segment : url.getPathSegments()) {
            if (".".equals(segment) || "..".equals(segment) ||
                    segment.indexOf('/') >= 0 || segment.indexOf('\\') >= 0) {
                return false;
            }
        }
        String path = url.getPath();
        if (path == null || path.isEmpty()) path = "/";
        return path.startsWith(sitePath) || path.equals(sitePath.substring(0, sitePath.length() - 1));
    }

    @Override
    public void onBackPressed() {
        WebBackForwardList history = browser.copyBackForwardList();
        int previous = history.getCurrentIndex() - 1;
        if (previous >= 0 && isDiary(Uri.parse(history.getItemAtIndex(previous).getUrl()))) {
            statusView.setVisibility(View.GONE);
            browser.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (browser != null) {
            ((FrameLayout) browser.getParent()).removeView(browser);
            browser.destroy();
        }
        super.onDestroy();
    }

    private final class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !isDiary(request.getUrl());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request.isForMainFrame() && !isDiary(request.getUrl())) {
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            return null;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            if (!isDiary(Uri.parse(url))) {
                view.stopLoading();
                showStatus(R.string.outside_site);
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showStatus(R.string.app_unavailable);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse error) {
            if (request.isForMainFrame() && error.getStatusCode() == 404) showStatus(R.string.app_unavailable);
        }
    }
}
