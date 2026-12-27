package com.mylifeos.app;

import com.getcapacitor.BridgeActivity;
import android.content.pm.ActivityInfo;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Keep the manifest's portrait default on phones. Tablets follow the user's rotation setting.
        if (getResources().getConfiguration().smallestScreenWidthDp >= 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
        registerPlugin(NativeReminderPlugin.class);
        registerPlugin(NativeStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
