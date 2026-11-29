package com.soporteit.cctv;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.IntentSender;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.ArrayList;
import java.util.List;

/**
 * Autorización de Google Drive (scope drive.file: la app solo ve los archivos que ella misma crea).
 * Usa Google Play Services; no hace falta contraseña ni "client secret" dentro de la app.
 * Requiere un ID de cliente OAuth de tipo Android (paquete com.soporteit.cctv + SHA-1 de la llave de firma).
 */
@CapacitorPlugin(name = "DriveAuth")
public class DriveAuthPlugin extends Plugin {
    static final int REQ_AUTH = 7411;
    private static final String SCOPE_DRIVE = "https://www.googleapis.com/auth/drive.file";
    private static PluginCall pending;

    private AuthorizationRequest request() {
        List<Scope> scopes = new ArrayList<>();
        scopes.add(new Scope(SCOPE_DRIVE));
        return AuthorizationRequest.builder().setRequestedScopes(scopes).build();
    }

    /** interactive=true muestra la pantalla de permiso de Google si hace falta; false solo renueva en silencio. */
    @PluginMethod
    public void authorize(PluginCall call) {
        final boolean interactive = call.getBoolean("interactive", true);
        Identity.getAuthorizationClient(getActivity())
            .authorize(request())
            .addOnSuccessListener((AuthorizationResult result) -> {
                if (result.hasResolution()) {
                    if (!interactive) {
                        call.reject("NEEDS_CONSENT");
                        return;
                    }
                    PendingIntent pi = result.getPendingIntent();
                    if (pi == null) {
                        call.reject("No se pudo abrir la pantalla de permiso de Google.");
                        return;
                    }
                    try {
                        pending = call;
                        getActivity().startIntentSenderForResult(pi.getIntentSender(), REQ_AUTH, null, 0, 0, 0);
                    } catch (IntentSender.SendIntentException e) {
                        pending = null;
                        call.reject("No se pudo abrir la pantalla de permiso: " + e.getMessage());
                    }
                } else {
                    resolveToken(call, result);
                }
            })
            .addOnFailureListener(e -> call.reject(String.valueOf(e.getMessage() == null ? e.toString() : e.getMessage())));
    }

    /** La llama MainActivity.onActivityResult cuando Google responde a la pantalla de permiso. */
    static void handleResult(Activity activity, int resultCode, Intent data) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        if (resultCode != Activity.RESULT_OK || data == null) {
            call.reject("CANCELLED");
            return;
        }
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data);
            resolveToken(call, result);
        } catch (Exception e) {
            call.reject("No se pudo completar el permiso: " + e.getMessage());
        }
    }

    private static void resolveToken(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null || token.isEmpty()) {
            call.reject("Google no entregó un token de acceso.");
            return;
        }
        JSObject out = new JSObject();
        out.put("accessToken", token);
        call.resolve(out);
    }
}
