package com.duckgame.tvtest;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/** Shows the test page, which is packed inside the app, and lets it use the camera. */
public class MainActivity extends Activity {
    private static final String TAG = "DuckTvTest";
    // Google reserves this address for pages packed inside apps. The page has to
    // look like a secure site or Android won't let it open the camera.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;

    private WebView web;
    private volatile String soFar = ""; // results to show if the page crashes

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            openPage();
        } else {
            requestPermissions(new String[] {Manifest.permission.CAMERA}, 1);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (web == null) openPage(); // the page explains what to do if you said no
    }

    @Override
    protected void onStop() {
        super.onStop();
        finish(); // let go of the camera as soon as you leave
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    private void openPage() {
        try {
            web = new WebView(this);
        } catch (RuntimeException error) {
            Log.e(TAG, "No web engine", error);
            showText("This TV has no working Android System WebView, so the test can't run.\n\n"
                    + "Update or enable \"Android System WebView\" in the Play Store, then try again.");
            return;
        }
        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);
        web.setBackgroundColor(Color.BLACK);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Device(), "Device");
        web.setWebViewClient(new PackedPages());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                boolean ours = HOST.equals(request.getOrigin().getHost());
                for (String what : request.getResources()) {
                    if (ours && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(what)) {
                        request.grant(new String[] {what});
                        return;
                    }
                }
                request.deny();
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.i(TAG, message.messageLevel() + " " + message.message());
                return true;
            }
        });
        setContentView(web);
        web.requestFocus();
        web.loadUrl(ORIGIN + "/index.html");
    }

    private void showText(String message) {
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextSize(28);
        text.setTextColor(Color.WHITE);
        text.setBackgroundColor(Color.BLACK);
        text.setGravity(Gravity.CENTER);
        text.setPadding(80, 80, 80, 80);
        setContentView(text);
    }

    /** Answers every request from the files inside the app, and nothing else. */
    private class PackedPages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String path = request.getUrl().getPath();
            if (HOST.equals(request.getUrl().getHost()) && path != null) {
                try {
                    return new WebResourceResponse(typeOf(path), null, 200, "OK",
                            Collections.singletonMap("Cache-Control", "no-store"),
                            getAssets().open("page" + path));
                } catch (IOException missing) {
                    Log.w(TAG, "Not in the app: " + path);
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.e(TAG, "Page stopped. Crashed: " + detail.didCrash());
            web = null;
            showText((detail.didCrash() ? "The tracking crashed on this TV."
                    : "The TV ran out of memory and stopped the test.")
                    + "\n\nTake a photo of this screen. That's a result too.\n\n" + soFar);
            view.destroy();
            return true;
        }
    }

    private static String typeOf(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    /** What the TV itself says about its hardware, for the page to show. */
    private class Device {
        @JavascriptInterface
        public String describe() {
            JSONObject out = new JSONObject();
            try {
                out.put("model", Build.MANUFACTURER + " " + Build.MODEL);
                out.put("android", Build.VERSION.RELEASE);
                out.put("chip", Build.HARDWARE + " " + Build.SUPPORTED_ABIS[0]);
                PackageInfo engine = WebView.getCurrentWebViewPackage();
                out.put("webview", engine == null ? "unknown" : engine.versionName);
                ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
                ((ActivityManager) getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(memory);
                out.put("memoryMb", memory.totalMem / (1024 * 1024));
                out.put("freeMb", memory.availMem / (1024 * 1024));
                out.put("allowed", checkSelfPermission(Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED);
                out.put("cameras", cameras());
                out.put("usbCameras", usbCameras());
            } catch (JSONException error) {
                Log.e(TAG, "Could not describe the device", error);
            }
            return out.toString();
        }

        @JavascriptInterface
        public void remember(String results) {
            soFar = results;
        }

        /** Cameras Android lets apps use. */
        private JSONArray cameras() {
            JSONArray found = new JSONArray();
            try {
                CameraManager manager = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
                for (String id : manager.getCameraIdList()) {
                    Integer facing = manager.getCameraCharacteristics(id)
                            .get(CameraCharacteristics.LENS_FACING);
                    boolean external = facing != null
                            && facing == CameraCharacteristics.LENS_FACING_EXTERNAL;
                    found.put(external ? "USB" : "built-in");
                }
            } catch (Exception error) { // some TVs have no camera service at all
                Log.w(TAG, "Could not list cameras", error);
            }
            return found;
        }

        /** Webcams on the USB port, whether or not Android lets apps use them. */
        private JSONArray usbCameras() {
            JSONArray found = new JSONArray();
            UsbManager manager = (UsbManager) getSystemService(Context.USB_SERVICE);
            if (manager == null) return found;
            for (UsbDevice device : manager.getDeviceList().values()) {
                for (int i = 0; i < device.getInterfaceCount(); i++) {
                    if (device.getInterface(i).getInterfaceClass() == UsbConstants.USB_CLASS_VIDEO) {
                        String name = device.getProductName();
                        found.put(name == null ? "unnamed webcam" : name);
                        break;
                    }
                }
            }
            return found;
        }
    }
}
