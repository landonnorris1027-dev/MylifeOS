package com.mylifeos.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Iterator;

/** Pure snapshot rules shared by the foreground plugin and alarm receiver. */
final class SnapshotRules {
    static final String LOGS = "mylifeos_daily_logs";
    static final String[] KEYS = { "mylifeos_habits", "mylifeos_goals", LOGS, "mylifeos_lang",
        "mylifeos_focus_settings", "mylifeos_profile_settings", "mylifeos_planner_settings",
        "mylifeos_recovery_points", "mylifeos_desktop_settings", "mylifeos_focus_sessions" };

    static JSONObject empty() throws JSONException {
        return new JSONObject().put("formatVersion", 1).put("revision", 0)
            .put("entries", new JSONObject()).put("sessions", new JSONObject()).put("completions", new JSONObject());
    }

    static boolean finite(Object value) {
        return value instanceof Number && Double.isFinite(((Number) value).doubleValue());
    }

    static void require(boolean valid, String reason) throws JSONException {
        if (!valid) throw new JSONException(reason);
    }

    static boolean text(Object value) { return value instanceof String && !((String) value).trim().isEmpty(); }
    static boolean date(String value) {
        if (!value.matches("\\d{4}-\\d{2}-\\d{2}")) return false;
        java.text.SimpleDateFormat format = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT);
        format.setLenient(false);
        try { return format.format(format.parse(value)).equals(value); } catch (java.text.ParseException error) { return false; }
    }

    static void validate(JSONObject snapshot) throws JSONException {
        require(snapshot.optInt("formatVersion") == 1, "Unsupported native snapshot format");
        require(finite(snapshot.opt("revision")) && snapshot.getLong("revision") >= 0
            && snapshot.getDouble("revision") == snapshot.getLong("revision"), "Invalid native revision");
        JSONObject entries = snapshot.getJSONObject("entries");
        Iterator<String> keys = entries.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            require(entries.get(key) instanceof String, "Invalid entry " + key);
            String raw = entries.getString(key);
            if (key.equals("mylifeos_lang")) { require(raw.equals("zh") || raw.equals("en"), "Invalid language"); continue; }
            if (key.equals("mylifeos_goals") || key.equals("mylifeos_habits")) {
                JSONArray records = new JSONArray(raw);
                java.util.HashSet<String> seen = new java.util.HashSet<>();
                for (int i = 0; i < records.length(); i++) {
                    JSONObject record = records.getJSONObject(i);
                    require(text(record.opt("id")) && seen.add(record.getString("id")) && text(record.opt("name")), "Invalid or duplicate record");
                    if (key.equals("mylifeos_habits")) {
                        require(record.optInt("dailyQuota") > 0 && record.optInt("defaultDurationMinutes") > 0,
                            "Invalid habit duration or quota");
                        require(record.optString("priority").matches("P[123]"), "Invalid habit priority");
                        require(record.optString("effectiveType").matches("permanent|range"), "Invalid habit effective type");
                        for (String field : new String[] { "startDate", "endDate" })
                            if (record.has(field)) require(date(record.getString(field)), "Invalid habit date");
                        if (record.has("weekdays")) {
                            JSONArray days = record.getJSONArray("weekdays");
                            require(days.length() > 0, "Empty weekday rule");
                            java.util.HashSet<Integer> weekdays = new java.util.HashSet<>();
                            for (int j = 0; j < days.length(); j++) require(days.getInt(j) >= 0 && days.getInt(j) <= 6 && weekdays.add(days.getInt(j)), "Invalid weekdays");
                        }
                    }
                }
            } else if (key.equals(LOGS)) {
                JSONObject logs = new JSONObject(raw);
                Iterator<String> dates = logs.keys();
                java.util.HashSet<String> ids = new java.util.HashSet<>();
                while (dates.hasNext()) {
                    String dayKey = dates.next();
                    JSONObject day = logs.getJSONObject(dayKey);
                    require(date(dayKey) && dayKey.equals(day.getString("date")), "Invalid log date");
                    JSONArray tasks = day.getJSONArray("tasks");
                    for (int i = 0; i < tasks.length(); i++) {
                        JSONObject task = tasks.getJSONObject(i);
                        require(text(task.opt("id")) && ids.add(task.getString("id")) && text(task.opt("name")), "Invalid task");
                        require(dayKey.equals(task.getString("date")) && task.optInt("durationMinutes") > 0, "Invalid task date or duration");
                        require(task.optString("status").matches("inbox|scheduled|completed|deleted") && (task.optString("priority").matches("P[123]") || task.optString("priority").equals("none") && (task.optString("origin").equals("manual") || !task.has("habitId"))), "Invalid task status or priority");
                        if (task.has("actualFocusMinutes")) require(finite(task.get("actualFocusMinutes")) && task.getDouble("actualFocusMinutes") >= 0, "Invalid focus minutes");
                        if (task.has("startTime")) require(task.getString("startTime").matches("([01]\\d|2[0-3]):[0-5]\\d"), "Invalid scheduled time");
                    }
                }
            } else if (key.equals("mylifeos_focus_sessions")) {
                validateFocusHistory(new JSONArray(raw));
            } else if (key.equals("mylifeos_recovery_points")) {
                JSONArray points = new JSONArray(raw);
                require(points.length() <= 7, "Too many recovery points");
                for (int i = 0; i < points.length(); i++) {
                    JSONObject point = points.getJSONObject(i);
                    require(text(point.opt("id")) && text(point.opt("createdAt")) && text(point.opt("backupJson")), "Invalid recovery point");
                    JSONObject backup = new JSONObject(point.getString("backupJson"));
                    backup.getJSONArray("habits"); backup.getJSONObject("dailyLogs");
                }
            } else if (key.equals("mylifeos_focus_settings")) {
                JSONObject value = new JSONObject(raw);
                require(value.opt("soundEnabled") instanceof Boolean && value.opt("notificationsEnabled") instanceof Boolean,
                    "Invalid focus settings");
                require(value.optInt("breakDurationMinutes") == 3 || value.optInt("breakDurationMinutes") == 5
                    || value.optInt("breakDurationMinutes") == 10 || value.optInt("breakDurationMinutes") == 15, "Invalid break duration");
                if (value.has("vibrationEnabled")) require(value.get("vibrationEnabled") instanceof Boolean, "Invalid vibration preference");
                if (value.has("focusDisplayMode")) {
                    Object mode = value.get("focusDisplayMode");
                    require(mode instanceof String && ("modal".equals(mode) || "panel".equals(mode)), "Invalid focus display mode");
                }
            } else if (key.equals("mylifeos_planner_settings")) {
                require(new JSONObject(raw).optString("timelineMode").matches("daytime|fullDay"), "Invalid planner settings");
            } else if (key.equals("mylifeos_profile_settings")) {
                int minutes = new JSONObject(raw).getInt("weeklyTargetMinutes");
                require(minutes >= 60 && minutes <= 4800, "Invalid weekly target");
            } else if (key.equals("mylifeos_desktop_settings")) {
                require(new JSONObject(raw).opt("minimizeToTray") instanceof Boolean, "Invalid desktop settings");
            } else { throw new JSONException("Unknown storage key " + key); }
        }
        JSONObject sessions = snapshot.getJSONObject("sessions");
        Iterator<String> sessionIds = sessions.keys();
        while (sessionIds.hasNext()) {
            String id = sessionIds.next(); JSONObject session = sessions.getJSONObject(id);
            validateSession(session);
            require(id.equals(session.getString("timerId")), "Mismatched session id");
        }
        JSONObject completions = snapshot.getJSONObject("completions");
        Iterator<String> completedIds = completions.keys();
        while (completedIds.hasNext()) {
            JSONObject completion = completions.getJSONObject(completedIds.next());
            require(date(completion.optString("taskDate")) && text(completion.opt("taskId"))
                && finite(completion.opt("minutes")) && completion.getDouble("minutes") >= 1
                && completion.getDouble("minutes") == completion.getInt("minutes")
                && finite(completion.opt("completedAt")), "Invalid completion ledger");
        }
    }

    private static boolean historyId(Object value) {
        return value instanceof String && ((String) value).length() > 0 && ((String) value).length() <= 240
            && !java.util.regex.Pattern.compile("[\\x00-\\x1f]").matcher((String) value).find();
    }

    private static boolean historyTimestamp(Object value) {
        return finite(value) && ((Number) value).doubleValue() >= 0 && ((Number) value).doubleValue() <= 8640000000000000D;
    }

    /** Same v8 history contract as src/main/focus-session.ts; preserve imported records. */
    static void validateFocusHistory(JSONArray records) throws JSONException {
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        for (int i = 0; i < records.length(); i++) {
            JSONObject record = records.getJSONObject(i);
            require(historyId(record.opt("id")) && seen.add(record.getString("id")) && historyId(record.opt("timerId")), "Invalid focus history id");
            require(record.has("taskId") && (record.isNull("taskId") || historyId(record.opt("taskId")))
                && date(record.optString("taskDate")), "Invalid focus history task");
            require(record.has("taskName") && (record.isNull("taskName") || record.opt("taskName") instanceof String
                && record.getString("taskName").length() <= 2000), "Invalid focus history task name");
            require(!record.has("taskHabitId") || record.isNull("taskHabitId") || historyId(record.opt("taskHabitId")), "Invalid focus history habit");
            require(!record.has("goalId") || historyId(record.opt("goalId")), "Invalid focus history goal");
            require(!record.has("notificationsEnabled") || record.opt("notificationsEnabled") instanceof Boolean, "Invalid focus history notification preference");
            require(!record.has("priority") || record.optString("priority").matches("P[123]|none"), "Invalid focus history priority");
            require(finite(record.opt("plannedSeconds")) && record.getDouble("plannedSeconds") > 0
                && record.getDouble("plannedSeconds") <= 86400 && finite(record.opt("actualFocusSeconds"))
                && record.getDouble("actualFocusSeconds") >= 0 && record.getDouble("actualFocusSeconds") <= record.getDouble("plannedSeconds"), "Invalid focus history duration");
            require(historyTimestamp(record.opt("startedAt")) && historyTimestamp(record.opt("endedAt"))
                && record.getDouble("endedAt") >= record.getDouble("startedAt"), "Invalid focus history timestamps");
            require(record.optString("result").matches("completed|stopped")
                && record.optString("measurement").matches("measured|estimated"), "Invalid focus history result");
        }
    }

    static void validateSession(JSONObject session) throws JSONException {
        require(text(session.opt("timerId")) && finite(session.opt("duration")) && session.getDouble("duration") > 0,
            "Invalid session id or duration");
        require(finite(session.opt("endTime")) && finite(session.opt("remaining")) && session.getDouble("remaining") >= 0
            && session.getDouble("remaining") <= session.getDouble("duration") * 1000, "Invalid session deadline or remaining time");
        require(session.opt("isFocusMode") instanceof Boolean && session.opt("isActive") instanceof Boolean,
            "Invalid session mode");
        require(session.optString("state").matches("running|paused|completed"), "Invalid session state");
        require("running".equals(session.getString("state")) == session.getBoolean("isActive"), "Inconsistent session state");
        require(session.optInt("notificationId") > 0, "Invalid notification id");
        require(text(session.opt("taskId")) && text(session.opt("taskName")) && date(session.optString("taskDate")),
            "Invalid session task");
        if (session.has("lastObservedAt") && !session.isNull("lastObservedAt"))
            require(historyTimestamp(session.opt("lastObservedAt")), "Invalid session observation timestamp");
        if (session.has("measurement") && !session.isNull("measurement"))
            require(session.optString("measurement").matches("measured|estimated"), "Invalid session measurement");
    }

    private static String safeOptString(JSONObject object, String key, String fallback) {
        if (object == null || !object.has(key) || object.isNull(key)) return fallback;
        Object value = object.opt(key);
        return value instanceof String ? (String) value : fallback;
    }

    static final long FORWARD_JUMP_TOLERANCE_MS = 60_000L;

    static boolean isClockSkewed(JSONObject session, long now) {
        if (historyTimestamp(session.opt("lastObservedAt")) && now < session.optLong("lastObservedAt")) return true;
        if (historyTimestamp(session.opt("startedAt")) && now < session.optLong("startedAt")) return true;
        if (!session.optBoolean("isActive", false)) return false;
        double durationMs = session.optDouble("duration", 0) * 1000;
        long rawRemaining = Math.max(0, session.optLong("endTime", now) - now);
        double prevRemaining = session.optDouble("remaining", durationMs);
        return rawRemaining > durationMs || rawRemaining > prevRemaining;
    }

    static JSONObject findTask(JSONObject snapshot, String date, String id) throws JSONException {
        JSONObject logs = new JSONObject(snapshot.getJSONObject("entries").optString(LOGS, "{}"));
        JSONObject day = logs.optJSONObject(date);
        if (day == null) return null;
        JSONArray tasks = day.getJSONArray("tasks");
        for (int i = 0; i < tasks.length(); i++) if (id.equals(tasks.getJSONObject(i).optString("id"))) return tasks.getJSONObject(i);
        return null;
    }

    /** Completion and the task write live in the same persisted snapshot. */
    static boolean complete(JSONObject snapshot, String timerId, long now, boolean early) throws JSONException {
        JSONObject session = snapshot.getJSONObject("sessions").optJSONObject(timerId);
        if (session == null || "completed".equals(session.optString("state"))) return false;
        boolean isActive = session.getBoolean("isActive");
        long endTime = session.getLong("endTime");
        if (!early && (!isActive || endTime > now)) return false;
        boolean isNaturalDeadline = isActive && now >= endTime;
        long effectiveNow = isNaturalDeadline ? endTime : now;
        boolean forwardJumped = isNaturalDeadline && (now - endTime > FORWARD_JUMP_TOLERANCE_MS);
        double seconds = computeActualFocusSeconds(session, effectiveNow, forwardJumped);
        int minutes = Math.max(1, (int) Math.round(seconds / 60.0));
        if (session.getBoolean("isFocusMode")) {
            recordFocus(snapshot, session, effectiveNow, "completed", forwardJumped);
            JSONObject completion = new JSONObject().put("taskDate", session.getString("taskDate"))
                .put("taskId", session.getString("taskId")).put("minutes", minutes)
                .put("completedAt", effectiveNow);
            applyCompletion(snapshot, completion);
            snapshot.getJSONObject("completions").put(timerId, completion);
        }
        session.put("state", "completed").put("isActive", false).put("remaining", 0).put("actualFocusMinutes", minutes);
        return true;
    }

    static double computeActualFocusSeconds(JSONObject session, long effectiveNow, boolean unreliable) throws JSONException {
        double durationMs = session.getDouble("duration") * 1000;
        boolean skewed = unreliable || isClockSkewed(session, effectiveNow) || "estimated".equals(safeOptString(session, "measurement", ""));
        double rawRemaining = session.getBoolean("isActive") ? Math.max(0, session.getLong("endTime") - effectiveNow) : session.getDouble("remaining");
        double remaining = Math.min(durationMs, rawRemaining);
        if (skewed && session.getBoolean("isActive")) {
            remaining = Math.min(remaining, Math.max(0, session.optDouble("remaining", durationMs)));
        }
        return Math.min(durationMs, Math.max(0, durationMs - remaining)) / 1000;
    }

    /** Persist the same measured/estimated session contract used by Windows reports. */
    static void recordFocus(JSONObject snapshot, JSONObject session, long now, String result) throws JSONException {
        recordFocus(snapshot, session, now, result, false);
    }

    static void recordFocus(JSONObject snapshot, JSONObject session, long now, String result, boolean unreliable) throws JSONException {
        if (!session.getBoolean("isFocusMode") || "completed".equals(session.optString("state"))) return;
        JSONObject entries = snapshot.getJSONObject("entries");
        JSONArray history = new JSONArray(entries.optString("mylifeos_focus_sessions", "[]"));
        String id = session.optString("sessionId", "android-" + java.util.UUID.nameUUIDFromBytes(
            (session.getString("timerId") + ":" + session.getString("taskDate")).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        double durationMs = session.getDouble("duration") * 1000;
        boolean forwardJumpedStop = "stopped".equals(result) && session.getBoolean("isActive")
            && (now - session.getLong("endTime") > FORWARD_JUMP_TOLERANCE_MS);
        boolean skewed = unreliable || forwardJumpedStop || isClockSkewed(session, now) || "estimated".equals(safeOptString(session, "measurement", ""));
        double seconds = computeActualFocusSeconds(session, now, unreliable || forwardJumpedStop);
        boolean measured = historyTimestamp(session.opt("startedAt")) && !skewed;
        long startedAt = historyTimestamp(session.opt("startedAt")) ? session.getLong("startedAt") : Math.max(0, session.getLong("endTime") - Math.round(durationMs));
        JSONObject task = findTask(snapshot, session.getString("taskDate"), session.getString("taskId"));
        JSONObject record = new JSONObject().put("id", id).put("timerId", session.getString("timerId"))
            .put("taskId", session.getString("taskId")).put("taskName", session.getString("taskName"))
            .put("taskDate", session.getString("taskDate")).put("plannedSeconds", session.getDouble("duration"))
            .put("actualFocusSeconds", seconds).put("startedAt", startedAt).put("endedAt", Math.max(startedAt, now))
            .put("result", result).put("measurement", measured ? "measured" : "estimated");
        String habitId = safeOptString(session, "taskHabitId", task == null ? "" : safeOptString(task, "habitId", ""));
        if (historyId(habitId)) record.put("taskHabitId", habitId);
        String goalId = safeOptString(session, "goalId", task == null ? "" : safeOptString(task, "goalId", ""));
        if (historyId(goalId)) record.put("goalId", goalId);
        String priority = safeOptString(session, "taskPriority", task == null ? "none" : safeOptString(task, "priority", "none"));
        if (task != null && ("manual".equals(task.optString("origin")) || !task.has("habitId") || task.isNull("habitId"))) priority = "none";
        if (priority.matches("P[123]|none")) record.put("priority", priority);
        if (session.opt("notificationsEnabled") instanceof Boolean) record.put("notificationsEnabled", session.getBoolean("notificationsEnabled"));
        for (int i = 0; i < history.length(); i++) {
            JSONObject saved = history.getJSONObject(i);
            if (!id.equals(saved.getString("id"))) continue;
            requireSameFocus(saved, record);
            return;
        }
        history.put(record);
        validateFocusHistory(history);
        entries.put("mylifeos_focus_sessions", history.toString());
    }

    static boolean isAuthoritativeNaturalCompletion(JSONObject saved, JSONObject expected, JSONObject session) throws JSONException {
        if (session == null || !"completed".equals(session.optString("state"))) return false;
        if (!"completed".equals(saved.optString("result"))) return false;
        if (saved.getDouble("actualFocusSeconds") != saved.getDouble("plannedSeconds")) return false;
        if (saved.getLong("endedAt") != session.getLong("endTime")) return false;
        if (expected.has("id") && !expected.isNull("id") && !saved.getString("id").equals(expected.getString("id"))) return false;
        for (String key : new String[] { "timerId", "taskId", "taskDate", "taskName" }) {
            if (!saved.optString(key, "").equals(expected.optString(key, ""))) return false;
        }
        if (saved.getDouble("plannedSeconds") != expected.optDouble("plannedSeconds", -1)) return false;
        if (saved.getLong("startedAt") != expected.optLong("startedAt", -1)) return false;
        double expectedActual = expected.optDouble("actualFocusSeconds", -1);
        if (expectedActual < 0 || expectedActual > saved.getDouble("plannedSeconds")) return false;
        long expectedEnded = expected.optLong("endedAt", -1);
        String expectedResult = expected.optString("result", "");
        if ("completed".equals(expectedResult)) return expectedEnded >= session.getLong("endTime") - 2000L;
        if ("stopped".equals(expectedResult)) return expectedEnded >= session.getLong("endTime");
        return false;
    }

    static void requireSameFocusOrNaturalCompletion(JSONObject saved, JSONObject expected, JSONObject session) throws JSONException {
        if (isAuthoritativeNaturalCompletion(saved, expected, session)) return;
        if (expected.has("id") && !expected.isNull("id")) {
            requireSameFocus(saved, expected);
            return;
        }
        // Legacy sessions without sessionId compare all fields except the generated id.
        JSONObject expectedWithId = new JSONObject(expected.toString()).put("id", saved.getString("id"));
        requireSameFocus(saved, expectedWithId);
    }

    // JSON numbers can round-trip as different Java Number subclasses.
    static void requireSameFocus(JSONObject saved, JSONObject expected) throws JSONException {
        String conflict = "Conflicting focus session";
        require(saved.length() == expected.length(), conflict);
        Iterator<String> keys = expected.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            require(saved.has(key), conflict);
            Object a = saved.get(key), b = expected.get(key);
            require(a instanceof Number && b instanceof Number
                ? ((Number) a).doubleValue() == ((Number) b).doubleValue() : a.equals(b), conflict);
        }
    }

    static void applyCompletion(JSONObject snapshot, JSONObject completion) throws JSONException {
        JSONObject entries = snapshot.getJSONObject("entries");
        JSONObject logs = new JSONObject(entries.optString(LOGS, "{}"));
        JSONObject day = logs.optJSONObject(completion.getString("taskDate"));
        require(day != null, "Completed session task date is missing");
        JSONArray tasks = day.getJSONArray("tasks"); boolean found = false;
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject task = tasks.getJSONObject(i);
            if (completion.getString("taskId").equals(task.optString("id"))) {
                require(!"deleted".equals(task.optString("status")), "Completed session task was deleted");
                if (task.optString("origin").equals("manual") || !task.has("habitId")) task.put("priority", "none");
                task.put("status", "completed").put("actualFocusMinutes", completion.getInt("minutes")); found = true; break;
            }
        }
        require(found, "Completed session task is missing");
        entries.put(LOGS, logs.toString());
    }

    static void protectSessions(JSONObject previous, JSONObject next) throws JSONException {
        JSONObject sessions = previous.getJSONObject("sessions"); Iterator<String> ids = sessions.keys();
        while (ids.hasNext()) {
            JSONObject session = sessions.getJSONObject(ids.next());
            if ("completed".equals(session.optString("state"))) continue;
            JSONObject task = findTask(next, session.getString("taskDate"), session.getString("taskId"));
            require(task != null && !"deleted".equals(task.optString("status")), "Cannot remove an unfinished session task");
        }
        JSONObject completed = previous.getJSONObject("completions"); ids = completed.keys();
        while (ids.hasNext()) {
            JSONObject completion = completed.getJSONObject(ids.next());
            JSONObject task = findTask(next, completion.getString("taskDate"), completion.getString("taskId"));
            if (task != null && !"deleted".equals(task.optString("status"))) applyCompletion(next, completion);
        }
    }
}
