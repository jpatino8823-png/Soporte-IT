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
 * Avisos con la app cerrada. Cada ~15 min (UpdateCheckService) consulta Supabase y muestra una notificación por cada
 * solicitud, mensaje, cotización o aviso nuevo. No usa la sesión de la app: usa un código propio de este celular
 * (tabla alert_devices) con la función alerts_since de supabase/schema.sql, que devuelve solo lo que ese usuario puede ver
 * (el técnico, todo; el cliente, lo suyo). Así no se compite con la renovación de sesión de la app.
 */
final class BackgroundAlerts {
    private BackgroundAlerts() {}

    static String isoNow(long offsetMs) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(System.currentTimeMillis() + offsetMs));
    }

    private static String post(String url, String body, String apiKey) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestMethod("POST");
        c.setRequestProperty("apikey", apiKey);
        if (apiKey.startsWith("eyJ")) c.setRequestProperty("Authorization", "Bearer " + apiKey); // claves nuevas (sb_publishable_) no son JWT
        c.setRequestProperty("Content-Type", "application/json");
        c.setDoOutput(true);
        try (OutputStream os = c.getOutputStream()) {
            os.write(body.getBytes("UTF-8"));
        }
        if (c.getResponseCode() != 200) return null;
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        }
        return sb.toString();
    }

    static void poll(Context ctx) throws Exception {
        SharedPreferences sp = ctx.getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE);
        String url = sp.getString("sbUrl", "");
        String key = sp.getString("sbKey", "");
        String token = sp.getString("sbToken", "");
        boolean tech = sp.getBoolean("sbTech", false);
        if (url.isEmpty() || key.isEmpty() || token.isEmpty()) return;

        String since = sp.getString("alertsSince", "");
        String started = isoNow(0);
        if (since.isEmpty()) { // primera vez: solo se avisa de lo que llegue desde ahora
            sp.edit().putString("alertsSince", started).apply();
            return;
        }
        String lookback = isoNowFrom(since, -90000L); // margen por diferencias de reloj entre teléfonos

        String res = post(url + "/rest/v1/rpc/alerts_since", new JSONObject().put("p_token", token).put("p_since", lookback).toString(), key);
        if (res == null) return;
        JSONArray rows = new JSONArray(res);

        Set<String> seen = new HashSet<>(sp.getStringSet("alertsSeen", new HashSet<String>()));
        List<String[]> out = new ArrayList<>(); // {id, título, texto}

        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.getJSONObject(i);
            String model = r.optString("rmodel");
            String id = r.optString("rid");
            JSONObject f = r.optJSONObject("rdata");
            if (f == null) continue;
            String uid = model + ":" + id;
            if ("Ticket".equals(model)) {
                out.add(new String[] { "T" + uid, "Nueva solicitud", f.optString("clientName") + ": " + f.optString("title") });
            } else if ("Comment".equals(model)) {
                boolean fromClient = "CLIENTE".equals(f.optString("authorRole"));
                if (tech && fromClient) out.add(new String[] { "C" + uid, "Mensaje de " + f.optString("authorName"), f.optString("message") });
                else if (!tech && !fromClient) out.add(new String[] { "C" + uid, "Mensaje del técnico", f.optString("message") });
            } else if ("QuoteResponse".equals(model)) {
                boolean ok = "ACEPTADA".equals(f.optString("decision"));
                out.add(new String[] { "Q" + uid, ok ? "Cotización aceptada" : "Cotización rechazada", ok ? "El cliente aceptó la cotización." : "El cliente la rechazó." });
            } else if ("Notice".equals(model)) {
                if (f.optBoolean("read", false)) continue;
                out.add(new String[] { "N" + uid, f.optString("title"), f.optString("message") });
            } else if ("Quote".equals(model)) {
                String num = f.optString("number");
                out.add(new String[] { "U" + uid, "Nueva cotización", "Tienes una cotización para revisar" + (num.isEmpty() ? "." : ": " + num) });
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
