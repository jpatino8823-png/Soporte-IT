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
import android.util.Base64;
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

    /** Abre el correo con un PDF adjunto (se guarda en la caché y se comparte con el proveedor de archivos). */
    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            String b64 = call.getString("base64", "");
            String name = call.getString("filename", "documento.pdf").replaceAll("[^A-Za-z0-9._-]", "_");
            if (b64.isEmpty()) {
                call.reject("El documento está vacío.");
                return;
            }
            Context ctx = getContext();
            File dir = new File(ctx.getCacheDir(), "docs");
            dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 86_400_000L) f.delete();
            File out = new File(dir, name);
            try (FileOutputStream os = new FileOutputStream(out)) {
                os.write(Base64.decode(b64, Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".updates", out);
            Intent i = new Intent(Intent.ACTION_SEND);
            String mime = call.getString("mime", "");
            i.setType(!mime.isEmpty() ? mime : (Boolean.TRUE.equals(call.getBoolean("generic", false)) ? "application/pdf" : "message/rfc822"));
            String to = call.getString("to", "");
            if (!to.isEmpty()) i.putExtra(Intent.EXTRA_EMAIL, new String[] { to });
            i.putExtra(Intent.EXTRA_SUBJECT, call.getString("subject", ""));
            i.putExtra(Intent.EXTRA_TEXT, call.getString("body", ""));
            i.putExtra(Intent.EXTRA_STREAM, uri);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(i, call.getString("title", "Enviar por correo"));
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            ctx.startActivity(chooser);
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("No hay una app de correo instalada en el teléfono.");
        } catch (Exception e) {
            call.reject("No se pudo preparar el correo: " + e.getMessage());
        }
    }

    /** Menú de compartir del teléfono con un texto (enlace de la app, mensaje…). */
    @PluginMethod
    public void shareText(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            i.putExtra(Intent.EXTRA_SUBJECT, call.getString("title", ""));
            i.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            Intent chooser = Intent.createChooser(i, call.getString("title", "Compartir"));
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo abrir el menú de compartir: " + e.getMessage());
        }
    }

    /** Abre un enlace http(s) en el navegador o la app que corresponda (WhatsApp, Chrome, GitHub…). */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            call.reject("Enlace no válido.");
            return;
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No se pudo abrir el enlace: " + e.getMessage());
        }
    }

    /** Muestra una notificación del sistema (con la app abierta o en segundo plano). */
    @PluginMethod
    public void notify(PluginCall call) {
        String title = call.getString("title", "Soporte IT");
        String body = call.getString("body", "");
        Integer id = call.getInt("id", 8500);
        AppNotifier.show(getContext(), id == null ? 8500 : id, title, body);
        call.resolve();
    }

    /** Abre otra app por su paquete; si no está instalada abre «fallbackUrl» (si se da) o su ficha de Google Play. Resuelve {opened:boolean}. */
    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("package", "");
        JSObject out = new JSObject();
        if (pkg.isEmpty()) {
            call.reject("Falta el paquete.");
            return;
        }
        try {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launch);
                out.put("opened", true);
                call.resolve(out);
                return;
            }
            Intent store;
            String fallback = call.getString("fallbackUrl", "");
            if (fallback.startsWith("https://")) {
                store = new Intent(Intent.ACTION_VIEW, Uri.parse(fallback));
                store.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(store);
                out.put("opened", false);
                call.resolve(out);
                return;
            }
            try {
                store = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
                store.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(store);
            } catch (Exception noPlay) {
                store = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
                store.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(store);
            }
            out.put("opened", false);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("No se pudo abrir la app: " + e.getMessage());
        }
    }

    /** Guarda el código de avisos de este celular (Supabase) para poder avisar con la app cerrada. */
    @PluginMethod
    public void setSession(PluginCall call) {
        android.content.SharedPreferences sp = getContext().getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE);
        android.content.SharedPreferences.Editor e = sp.edit();
        e.remove("fbKey").remove("fbProject").remove("fbRefresh").remove("fbUid").remove("fbTech"); // restos de la versión con Firebase
        e.putString("sbUrl", call.getString("url", ""));
        e.putString("sbKey", call.getString("apiKey", ""));
        e.putString("sbToken", call.getString("token", ""));
        String uid = call.getString("uid", "");
        if (!uid.equals(sp.getString("sbUid", ""))) e.putString("alertsSince", ""); // otro usuario: se empieza de cero
        e.putString("sbUid", uid);
        e.putBoolean("sbTech", Boolean.TRUE.equals(call.getBoolean("tech", false)));
        e.apply();
        call.resolve();
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        getContext().getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE).edit()
            .remove("sbUrl").remove("sbKey").remove("sbToken").remove("sbUid").remove("sbTech")
            .remove("fbKey").remove("fbProject").remove("fbRefresh").remove("fbUid").remove("fbTech")
            .remove("alertsSince").remove("alertsSeen").apply();
        call.resolve();
    }

    /** Con la app abierta ya se avisa dentro de ella: se marca "visto hasta ahora" para no repetir avisos en segundo plano. */
    @PluginMethod
    public void touch(PluginCall call) {
        getContext().getSharedPreferences(UpdateCheckService.PREFS, Context.MODE_PRIVATE).edit().putString("alertsSince", BackgroundAlerts.isoNow(0)).apply();
        call.resolve();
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
