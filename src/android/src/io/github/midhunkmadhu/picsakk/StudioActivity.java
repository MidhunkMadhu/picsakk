package io.github.midhunkmadhu.picsakk;

import android.app.Activity;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.content.ContentValues;
import android.database.Cursor;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import org.json.JSONObject;
import java.io.OutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.LinkedHashSet;
import java.util.Set;

public final class StudioActivity extends Activity {
    private static final String ENTRY = "file:///android_asset/Studio.html";
    private static final int PICK_FILE = 1, PICK_TREE = 2, PICK_BRAND = 3;
    private WebView editor;
    private ValueCallback<Uri[]> pendingPick;
    private int folderRequest, brandRequest;
    private String batch, relativePath;
    private Uri parent, partial;
    private OutputStream output;
    private boolean mediaStore;
    private boolean editorBackEnabled;

    private void editorBack() {
        editor.evaluateJavascript("window.carouselBack?.()", null);
    }

    // Keep platform callbacks isolated so the same APK runs on Android 8–12.
    @android.annotation.TargetApi(33)
    private static final class EditorBackCallback implements android.window.OnBackInvokedCallback {
        private final StudioActivity activity;
        EditorBackCallback(StudioActivity activity) { this.activity = activity; }
        @Override public void onBackInvoked() { activity.editorBack(); }
        void setEnabled(boolean enabled) {
            android.window.OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            if (enabled) dispatcher.registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this);
            else dispatcher.unregisterOnBackInvokedCallback(this);
        }
    }
    private EditorBackCallback backCallback;

    @Override public void onBackPressed() {
        if (editorBackEnabled) editorBack();
        else super.onBackPressed();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        editor = new WebView(this);
        editor.setBackgroundColor(Color.WHITE);
        editor.setOnApplyWindowInsetsListener((view, inset) -> {
            view.setPadding(inset.getSystemWindowInsetLeft(), inset.getSystemWindowInsetTop(),
                            inset.getSystemWindowInsetRight(), inset.getSystemWindowInsetBottom());
            return inset;
        });
        setContentView(editor);
        if (Build.VERSION.SDK_INT >= 33) backCallback = new EditorBackCallback(this);
        editor.getSettings().setJavaScriptEnabled(true);
        editor.getSettings().setDomStorageEnabled(true);
        editor.getSettings().setAllowFileAccess(false);
        editor.getSettings().setAllowContentAccess(true);
        editor.getSettings().setBlockNetworkLoads(true);
        editor.getSettings().setAllowFileAccessFromFileURLs(false);
        editor.getSettings().setAllowUniversalAccessFromFileURLs(false);
        editor.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !ENTRY.equals(request.getUrl().toString());
            }
        });
        editor.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                                                        FileChooserParams params) {
                if (pendingPick != null) {
                    result.onReceiveValue(null);
                    return true;
                }
                pendingPick = result;
                boolean multiple = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                try {
                    openFilePicker(params.getAcceptTypes(), multiple);
                } catch (RuntimeException e) {
                    pendingPick = null;
                    result.onReceiveValue(null);
                    android.widget.Toast.makeText(StudioActivity.this, "Could not open the file picker.", android.widget.Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        editor.addJavascriptInterface(new ExportBridge(), "CarouselAndroid");
        editor.loadUrl(ENTRY);
    }

    private void openFilePicker(String[] accepted, boolean multiple) {
        Set<String> types = new LinkedHashSet<>();
        for (String entry : accepted) {
            for (String part : entry.split(",")) {
                String type = part.trim();
                if (type.contains("/")) types.add(type);
            }
        }
        boolean photos = types.size() == 1 && types.contains("image/*");
        if (photos && Build.VERSION.SDK_INT >= 33) {
            Intent picker = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
            if (multiple) picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, MediaStore.getPickImagesMaxLimit());
            try {
                startActivityForResult(picker, PICK_FILE);
                return;
            } catch (ActivityNotFoundException ignored) {
                // Fall back to the document picker on devices without the photo picker.
            }
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .setType(types.size() == 1 ? types.iterator().next() : "*/*");
        if (types.size() > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
        startActivityForResult(intent, PICK_FILE);
    }

    private static String name(String value) throws IOException {
        if (value.isEmpty() || value.equals(".") || value.equals("..") || value.contains("/") || value.contains("\\"))
            throw new IOException("Invalid output name");
        return value;
    }
    private void reply(int id, Object value, String error) {
        String result = value instanceof String ? JSONObject.quote((String)value) : String.valueOf(value);
        String js = "window.carouselReply(" + id + "," + result + "," +
                (error == null ? "null" : JSONObject.quote(error)) + ")";
        runOnUiThread(() -> editor.evaluateJavascript(js, null));
    }
    private void endBatch() {
        if (output != null) try { output.close(); } catch (IOException ignored) { }
        if (partial != null) try {
            if (mediaStore) getContentResolver().delete(partial, null, null);
            else DocumentsContract.deleteDocument(getContentResolver(), partial);
        } catch (Exception ignored) { }
        output = null; partial = null; parent = null; relativePath = null; batch = null; folderRequest = 0;
    }
    private void begin(JSONObject args, int id) throws Exception {
        if (batch != null) throw new IOException("Finish the current save first.");
        String folder = args.getString("folder");
        if (!folder.isEmpty()) name(folder);
        batch = folder;
        if (args.optBoolean("choose") || Build.VERSION.SDK_INT < 29) {
            folderRequest = id;
            runOnUiThread(() -> {
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), PICK_TREE); }
                catch (RuntimeException e) { endBatch(); reply(id, null, e.getMessage()); }
            });
        } else {
            mediaStore = true;
            String suffix = batch.isEmpty() ? "" : "/" + batch + " " + UUID.randomUUID().toString().substring(0,8);
            relativePath = Environment.DIRECTORY_DOWNLOADS + suffix + "/";
            reply(id, relativePath, null);
        }
    }
    private void openOutput(JSONObject args) throws Exception {
        if (batch == null || partial != null || folderRequest != 0) throw new IOException("Choose a destination first.");
        String filename = name(args.getString("name")), mime = args.getString("mime");
        if (!(mime.equals("image/png") || mime.equals("application/zip") || mime.equals("application/json")
                || mime.equals("application/pdf") || mime.equals("application/vnd.openxmlformats-officedocument.presentationml.presentation")))
            throw new IOException("Unknown output type.");
        if (mediaStore && Build.VERSION.SDK_INT >= 29) {
            ContentValues row = new ContentValues();
            row.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
            row.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            row.put(MediaStore.MediaColumns.RELATIVE_PATH, relativePath);
            row.put(MediaStore.MediaColumns.IS_PENDING, 1);
            partial = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row);
        } else {
            partial = DocumentsContract.createDocument(getContentResolver(), parent, mime, filename);
        }
        if (partial == null) throw new IOException("Could not create " + filename);
        output = getContentResolver().openOutputStream(partial, "w");
        if (output == null) throw new IOException("Could not open " + filename);
    }
    private android.content.SharedPreferences brands() {
        return getSharedPreferences("brand-library", MODE_PRIVATE);
    }
    private Uri brandUri(JSONObject args) throws Exception {
        String stored = brands().getString(args.getString("ref"), null);
        if (stored == null) throw new IOException("Relink this image to use it.");
        return Uri.parse(stored);
    }
    private void pickBrand(int id) {
        runOnUiThread(() -> {
            if (brandRequest != 0) { reply(id, null, "A file picker is already open."); return; }
            brandRequest = id;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                    .setType("image/*").putExtra(Intent.EXTRA_MIME_TYPES,
                    new String[]{"image/png","image/jpeg","image/gif","image/webp","image/svg+xml"});
            try { startActivityForResult(intent, PICK_BRAND); }
            catch (RuntimeException e) { brandRequest = 0; reply(id,null,e.toString()); }
        });
    }
    private void acceptBrand(Uri uri, int id) {
        if (uri == null) { reply(id,false,null); return; }
        try {
            String mime = getContentResolver().getType(uri);
            if (mime == null || !mime.matches("image/(png|jpeg|gif|webp|svg\\+xml)"))
                throw new IOException("Choose a PNG, JPEG, GIF, WebP or SVG.");
            getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String filename = "Brand image";
            try (Cursor c = getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null)) {
                if (c != null && c.moveToFirst()) filename = c.getString(0);
            }
            String key = UUID.randomUUID().toString();
            brands().edit().putString(key,uri.toString()).apply();
            reply(id,new JSONObject().put("ref",key).put("name",filename).put("mime",mime).toString(),null);
        } catch(Exception e) { reply(id,null,e.toString()); }
    }
    private String brandChunk(JSONObject args) throws Exception {
        long offset = args.getLong("offset");
        if (offset < 0) throw new IOException("Invalid image offset.");
        try (java.io.InputStream in = getContentResolver().openInputStream(brandUri(args))) {
            if (in == null) throw new IOException("Image unavailable. Relink it to continue.");
            while(offset > 0) {
                long n = in.skip(offset);
                if (n == 0) { if (in.read() < 0) return ""; n = 1; }
                offset -= n;
            }
            byte[] buffer = new byte[196608]; int size = 0;
            while(size < buffer.length) {
                int n = in.read(buffer,size,buffer.length-size);
                if(n < 0) break;
                size += n;
            }
            return Base64.encodeToString(buffer,0,size,Base64.NO_WRAP);
        }
    }
    private final class ExportBridge {
        @JavascriptInterface public void showTextKeyboard() {
            editor.post(() -> {
                if (editor.hasWindowFocus() && editor.hasFocus()) {
                    getSystemService(InputMethodManager.class).showSoftInput(editor, InputMethodManager.SHOW_IMPLICIT);
                }
            });
        }
        @JavascriptInterface public void setEditorBackEnabled(boolean enabled) {
            runOnUiThread(() -> {
                if (isDestroyed() || editorBackEnabled == enabled) return;
                editorBackEnabled = enabled;
                if (Build.VERSION.SDK_INT >= 33) backCallback.setEnabled(enabled);
            });
        }
        @JavascriptInterface public void request(String message) {
            int id = 0;
            try {
                JSONObject args = new JSONObject(message);
                id = args.getInt("id");
                switch (args.getString("action")) {
                    case "clipboardWrite":
                        getSystemService(ClipboardManager.class).setPrimaryClip(
                                ClipData.newPlainText("Picsakk text", args.getString("text")));
                        break;
                    case "clipboardRead":
                        ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
                        CharSequence text = clip != null && clip.getItemCount() > 0 ? clip.getItemAt(0).getText() : null;
                        reply(id, text == null ? "" : text.toString(), null);
                        return;
                    case "brandPick": pickBrand(id); return;
                    case "brandRead": reply(id,brandChunk(args),null); return;
                    case "brandInfo":
                        try (android.content.res.AssetFileDescriptor fd = getContentResolver().openAssetFileDescriptor(brandUri(args),"r")) {
                            reply(id,fd != null,null);
                        } catch(Exception e) { reply(id,false,null); }
                        return;
                    case "brandForget":
                        String token = args.getString("ref");
                        String old = brands().getString(token,null);
                        brands().edit().remove(token).apply();
                        if(old != null && !brands().getAll().containsValue(old)) {
                            try { getContentResolver().releasePersistableUriPermission(Uri.parse(old),Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                            catch(SecurityException ignored) { }
                        }
                        break;
                    case "begin": begin(args,id); return;
                    case "file": openOutput(args); break;
                    case "chunk":
                        if (output == null) throw new IOException("No open export file");
                        output.write(Base64.decode(args.getString("data"), Base64.NO_WRAP));
                        break;
                    case "commit":
                        if (output == null) throw new IOException("No open export file");
                        output.close(); output = null;
                        if (mediaStore && Build.VERSION.SDK_INT >= 29) {
                            ContentValues done = new ContentValues();
                            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                            if (getContentResolver().update(partial, done, null, null) != 1)
                                throw new IOException("Could not finish saving the file.");
                        }
                        partial = null; break;
                    case "end": endBatch(); break;
                    default: throw new IOException("Unknown editor command.");
                }
                reply(id, true, null);
            } catch (Exception e) { reply(id, null, e.toString()); }
        }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK_FILE && pendingPick != null) {
            ClipData items = result == RESULT_OK && data != null ? data.getClipData() : null;
            Set<Uri> picked = new LinkedHashSet<>();
            if (items != null) {
                for (int i = 0; i < items.getItemCount(); i++) {
                    Uri item = items.getItemAt(i).getUri();
                    if (item != null && "content".equals(item.getScheme())) picked.add(item);
                }
            }
            if (uri != null && "content".equals(uri.getScheme())) picked.add(uri);
            ValueCallback<Uri[]> callback = pendingPick;
            pendingPick = null;
            callback.onReceiveValue(picked.isEmpty() ? null : picked.toArray(new Uri[0]));
            if (result == RESULT_OK && picked.isEmpty())
                android.widget.Toast.makeText(this, "The picker did not return a readable file.", android.widget.Toast.LENGTH_LONG).show();
        }
        if (request == PICK_BRAND && brandRequest != 0) {
            int id = brandRequest; brandRequest = 0; acceptBrand(uri,id);
        }
        if (request == PICK_TREE && folderRequest != 0) {
            int id = folderRequest; folderRequest = 0;
            if (uri == null) { endBatch(); reply(id, false, null); return; }
            try {
                mediaStore = false;
                parent = DocumentsContract.buildDocumentUriUsingTree(uri, DocumentsContract.getTreeDocumentId(uri));
                if (!batch.isEmpty()) parent = DocumentsContract.createDocument(getContentResolver(),parent,
                        DocumentsContract.Document.MIME_TYPE_DIR, batch);
                if (parent == null) throw new IOException("Could not create the export folder.");
                String label = "chosen folder";
                try (Cursor c = getContentResolver().query(parent,new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)) {
                    if (c != null && c.moveToFirst()) label = c.getString(0);
                }
                reply(id,label,null);
            } catch(Exception e) { endBatch(); reply(id,null,e.toString()); }
        }
    }
    @Override protected void onPause() {
        editor.evaluateJavascript("window.carouselFlush?.()", null);
        super.onPause();
    }
    @Override protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && editorBackEnabled) backCallback.setEnabled(false);
        endBatch();
        super.onDestroy();
    }
}
