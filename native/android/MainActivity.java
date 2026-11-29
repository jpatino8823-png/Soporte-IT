package com.soporteit.cctv;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NetScanPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == DriveAuthPlugin.REQ_AUTH) {
            DriveAuthPlugin.handleResult(this, resultCode, data);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }
}
