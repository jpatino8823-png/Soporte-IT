package com.soporteit.cctv;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Avisos con la app cerrada. Cada ~15 min (UpdateCheckService) consulta Firestore con la sesión del usuario y muestra
 * una notificación por cada solicitud, mensaje, cotización o aviso nuevo. Las reglas de Firestore siguen mandando:
 * el técnico ve todo; el cliente solo lo suyo.
 */
final class BackgroundAlerts {
    private BackgroundAlerts() {}

    static String isoNow(long offsetMs) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(System.currentTimeMillis() + offsetMs));
    }

    private static String http(String url, String method, String body, String contentType, String bearer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestMethod(method);
        if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", contentType);
            try (OutputStream os = c.getOutputStream()) {
                os.write(body.getBytes("UTF-8"));
            }
        }
        if (c.getResponseCode() != 200) return null;
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        }
        return sb.toString();
    }

    private static String str(JSONObject fields, String k) {
        JSONObject v = fields.optJSONObject(k);
        return v == null ? "" : v.optString("stringValue", "");
    }

    private static boolean bool(JSONObject fields, String k) {
        JSONObject v = fields.optJSONObject(k);
        return v != null && v.optBoolean("booleanValue", false);
    }

    private static JSONArray query(String project, String token, String collection, String field, String op, String value) throws Exception {
        JSONObject filter = new JSONObject();
        JSONObject ff = new JSONObject();
        ff.put("field", new JSONObject().put("fieldPath", field));
        ff.put("op", op);
        ff.put("value", new JSONObject().put("stringValue", value));
        filter.put("fieldFilter", ff);
        JSONObject sq = new JSONObject();
        sq.put("from", new JSONArray().put(new JSONObject().put("collectionId", collection)));
        sq.put("where", filter);
        sq.put("limit", 100);
        String res = http("https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents:runQuery", "POST",
            new JSONObject().put("structuredQuery", sq).toString(), "application/json", token);
        return res == null ? new JSONArray() : new JSONArray(res);
    }

    static void poll(Context ctx) throws Exception {
        SharedPreferences sp = ctx.getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE);
        String key = sp.getString("fbKey", "");
        String project = sp.getString("fbProject", "");
        String refresh = sp.getString("fbRefresh", "");
        String uid = sp.getString("fbUid", "");
        boolean tech = sp.getBoolean("fbTech", false);
        if (key.isEmpty() || project.isEmpty() || refresh.isEmpty() || uid.isEmpty()) return;

        String since = sp.getString("alertsSince", "");
        String started = isoNow(0);
        if (since.isEmpty()) { // primera vez: solo se avisa de lo que llegue desde ahora
            sp.edit().putString("alertsSince", started).apply();
            return;
        }
        String lookback = isoNowFrom(since, -90000L); // margen por diferencias de reloj entre teléfonos

        String tok = http("https://securetoken.googleapis.com/v1/token?key=" + URLEncoder.encode(key, "UTF-8"), "POST",
            "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8"), "application/x-www-form-urlencoded", null);
        if (tok == null) return;
        JSONObject tj = new JSONObject(tok);
        String idToken = tj.optString("id_token", "");
        if (idToken.isEmpty()) return;
        String newRefresh = tj.optString("refresh_token", "");
        if (!newRefresh.isEmpty() && !newRefresh.equals(refresh)) sp.edit().putString("fbRefresh", newRefresh).apply();

        Set<String> seen = new HashSet<>(sp.getStringSet("alertsSeen", new HashSet<String>()));
        List<String[]> out = new ArrayList<>(); // {id, título, texto}

        if (tech) {
            JSONArray tk = query(project, idToken, "Ticket", "createdAt", "GREATER_THAN", lookback);
            for (int i = 0; i < tk.length(); i++) {
                JSONObject d = tk.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null) continue;
                out.add(new String[] { "T" + d.optString("name"), "Nueva solicitud", str(f, "clientName") + ": " + str(f, "title") });
            }
            JSONArray cm = query(project, idToken, "Comment", "createdAt", "GREATER_THAN", lookback);
            for (int i = 0; i < cm.length(); i++) {
                JSONObject d = cm.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null || !"CLIENTE".equals(str(f, "authorRole"))) continue;
                out.add(new String[] { "C" + d.optString("name"), "Mensaje de " + str(f, "authorName"), str(f, "message") });
            }
            JSONArray qr = query(project, idToken, "QuoteResponse", "createdAt", "GREATER_THAN", lookback);
            for (int i = 0; i < qr.length(); i++) {
                JSONObject d = qr.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null) continue;
                boolean ok = "ACEPTADA".equals(str(f, "decision"));
                out.add(new String[] { "Q" + d.optString("name"), ok ? "Cotización aceptada" : "Cotización rechazada", ok ? "El cliente aceptó la cotización." : "El cliente la rechazó." });
            }
        } else {
            JSONArray nt = query(project, idToken, "Notice", "ticketOwner", "EQUAL", uid);
            for (int i = 0; i < nt.length(); i++) {
                JSONObject d = nt.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null || bool(f, "read") || str(f, "createdAt").compareTo(lookback) <= 0) continue;
                out.add(new String[] { "N" + d.optString("name"), str(f, "title"), str(f, "message") });
            }
            JSONArray cm = query(project, idToken, "Comment", "ticketOwner", "EQUAL", uid);
            for (int i = 0; i < cm.length(); i++) {
                JSONObject d = cm.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null || "CLIENTE".equals(str(f, "authorRole")) || str(f, "createdAt").compareTo(lookback) <= 0) continue;
                out.add(new String[] { "C" + d.optString("name"), "Mensaje del técnico", str(f, "message") });
            }
            JSONArray qt = query(project, idToken, "Quote", "ticketOwner", "EQUAL", uid);
            for (int i = 0; i < qt.length(); i++) {
                JSONObject d = qt.getJSONObject(i).optJSONObject("document");
                if (d == null) continue;
                JSONObject f = d.optJSONObject("fields");
                if (f == null || str(f, "createdAt").compareTo(lookback) <= 0) continue;
                out.add(new String[] { "U" + d.optString("name"), "Nueva cotización", "Tienes una cotización para revisar" + (str(f, "number").isEmpty() ? "." : ": " + str(f, "number")) });
            }
        }

        List<String[]> fresh = new ArrayList<>();
        for (String[] n : out) if (seen.add(n[0])) fresh.add(n);
        if (seen.size() > 300) seen.clear(); // evita que la lista crezca sin fin
        if (fresh.size() <= 4) {
            for (String[] n : fresh) AppNotifier.show(ctx, 8000 + Math.abs(n[0].hashCode() % 900), n[1], n[2]);
        } else {
            AppNotifier.show(ctx, 8999, fresh.size() + " avisos nuevos", fresh.get(0)[1] + ": " + fresh.get(0)[2] + " y más.");
        }
        sp.edit().putStringSet("alertsSeen", seen).putString("alertsSince", started).apply();
    }

    private static String isoNowFrom(String iso, long offsetMs) {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("UTC"));
            return f.format(new Date(f.parse(iso).getTime() + offsetMs));
        } catch (Exception e) {
            return iso;
        }
    }
}
