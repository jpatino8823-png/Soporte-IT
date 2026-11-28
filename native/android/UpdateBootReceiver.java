package com.soporteit.cctv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Al reiniciar el teléfono, vuelve a programar la revisión de versiones nuevas. */
public class UpdateBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        AppUpdatePlugin.schedule(ctx);
    }
}
