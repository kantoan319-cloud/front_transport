package mg.cuabe.gestionbus.nativeapp;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Acces a l'API iZOTRA sans WebView : requetes HTTP et cookie de session. */
final class Api {

    static final String BASE = "https://front-transport-chi.vercel.app/api";

    interface Callback {
        void ok(JSONObject body);
        void ko(String message);
    }

    interface ArrayCallback {
        void ok(JSONArray body);
        void ko(String message);
    }

    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final String PREFS = "izotra-native";
    private static String cookie = null;

    private Api() {}

    static void init(Context context) {
        if (cookie != null) return;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cookie = prefs.getString("cookie", null);
    }

    private static void saveCookie(Context context, String value) {
        cookie = value;
        context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString("cookie", value).apply();
    }

    static void clearCookie(Context context) {
        saveCookie(context, null);
    }

    private static class Result {
        final int status;
        final String body;
        final String error;
        Result(int status, String body, String error) { this.status = status; this.body = body; this.error = error; }
    }

    private static Result call(Context context, String method, String path, JSONObject payload) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE + path);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("Accept", "application/json");
            if (cookie != null && !cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
            if (payload != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                byte[] data = payload.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(data);
                }
            }
            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            StringBuilder text = new StringBuilder();
            if (stream != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) text.append(line);
                }
            }
            Map<String, List<String>> headers = conn.getHeaderFields();
            List<String> setCookies = headers.get("Set-Cookie");
            if (setCookies != null && !setCookies.isEmpty()) {
                StringBuilder jar = new StringBuilder();
                for (String item : setCookies) {
                    String pair = item.split(";", 2)[0].trim();
                    if (pair.contains("=")) {
                        if (jar.length() > 0) jar.append("; ");
                        jar.append(pair);
                    }
                }
                if (jar.length() > 0) saveCookie(context, jar.toString());
            }
            return new Result(status, text.toString(), null);
        } catch (Exception e) {
            return new Result(0, "", "Impossible de contacter le serveur.");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String errorMessage(Result result) {
        if (result.error != null) return result.error;
        try {
            JSONObject json = new JSONObject(result.body);
            Object message = json.opt("message");
            if (message instanceof JSONArray) {
                JSONArray list = (JSONArray) message;
                StringBuilder text = new StringBuilder();
                for (int i = 0; i < list.length(); i++) {
                    if (i > 0) text.append(", ");
                    text.append(list.optString(i));
                }
                if (text.length() > 0) return text.toString();
            } else if (message instanceof String && !((String) message).isEmpty()) {
                return (String) message;
            }
        } catch (JSONException ignored) { /* reponse non JSON */ }
        if (result.status == 401) return "Identifiants invalides.";
        return "Erreur " + result.status;
    }

    static void requestObject(final Context context, final String method, final String path,
                              final JSONObject payload, final boolean needObject, final Callback callback) {
        POOL.execute(() -> {
            final Result result = call(context, method, path, payload);
            MAIN.post(() -> {
                if (result.status >= 200 && result.status < 300) {
                    try {
                        JSONObject json = result.body.isEmpty() ? new JSONObject() : new JSONObject(result.body);
                        callback.ok(json);
                    } catch (JSONException e) {
                        callback.ko("Reponse du serveur illisible.");
                    }
                } else {
                    callback.ko(errorMessage(result));
                }
            });
        });
    }

    /** Pour les reponses qui sont un tableau JSON (listes). */
    static void requestArray(final Context context, final String method, final String path, final ArrayCallback callback) {
        POOL.execute(() -> {
            final Result result = call(context, method, path, null);
            MAIN.post(() -> {
                if (result.status >= 200 && result.status < 300) {
                    try {
                        JSONArray json = result.body.trim().startsWith("[") ? new JSONArray(result.body) : new JSONArray();
                        callback.ok(json);
                    } catch (JSONException e) {
                        callback.ko("Reponse du serveur illisible.");
                    }
                } else {
                    callback.ko(errorMessage(result));
                }
            });
        });
    }
}
