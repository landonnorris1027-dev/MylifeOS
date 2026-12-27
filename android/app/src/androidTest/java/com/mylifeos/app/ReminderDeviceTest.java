package com.mylifeos.app;

import android.content.Context;
import android.os.Bundle;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

/** Arm a real alarm on an empty disposable emulator. Observe delivery outside instrumentation. */
public class ReminderDeviceTest {
    @Test public void arm() throws Exception {
        Bundle args = InstrumentationRegistry.getArguments();
        String id = args.getString("scenario", "");
        assumeTrue(id.matches("locked|denied|reboot") && android.os.Build.FINGERPRINT.contains("sdk_gphone"));
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        NativeSnapshotStore store = new NativeSnapshotStore(context);
        JSONObject initial = store.load(new JSONObject(), new JSONArray());
        assertEquals(0, initial.getJSONObject("entries").length());
        assertEquals(0, initial.getJSONArray("sessions").length());
        String date = "2026-12-25";
        JSONObject task = new JSONObject().put("id", id).put("name", id).put("date", date)
            .put("status", "scheduled").put("priority", "P1").put("durationMinutes", 1);
        JSONObject day = new JSONObject().put("date", date).put("tasks", new JSONArray().put(task));
        store.write(new JSONObject().put(SnapshotRules.LOGS, new JSONObject().put(date, day).toString()),
            initial.getLong("revision"), false, false);
        boolean vibrate = id.equals("locked");
        JSONObject data = new JSONObject().put("timerId", id).put("duration", id.equals("reboot") ? 75 : 20)
            .put("isFocusMode", true).put("taskId", id).put("taskName", id).put("taskDate", date)
            .put("taskDurationMinutes", 1).put("vibrationEnabled", vibrate).put("soundEnabled", false)
            .put("notificationsEnabled", true);
        JSONObject session = store.timer("start", id, data, System.currentTimeMillis())
            .getJSONArray("sessions").getJSONObject(0);
        CompletionReminderReceiver.schedule(context, session.getInt("notificationId"), session.getLong("endTime"),
            id, "M10", vibrate, false, true, id);
        assertTrue(CompletionReminderReceiver.matches(context, session));
    }
}
