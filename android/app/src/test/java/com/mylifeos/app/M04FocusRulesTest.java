package com.mylifeos.app;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

/** M04 JVM verification for timing accuracy, idempotency, clock skew, and cross-platform parity. */
public class M04FocusRulesTest {
    private static JSONObject taskSnapshot(String taskDate, String habitId, String goalId, String priority) throws Exception {
        JSONObject task = new JSONObject()
            .put("id", "task-m04")
            .put("name", "M04 Focus")
            .put("date", taskDate)
            .put("status", "scheduled")
            .put("priority", priority)
            .put("durationMinutes", 10)
            .put("origin", habitId == null ? "manual" : "habit");
        if (habitId != null) task.put("habitId", habitId);
        if (goalId != null) task.put("goalId", goalId);
        JSONObject day = new JSONObject().put("date", taskDate).put("tasks", new JSONArray().put(task));
        JSONObject snapshot = SnapshotRules.empty();
        snapshot.getJSONObject("entries").put(SnapshotRules.LOGS, new JSONObject().put(taskDate, day).toString());
        return snapshot;
    }

    private static JSONObject focusSession(String timerId, String taskDate, long startNow) throws Exception {
        return new JSONObject()
            .put("timerId", timerId)
            .put("sessionId", "android-parity-id")
            .put("duration", 600)
            .put("remaining", 600000)
            .put("startedAt", startNow)
            .put("lastObservedAt", startNow)
            .put("measurement", "measured")
            .put("endTime", startNow + 600000)
            .put("isFocusMode", true)
            .put("isActive", true)
            .put("state", "running")
            .put("notificationId", 101)
            .put("taskId", "task-m04")
            .put("taskName", "M04 Focus")
            .put("taskDate", taskDate)
            .put("taskPriority", "P1");
    }

    @Test public void m04_1_and_4_paritySequenceAndBreakExcluded() throws Exception {
        long t0 = 1_766_476_800_000L;
        JSONObject snapshot = taskSnapshot("2026-12-23", "habit-parity", "goal-parity", "P1");
        JSONObject session = focusSession("m04-parity", "2026-12-23", t0);
        snapshot.getJSONObject("sessions").put("m04-parity", session);

        // 120s focus -> pause
        long t1 = t0 + 120_000L;
        session.put("remaining", session.getLong("endTime") - t1).put("isActive", false).put("state", "paused").put("lastObservedAt", t1);
        // 60s pause -> resume
        long t2 = t1 + 60_000L;
        session.put("endTime", t2 + session.getLong("remaining")).put("isActive", true).put("state", "running").put("lastObservedAt", t2);
        // 30s focus -> complete
        long t3 = t2 + 30_000L;
        assertTrue(SnapshotRules.complete(snapshot, "m04-parity", t3, true));
        // Duplicate complete must be a no-op
        assertFalse(SnapshotRules.complete(snapshot, "m04-parity", t3 + 5000L, true));

        // Break session must not add focus history
        JSONObject rest = new JSONObject(session.toString())
            .put("timerId", "m04-parity_break")
            .put("isFocusMode", false)
            .put("state", "running")
            .put("isActive", true)
            .put("duration", 300)
            .put("remaining", 300000)
            .put("endTime", t3 + 300000);
        snapshot.getJSONObject("sessions").put("m04-parity_break", rest);
        assertTrue(SnapshotRules.complete(snapshot, "m04-parity_break", t3 + 300000, false));

        JSONArray history = new JSONArray(snapshot.getJSONObject("entries").getString("mylifeos_focus_sessions"));
        assertEquals(1, history.length());
        JSONObject record = history.getJSONObject(0);
        assertEquals("m04-parity", record.getString("timerId"));
        assertEquals("task-m04", record.getString("taskId"));
        assertEquals("2026-12-23", record.getString("taskDate"));
        assertEquals("habit-parity", record.getString("taskHabitId"));
        assertEquals("goal-parity", record.getString("goalId"));
        assertEquals("P1", record.getString("priority"));
        assertEquals(600.0, record.getDouble("plannedSeconds"), 0.001);
        assertEquals(150.0, record.getDouble("actualFocusSeconds"), 0.001);
        assertEquals("completed", record.getString("result"));
        assertEquals("measured", record.getString("measurement"));
        assertFalse(record.getString("id").isEmpty());
        SnapshotRules.validate(snapshot);

        JSONObject summary = new JSONObject()
            .put("timerId", record.getString("timerId"))
            .put("taskId", record.getString("taskId"))
            .put("taskDate", record.getString("taskDate"))
            .put("taskHabitId", record.getString("taskHabitId"))
            .put("goalId", record.getString("goalId"))
            .put("priority", record.getString("priority"))
            .put("plannedSeconds", record.getDouble("plannedSeconds"))
            .put("actualFocusSeconds", record.getDouble("actualFocusSeconds"))
            .put("result", record.getString("result"))
            .put("measurement", record.getString("measurement"))
            .put("uniqueIdPresent", !record.getString("id").isEmpty())
            .put("breakExcluded", history.length() == 1);
        System.out.println("[M04_ANDROID_PARITY]" + summary.toString());
    }

    @Test public void m04_3_clockRollbackAndNullRefsNeverProduceMeasuredOrLiteralNull() throws Exception {
        long t0 = 1_000_000L;
        JSONObject snapshot = taskSnapshot("2026-12-23", null, null, "none");
        JSONObject session = focusSession("m04-skew", "2026-12-23", t0)
            .put("taskHabitId", JSONObject.NULL)
            .put("goalId", JSONObject.NULL)
            .put("taskPriority", JSONObject.NULL);
        snapshot.getJSONObject("sessions").put("m04-skew", session);

        // Clock rolls back before startedAt
        long rolledBack = t0 - 120_000L;
        assertTrue(SnapshotRules.isClockSkewed(session, rolledBack));
        assertTrue(SnapshotRules.complete(snapshot, "m04-skew", rolledBack, true));
        JSONObject record = new JSONArray(snapshot.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("estimated", record.getString("measurement"));
        assertFalse(record.has("taskHabitId"));
        assertFalse(record.has("goalId"));
        assertEquals("none", record.getString("priority"));
        assertTrue(record.getDouble("actualFocusSeconds") >= 0 && record.getDouble("actualFocusSeconds") <= 600);
        SnapshotRules.validate(snapshot);
    }

    @Test public void m04_2_unfinishedSessionBlocksCrossDateReschedule() throws Exception {
        JSONObject previous = taskSnapshot("2026-12-23", null, null, "none");
        previous.getJSONObject("sessions").put("m04-run", focusSession("m04-run", "2026-12-23", 1000L));
        JSONObject next = taskSnapshot("2026-12-24", null, null, "none");
        try {
            SnapshotRules.protectSessions(previous, next);
            fail("Moving an active task to another date must be rejected");
        } catch (org.json.JSONException expected) {
            assertTrue(expected.getMessage().contains("Cannot remove an unfinished session task"));
        }
    }

    @Test public void m04_3_and_4_forwardJumpLateCompleteAndLegacyPausedRollback() throws Exception {
        long t0 = 1_000_000L;
        // Forward jump >60s past deadline marks estimated and caps endedAt at deadline
        JSONObject fwd = taskSnapshot("2026-12-23", null, null, "none");
        fwd.getJSONObject("sessions").put("f", focusSession("f", "2026-12-23", t0));
        assertTrue(SnapshotRules.complete(fwd, "f", t0 + 86_400_000L, false));
        JSONObject fwdRec = new JSONArray(fwd.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("estimated", fwdRec.getString("measurement"));
        assertEquals(t0 + 600_000L, fwdRec.getLong("endedAt"));

        // Explicit manual complete 5s late caps endedAt at exact deadline (matches alarm race)
        JSONObject late = taskSnapshot("2026-12-23", null, null, "none");
        late.getJSONObject("sessions").put("f", focusSession("f", "2026-12-23", t0));
        assertTrue(SnapshotRules.complete(late, "f", t0 + 605_000L, true));
        JSONObject lateRec = new JSONArray(late.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals(t0 + 600_000L, lateRec.getLong("endedAt"));
        assertEquals(600.0, lateRec.getDouble("actualFocusSeconds"), 0.001);

        // Legacy paused record without lastObservedAt completed before startedAt -> estimated
        JSONObject leg = taskSnapshot("2026-12-23", null, null, "none");
        JSONObject legSess = focusSession("f", "2026-12-23", t0)
            .put("isActive", false).put("state", "paused").put("remaining", 480_000);
        legSess.remove("lastObservedAt");
        leg.getJSONObject("sessions").put("f", legSess);
        assertTrue(SnapshotRules.complete(leg, "f", t0 - 60_000L, true));
        JSONObject legRec = new JSONArray(leg.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("estimated", legRec.getString("measurement"));
    }

    @Test public void m04_2_and_3_naturalCompletionRaceAndForwardJumpStopParity() throws Exception {
        long t0 = 1_000_000L;
        long d = t0 + 600_000L;
        JSONObject snap = taskSnapshot("2026-12-23", null, null, "none");
        JSONObject session = focusSession("f", "2026-12-23", t0);
        snap.getJSONObject("sessions").put("f", session);
        assertTrue(SnapshotRules.complete(snap, "f", d, false));
        JSONObject saved = new JSONArray(snap.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);

        // D-1ms manual complete vs authoritative alarm completion at D converges
        JSONObject minus1 = new JSONObject(saved.toString())
            .put("actualFocusSeconds", 599.999).put("endedAt", d - 1);
        SnapshotRules.requireSameFocusOrNaturalCompletion(saved, minus1, session);

        // D+60001ms estimated complete vs authoritative alarm completion at D converges
        JSONObject plus60s = new JSONObject(saved.toString())
            .put("measurement", "estimated").put("endedAt", d);
        SnapshotRules.requireSameFocusOrNaturalCompletion(saved, plus60s, session);

        // D+1ms late stop vs authoritative alarm completion at D converges
        JSONObject lateStop = new JSONObject(saved.toString())
            .put("result", "stopped").put("endedAt", d + 1);
        SnapshotRules.requireSameFocusOrNaturalCompletion(saved, lateStop, session);

        // Genuine conflict (early 300s vs 600s) MUST still be rejected
        try {
            JSONObject conflict = new JSONObject(saved.toString())
                .put("actualFocusSeconds", 300.0).put("endedAt", t0 + 300_000L);
            SnapshotRules.requireSameFocusOrNaturalCompletion(saved, conflict, session);
            fail("Genuine measurement conflict must be rejected");
        } catch (org.json.JSONException expected) {
            assertEquals("Conflicting focus session", expected.getMessage());
        }

        // Forward jump >60s stop marks estimated (matches Windows)
        JSONObject stopSnap = taskSnapshot("2026-12-23", null, null, "none");
        JSONObject stopSess = focusSession("f", "2026-12-23", t0);
        stopSnap.getJSONObject("sessions").put("f", stopSess);
        SnapshotRules.recordFocus(stopSnap, stopSess, d + 60_001L, "stopped");
        JSONObject stopRec = new JSONArray(stopSnap.getJSONObject("entries").getString("mylifeos_focus_sessions")).getJSONObject(0);
        assertEquals("estimated", stopRec.getString("measurement"));
    }
}
