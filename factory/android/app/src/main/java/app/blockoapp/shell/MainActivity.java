package app.blockoapp.shell;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Окно приложения: сайт из config.json во весь экран, с офлайн-страницей и привычной кнопкой «назад». */
public class MainActivity extends Activity {
    private static final int FILE_REQUEST = 41;
    private static final int PERMISSION_REQUEST = 42;
    private static final String OFFLINE = "file:///android_asset/offline.html";

    private WebView web;
    private SwipeRefreshLayout swipe;
    private ProgressBar progress;
    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraUri;
    private PermissionRequest pendingPermission;
    private String failedUrl;
    private boolean ready;

    @Override
    protected void onCreate(Bundle state) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(state);
        splash.setKeepOnScreenCondition(() -> !ready);
        web = new WebView(this); // создаём до первой загрузки, чтобы заставка держалась до готовности страницы
        buildLayout();
        setupWeb();
        if (state != null) web.restoreState(state);
        else open(getIntent());
        web.postDelayed(() -> ready = true, 2500); // медленная сеть не держит заставку вечно
    }

    private void buildLayout() {
        int brand = ContextCompat.getColor(this, R.color.brand);
        int background = ContextCompat.getColor(this, R.color.splash);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(isLight(brand));
        bars.setAppearanceLightNavigationBars(isLight(background));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(brand); // полоса под системной строкой окрашена в цвет бренда
        swipe = new SwipeRefreshLayout(this);
        swipe.setBackgroundColor(background);
        swipe.setColorSchemeColors(brand);
        swipe.setEnabled(BuildConfig.PULL_TO_REFRESH);
        swipe.setOnRefreshListener(() -> web.reload());
        // Обновление потягиванием только когда страница прокручена в самый верх.
        swipe.setOnChildScrollUpCallback((parent, child) -> web.getScrollY() > 0);
        swipe.addView(web, new ViewGroup.LayoutParams(-1, -1));
        root.addView(swipe, new FrameLayout.LayoutParams(-1, -1));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(false);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(isLight(brand) ? darker(brand) : lighter(brand)));
        progress.setVisibility(View.GONE);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP);
        root.addView(progress, lp);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets sys = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            swipe.setPadding(0, 0, 0, 0);
            ((FrameLayout.LayoutParams) swipe.getLayoutParams()).setMargins(sys.left, sys.top, sys.right, Math.max(sys.bottom, ime.bottom));
            ((FrameLayout.LayoutParams) progress.getLayoutParams()).topMargin = sys.top;
            swipe.requestLayout();
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(BuildConfig.ZOOM);
        s.setBuiltInZoomControls(BuildConfig.ZOOM);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setGeolocationEnabled(true);
        s.setSupportMultipleWindows(false);
        s.setUserAgentString(s.getUserAgentString() + " " + BuildConfig.UA_SUFFIX);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "BlockoApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return route(request.getUrl());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (BuildConfig.PROGRESS_BAR && !url.startsWith("file:")) progress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progress.setVisibility(View.GONE);
                swipe.setRefreshing(false);
                ready = true;
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                failedUrl = request.getUrl().toString();
                showOffline();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                if (value >= 100) progress.setVisibility(View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                chooseFile(params);
                return true;
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                boolean own = isOwn(Uri.parse(origin));
                if (own && !granted(Manifest.permission.ACCESS_FINE_LOCATION)) {
                    request(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
                }
                callback.invoke(origin, own, false);
            }

            @Override
            public void onPermissionRequest(PermissionRequest req) {
                if (!isOwn(req.getOrigin())) { req.deny(); return; }
                List<String> need = new ArrayList<>();
                for (String r : req.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && !granted(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && !granted(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
                }
                if (need.isEmpty()) { req.grant(req.getResources()); return; }
                pendingPermission = req;
                request(need.toArray(new String[0]));
            }
        });

        web.setDownloadListener((url, userAgent, disposition, mime, length) -> download(url, userAgent, disposition, mime));
    }

    /* ---------- переходы ---------- */

    private void open(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        web.loadUrl(data != null && isOwn(data) ? data.toString() : BuildConfig.START_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getData() != null) open(intent);
    }

    /** true — ссылку обработали сами (открыли снаружи), false — пусть грузится в окне. */
    private boolean route(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (scheme.equals("http") || scheme.equals("https")) {
            if (isOwn(uri) || !BuildConfig.EXTERNAL_IN_BROWSER) return false;
            outside(uri);
            return true;
        }
        if (scheme.equals("intent")) {
            try {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
                startActivity(intent);
            } catch (Exception e) {
                String fallback = null;
                try { fallback = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url"); } catch (Exception ignored) { }
                if (fallback != null) web.loadUrl(fallback);
            }
            return true;
        }
        outside(uri); // tel:, mailto:, tg:, viber:, whatsapp:, market: и прочие — системным приложениям
        return true;
    }

    private boolean isOwn(Uri uri) {
        String host = uri.getHost();
        if (host == null) return false;
        host = host.toLowerCase(Locale.ROOT);
        for (String h : BuildConfig.HOSTS.split(",")) {
            h = h.trim().toLowerCase(Locale.ROOT);
            if (h.startsWith("www.")) h = h.substring(4);
            if (!h.isEmpty() && (host.equals(h) || host.endsWith("." + h))) return true;
        }
        return false;
    }

    private void outside(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            toast(t("Нет приложения, чтобы открыть ссылку", "No app can open this link", "Немає застосунку, щоб відкрити посилання"));
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack() && !OFFLINE.equals(web.getUrl())) web.goBack();
        else super.onBackPressed();
    }

    /* ---------- офлайн ---------- */

    private boolean online() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        if (cm == null) return true;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void showOffline() {
        int brand = ContextCompat.getColor(this, R.color.brand);
        String color = String.format("%06x", brand & 0xFFFFFF);
        web.loadUrl(OFFLINE + "?lang=" + BuildConfig.LANG + "&color=" + color + "&online=" + online());
    }

    /** Доступно странице как window.BlockoApp. */
    public class Bridge {
        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> web.loadUrl(failedUrl != null ? failedUrl : BuildConfig.START_URL));
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> startActivity(Intent.createChooser(
                new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)));
        }
    }

    /* ---------- файлы ---------- */

    private void chooseFile(WebChromeClient.FileChooserParams params) {
        Intent pick = params.createIntent();
        if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        List<Intent> extra = new ArrayList<>();
        boolean images = false;
        for (String type : params.getAcceptTypes()) if (type.isEmpty() || type.startsWith("image")) images = true;
        if (images && granted(Manifest.permission.CAMERA)) {
            try {
                File dir = new File(getCacheDir(), "camera");
                dir.mkdirs();
                File photo = File.createTempFile("photo", ".jpg", dir);
                cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".files", photo);
                extra.add(new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
            } catch (Exception ignored) { cameraUri = null; }
        }
        Intent chooser = Intent.createChooser(pick, null);
        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extra.toArray(new Intent[0]));
        try {
            startActivityForResult(chooser, FILE_REQUEST);
        } catch (ActivityNotFoundException e) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != FILE_REQUEST || fileCallback == null) return;
        Uri[] uris = null;
        if (result == RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                uris = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                uris = new Uri[]{data.getData()};
            } else if (cameraUri != null) {
                uris = new Uri[]{cameraUri};
            }
        }
        fileCallback.onReceiveValue(uris);
        fileCallback = null;
    }

    private void download(String url, String userAgent, String disposition, String mime) {
        if (!url.startsWith("http")) {
            toast(t("Этот файл можно скачать только в браузере", "Open this file in a browser to download it", "Цей файл можна завантажити лише в браузері"));
            return;
        }
        try {
            String name = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.setMimeType(mime);
            r.addRequestHeader("User-Agent", userAgent);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) r.addRequestHeader("Cookie", cookies);
            r.setTitle(name);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            getSystemService(DownloadManager.class).enqueue(r);
            toast(t("Скачивается: ", "Downloading: ", "Завантажується: ") + name);
        } catch (Exception e) {
            outside(Uri.parse(url));
        }
    }

    /* ---------- разрешения ---------- */

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void request(String... permissions) {
        List<String> declared = new ArrayList<>();
        try {
            String[] list = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_PERMISSIONS).requestedPermissions;
            for (String p : permissions) for (String d : list) if (p.equals(d)) declared.add(p);
        } catch (Exception ignored) { }
        if (declared.isEmpty()) {
            if (pendingPermission != null) { pendingPermission.deny(); pendingPermission = null; }
            return;
        }
        requestPermissions(declared.toArray(new String[0]), PERMISSION_REQUEST);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (pendingPermission == null) return;
        List<String> ok = new ArrayList<>();
        for (String r : pendingPermission.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && granted(Manifest.permission.CAMERA)) ok.add(r);
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && granted(Manifest.permission.RECORD_AUDIO)) ok.add(r);
        }
        if (ok.isEmpty()) pendingPermission.deny();
        else pendingPermission.grant(ok.toArray(new String[0]));
        pendingPermission = null;
    }

    /* ---------- жизненный цикл ---------- */

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onPause() {
        web.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /* ---------- мелочи ---------- */

    private String t(String ru, String en, String uk) {
        switch (BuildConfig.LANG) {
            case "en": return en;
            case "uk": return uk;
            default: return ru;
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static boolean isLight(int color) {
        double l = 0.2126 * Color.red(color) + 0.7152 * Color.green(color) + 0.0722 * Color.blue(color);
        return l > 160;
    }

    private static int darker(int c) {
        return Color.rgb((int) (Color.red(c) * .55), (int) (Color.green(c) * .55), (int) (Color.blue(c) * .55));
    }

    private static int lighter(int c) {
        return Color.rgb(255 - (int) ((255 - Color.red(c)) * .4), 255 - (int) ((255 - Color.green(c)) * .4), 255 - (int) ((255 - Color.blue(c)) * .4));
    }
}
