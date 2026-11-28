package com.soporteit.cctv;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;

/** Descarga el APK nuevo (publicado en GitHub Releases) y abre el instalador de Android. */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            android.content.pm.PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject out = new JSObject();
            out.put("versionName", pi.versionName);
            out.put("versionCode", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("No se pudo leer la versión instalada.");
        }
    }

    /** Programa la revisión en segundo plano y pide permiso para mostrar notificaciones (Android 13+). */
    @PluginMethod
    public void scheduleBackgroundCheck(PluginCall call) {
        String repo = call.getString("repo", "");
        getContext().getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE).edit().putString("repo", repo).apply();
        schedule(getContext());
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
            && getContext().checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            getActivity().requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 7002);
        }
        call.resolve();
    }

    static void schedule(Context ctx) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        JobInfo job = new JobInfo.Builder(7001, new ComponentName(ctx, UpdateCheckService.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(15 * 60 * 1000L)
            .setPersisted(true)
            .build();
        js.schedule(job);
    }

    /** Descarga el APK a la carpeta de caché y lanza la instalación. */
    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Dirección de descarga no válida.");
            return;
        }
        final Context ctx = getContext();
        // Sin este permiso Android no deja instalar: se abre su pantalla de ajustes y se vuelve a intentar al regresar.
        if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.reject("Activa «Permitir de esta fuente» para Soporte IT y vuelve a pulsar Actualizar.", "NEEDS_PERMISSION");
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    File dir = new File(ctx.getCacheDir(), "updates");
                    if (!dir.exists() && !dir.mkdirs()) throw new Exception("No se pudo crear la carpeta temporal.");
                    File[] old = dir.listFiles();
                    if (old != null) for (File f : old) f.delete();
                    File apk = new File(dir, "soporte-it-update.apk");

                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(true);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    int code = c.getResponseCode();
                    if (code != 200) throw new Exception("El servidor respondió " + code + ".");
                    long total = c.getContentLengthLong();
                    InputStream in = c.getInputStream();
                    OutputStream out = new FileOutputStream(apk);
                    byte[] buf = new byte[32768];
                    long done = 0;
                    int lastPct = -1;
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) (done * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject p = new JSObject();
                                p.put("percent", pct);
                                notifyListeners("progress", p);
                            }
                        }
                    }
                    out.close();
                    in.close();
                    if (apk.length() < 100000) throw new Exception("El archivo descargado está incompleto.");

                    Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".updates", apk);
                    Intent install = new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(uri, "application/vnd.android.package-archive");
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(install);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("No se pudo descargar la actualización: " + e.getMessage());
                }
            }
        }).start();
    }
}
