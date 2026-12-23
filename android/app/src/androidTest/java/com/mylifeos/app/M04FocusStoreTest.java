package com.mylifeos.app;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import java.io.File;
import static org.junit.Assert.*;

/** M04 instrumentation tests against the real NativeSnapshotStore on API 33 emulator. */
public class M04FocusStoreTest {
    private File directory;
    private Context context;
    private NativeSnapshotStore store;

    @Before public void setup() throws Exception {
        Context target = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String suffix = "mylifeos-m04-" + java.util.UUID.randomUUID();
        directory = new File(target.getCacheDir(), suffix);
        context = new ContextWrapper(target) {
            @Override public Context getApplicationContext() { return this; }
            @Override public SharedPreferences getSharedPreferences(String name, int mode) {
                return super.getSharedPreferences(suffix + name, mode);
            }
        };
        store = new NativeSnapshotStore(context, directory);
        store.load(new JSONObject().put("mylifeos_goals", "[]").put("mylifeos_habits", "[]"), new JSONArray());
    }

    private JSONObject seedTask(String taskDate) throws Exception {
        JSONObject task = new JSONObject()
            .put("id", "task-m04").put("name", "M04 Focus").put("date", taskDate)
            .put("status", "scheduled").put("priority", "P1").put("durationMinutes", 10)
            .put("origin", "habit").put("habitId", "habit-parity").put("goalId", "goal-parity");
        JSONObject day = new JSONObject().put("date", taskDate).put("tasks", new JSONArray().put(task));
        return new JSONObject().put(SnapshotRules.LOGS, new JSONObject().put(taskDate, day).toString());
    }

    private JSONObject startPayload(String timerId, String taskDate, int duration, boolean focus) {
        try {
            return new JSONObject().put("timerId", timerId).put("duration", duration).put("isFocusMode", focus)
                .put("taskId", "task-m04").put("taskName", "M04 Focus").put("taskDate", taskDate)
                .put("taskPriority", "P1").put("taskDurationMinutes", 10);
        } catch (Exception error) { throw new RuntimeException(error); }
    }

    @Test public void m04_1_and_4_storeParityAndBreakExclusion() throws Exception {
        long t0 = 1_766_476_800_000L;
        store.write(seedTask("2026-12-23"), 0, false, false);
        store.timer("start", "m04-parity", startPayload("m04-parity", "2026-12-23", 600, true), t0);
        store.timer("pause", "m04-parity", null, t0 + 120_000L);
        store.timer("resume", "m04-parity", null, t0 + 180_000L);
        store.timer("complete", "m04-parity", null, t0 + 210_000L);
        // Duplicate complete is a no-op
        store.timer("complete", "m04-parity", null, t0 + 220_000L);

        // Break must not add focus history
        store.timer("start", "m04-parity_break", startPayload("m04-parity_break", "2026-12-23", 300, false), t0 + 220_000L);
        store.timer("complete", "m04-parity_break", null, t0 + 520_000L);

        JSONArray history = new JSONArray(store.get().getJSONObject("entries").getString("mylifeos_focus_sessions"));
        assertEquals(1, history.length());
        JSONObject record = history.getJSONObject(0);
        assertEquals("2026-12-23", record.getString("taskDate"));
        assertEquals("habit-parity", record.getString("taskHabitId"));
        assertEquals("goal-parity", record.getString("goalId"));
        assertEquals("P1", record.getString("priority"));
        assertEquals(150.0, record.getDouble("actualFocusSeconds"), 0.001);
        assertEquals("measured", record.getString("measurement"));
        assertEquals("completed", record.getString("result"));
        assertFalse(record.getString("id").isEmpty());
    }

    @Test public void m04_3_clockRollbackWhileRunningAllowsPauseAndMarksEstimated() throws Exception {
        long t0 = 1_000_000L;
        store.write(seedTask("2026-12-23"), 0, false, false);
        store.timer("start", "m04-skew", startPayload("m04-skew", "2026-12-23", 600, true), t0);

        // Reconcile after rollback before startedAt must clamp and latch estimated
        JSONObject afterReconcile = store.reconcile(t0 - 120_000L);
        JSONObject session = afterReconcile.getJSONArray("sessions").getJSONObject(0);
        assertEquals("estimated", session.getString("measurement"));
        assertTrue(session.getDouble("remaining") >= 0 && session.getDouble("remaining") <= 600_000);

        // Pause after rollback must succeed (previously threw Invalid session deadline or remaining time)
        store.timer("pause", "m04-skew", null, t0 - 100_000L);
        store.timer("complete", "m04-skew", null, t0 + 60_000L);

        JSONObject record = new JSONArray(store.get().getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("estimated", record.getString("measurement"));
    }

    @Test public void m04_3_crossMidnightKeepsTaskDateAndPausedBlocksReplace() throws Exception {
        // 2026-12-23T23:59:00Z -> pause 2026-12-24T00:01:00Z -> resume 00:02:00Z -> complete 00:02:30Z
        long t0 = 1_798_070_340_000L;
        store.write(seedTask("2026-12-23"), 0, false, false);
        store.timer("start", "m04-midnight", startPayload("m04-midnight", "2026-12-23", 600, true), t0);
        store.timer("pause", "m04-midnight", null, t0 + 120_000L);

        // Paused session must block replace/import
        try {
            store.write(new JSONObject(), store.get().getLong("revision"), true, false);
            fail("Paused session must block replace");
        } catch (org.json.JSONException expected) {
            assertEquals(1, store.get().getJSONArray("sessions").length());
        }

        store.timer("resume", "m04-midnight", null, t0 + 180_000L);
        store.timer("complete", "m04-midnight", null, t0 + 210_000L);

        JSONObject record = new JSONArray(store.get().getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("2026-12-23", record.getString("taskDate"));
        assertEquals(150.0, record.getDouble("actualFocusSeconds"), 0.001);
        assertEquals("measured", record.getString("measurement"));
    }

    @Test public void m04_3_and_4_smallRollbackSkewMinutesAndForwardJump() throws Exception {
        long t0 = 1_000_000L;
        store.write(seedTask("2026-12-23"), 0, false, false);

        // Small rollback via reconcile (+60s -> +50s -> +70s complete) must mark estimated
        store.timer("start", "m04-small", startPayload("m04-small", "2026-12-23", 600, true), t0);
        store.reconcile(t0 + 60_000L);
        store.reconcile(t0 + 50_000L);
        store.timer("complete", "m04-small", null, t0 + 70_000L);
        JSONArray history = new JSONArray(store.get().getJSONObject("entries").getString("mylifeos_focus_sessions"));
        assertEquals("estimated", history.getJSONObject(0).getString("measurement"));

        // Separate task/store for pause 120s -> resume 180s -> rollback to 30s complete -> 120s = 2 minutes (not 1)
        File minsDir = new File(directory.getParentFile(), directory.getName() + "-mins");
        NativeSnapshotStore minsStore = new NativeSnapshotStore(context, minsDir);
        minsStore.load(new JSONObject().put("mylifeos_goals", "[]").put("mylifeos_habits", "[]"), new JSONArray());
        minsStore.write(seedTask("2026-12-23"), 0, false, false);
        minsStore.timer("start", "m04-mins", startPayload("m04-mins", "2026-12-23", 600, true), t0);
        minsStore.timer("pause", "m04-mins", null, t0 + 120_000L);
        minsStore.timer("resume", "m04-mins", null, t0 + 180_000L);
        minsStore.timer("complete", "m04-mins", null, t0 + 30_000L);
        JSONArray histAfterMins = new JSONArray(minsStore.get().getJSONObject("entries").getString("mylifeos_focus_sessions"));
        JSONObject minsRec = histAfterMins.getJSONObject(0);
        assertEquals(120.0, minsRec.getDouble("actualFocusSeconds"), 0.001);
        assertEquals("estimated", minsRec.getString("measurement"));
        assertEquals(2, minsStore.get().getJSONArray("sessions").getJSONObject(0).getInt("actualFocusMinutes"));
    }

    @Test public void m04_2_and_3_reconcileDPlus1msMeasuredAndHighWaterKeptOnFailedCheck() throws Exception {
        long t0 = 1_000_000L;
        long d = t0 + 600_000L;
        // First reconcile at D+1ms must NOT self-poison lastObservedAt -> stays measured
        File d1Dir = new File(directory.getParentFile(), directory.getName() + "-d1");
        NativeSnapshotStore d1Store = new NativeSnapshotStore(context, d1Dir);
        d1Store.load(new JSONObject().put("mylifeos_goals", "[]").put("mylifeos_habits", "[]"), new JSONArray());
        d1Store.write(seedTask("2026-12-23"), 0, false, false);
        d1Store.timer("start", "m04-d1", startPayload("m04-d1", "2026-12-23", 600, true), t0);
        d1Store.reconcile(d + 1);
        JSONObject d1Rec = new JSONArray(d1Store.get().getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("measured", d1Rec.getString("measurement"));

        // reconcile(T+9s) exposes highWater in view(), and a failed completion check keeps highWater intact
        File hwDir = new File(directory.getParentFile(), directory.getName() + "-hw");
        NativeSnapshotStore hwStore = new NativeSnapshotStore(context, hwDir);
        hwStore.load(new JSONObject().put("mylifeos_goals", "[]").put("mylifeos_habits", "[]"), new JSONArray());
        hwStore.write(seedTask("2026-12-23"), 0, false, false);
        String hwId = hwStore.timer("start", "m04-hw", startPayload("m04-hw", "2026-12-23", 600, true), t0)
            .getJSONArray("sessions").getJSONObject(0).getString("sessionId");
        JSONObject view9 = hwStore.reconcile(t0 + 9_000L);
        assertEquals(t0 + 9_000L, view9.getJSONArray("sessions").getJSONObject(0).getLong("lastObservedAt"));
        JSONObject badExpected = new JSONObject().put("id", hwId).put("timerId", "m04-hw")
            .put("taskId", "task-m04").put("taskDate", "2026-12-23").put("taskName", "M04 Focus")
            .put("plannedSeconds", 600).put("actualFocusSeconds", 8).put("startedAt", t0).put("endedAt", t0 + 8_000L)
            .put("result", "completed").put("measurement", "measured");
        try {
            hwStore.timer("complete", "m04-hw", null, t0 + 8_000L, badExpected);
            fail("Must reject measured expectation after rollback");
        } catch (org.json.JSONException expected) {
            assertEquals("Conflicting focus session", expected.getMessage());
        }
        // Retry must STILL detect rollback and reject measured!
        try {
            hwStore.timer("complete", "m04-hw", null, t0 + 8_000L, badExpected);
            fail("Retry must NOT lose high-water mark");
        } catch (org.json.JSONException expected) {
            assertEquals("Conflicting focus session", expected.getMessage());
        }
    }
}
