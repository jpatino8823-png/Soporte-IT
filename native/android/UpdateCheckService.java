package com.soporteit.cctv;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Revisa en segundo plano (cada ~15 min, aunque la app esté cerrada) si GitHub publicó una versión nueva y avisa con una notificación. */
public class UpdateCheckService extends JobService {
    static final String PREFS = "soporteit_update";
    static final String CHANNEL = "updates";

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(() -> {
            try {
                check(getApplicationContext());
            } catch (Exception ignored) {
                // sin internet o límite de GitHub: se reintenta en la próxima ejecución
            }
            try {
                BackgroundAlerts.poll(getApplicationContext());
            } catch (Exception ignored) {
                // sin sesión o sin internet
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    static void check(Context ctx) throws Exception {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String repo = sp.getString("repo", "");
        if (repo.isEmpty()) return;
        HttpURLConnection c = (HttpURLConnection) new URL("https://api.github.com/repos/" + repo + "/releases/latest").openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(15000);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        if (c.getResponseCode() != 200) return;
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        }
        Matcher tag = Pattern.compile("\"tag_name\"\\s*:\\s*\"build-(\\d+)\"").matcher(sb);
        if (!tag.find()) return;
        long latest = Long.parseLong(tag.group(1));
        android.content.pm.PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
        long mine = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        if (latest <= mine) return;
        if (sp.getLong("notified", 0) >= latest) return; // ya se avisó de esta versión
        notifyUpdate(ctx, latest);
        sp.edit().putLong("notified", latest).apply();
    }

    static void notifyUpdate(Context ctx, long build) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Actualizaciones de la app", NotificationManager.IMPORTANCE_HIGH));
        }
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open == null) return;
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, flags);
        android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new android.app.Notification.Builder(ctx, CHANNEL) : new android.app.Notification.Builder(ctx);
        b.setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Soporte IT: hay una versión nueva")
            .setContentText("Compilación " + build + ". Toca para abrir la app e instalarla.")
            .setContentIntent(pi)
            .setAutoCancel(true);
        nm.notify(7001, b.build());
    }
}
