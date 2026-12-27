package com.mylifeos.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** All foreground and receiver accesses use this lock, including read/modify/write. */
final class NativeSnapshotStore {
    static final Object LOCK = new Object();
    private static final long OBSERVATION_PERSIST_INTERVAL_MS = 10_000L;
    private static final java.util.Map<String, Long> HIGH_WATER = new java.util.HashMap<>();
    private final Context context;
    private boolean usingPrevious;
    private final File primary;
    private final File previous;
    private final File recoveryControl;
    interface WriteCheck { void beforeWrite(File file) throws IOException; }
    private final WriteCheck writeCheck;

    NativeSnapshotStore(Context context) { this(context, new File(context.getNoBackupFilesDir(), "mylifeos")); }
    NativeSnapshotStore(Context context, File directory) {
        this(context, directory, file -> {});
    }
    NativeSnapshotStore(Context context, File directory, WriteCheck writeCheck) {
        this.context = context.getApplicationContext();
        this.writeCheck = writeCheck;
        primary = new File(directory, "app-data.json"); previous = new File(directory, "app-data.previous.json");
        recoveryControl = new File(directory, "app-data.recovery-control.json");
    }

    private JSONObject read(File file) throws IOException, JSONException {
        AtomicFile atomic = new AtomicFile(file);
        byte[] bytes;
        try (java.io.FileInputStream input = atomic.openRead()) {
            java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            bytes = output.toByteArray();
        }
        JSONObject snapshot = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
        SnapshotRules.validate(snapshot); return snapshot;
    }

    private JSONObject readDurable() throws IOException, JSONException {
        usingPrevious = false;
        try { return read(primary); }
        catch (IOException | JSONException error) {
            try { usingPrevious = true; return read(previous); }
            catch (IOException | JSONException backupError) { throw new IOException("Native data unreadable; originals preserved", error); }
        }
    }

    private void writeAtomic(File file, JSONObject data) throws IOException {
        writeCheck.beforeWrite(file);
        File directory = file.getParentFile();
        if (directory != null && !directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create storage directory");
        AtomicFile atomic = new AtomicFile(file); FileOutputStream output = null;
        try {
            output = atomic.startWrite();
            output.write(data.toString().getBytes(StandardCharsets.UTF_8)); output.getFD().sync();
            atomic.finishWrite(output); output = null;
            // AtomicFile logs some rename errors. Read back before acknowledging.
            JSONObject verified = read(file);
            if (!verified.toString().equals(data.toString())) throw new IOException("Snapshot replacement was not durable");
        } catch (JSONException error) { throw new IOException("Cannot verify native snapshot", error); }
        finally { if (output != null) atomic.failWrite(output); }
    }

    private void persist(JSONObject old, JSONObject next) throws IOException, JSONException {
        SnapshotRules.validate(next);
        if (old != null && usingPrevious) archive();
        else if (old != null) writeAtomic(previous, old);
        writeAtomic(primary, next);
    }

    JSONObject load(JSONObject legacy, JSONArray dirty) throws IOException, JSONException {
        synchronized (LOCK) {
            if (primary.exists() || previous.exists() || new File(primary + ".bak").exists() || new File(primary + ".new").exists()) return view(readDurable());
            JSONObject next = SnapshotRules.empty(); JSONObject entries = next.getJSONObject("entries");
            SharedPreferences preferences = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
            java.util.HashSet<String> dirtyKeys = new java.util.HashSet<>();
            if (dirty != null) for (int i = 0; i < dirty.length(); i++) dirtyKeys.add(dirty.getString(i));
            for (String key : SnapshotRules.KEYS) {
                String nativeValue = preferences.getString(key, null);
                String localValue = legacy == null ? null : legacy.optString(key, null);
                String selected = dirtyKeys.contains(key) && localValue != null ? localValue : nativeValue != null ? nativeValue : localValue;
                if (selected != null) entries.put(key, selected);
            }
            String rawTimers = preferences.getString("mylifeos_native_pomodoro_timers", "[]");
            JSONArray timers = new JSONArray(rawTimers);
            for (int i = 0; i < timers.length(); i++) {
                JSONObject timer = timers.getJSONObject(i);
                timer.put("state", timer.getBoolean("isActive") ? "running" : "paused");
                SnapshotRules.validateSession(timer);
                next.getJSONObject("sessions").put(timer.getString("timerId"), timer);
                if (!timer.getBoolean("isFocusMode")) {
                    JSONObject task = SnapshotRules.findTask(next, timer.getString("taskDate"), timer.getString("taskId"));
                    SnapshotRules.require(task != null, "Legacy break task is missing");
                    JSONObject completion = new JSONObject().put("taskDate", timer.getString("taskDate"))
                        .put("taskId", timer.getString("taskId")).put("minutes", task.optInt("actualFocusMinutes", timer.getInt("taskDurationMinutes")))
                        .put("completedAt", System.currentTimeMillis());
                    SnapshotRules.applyCompletion(next, completion);
                    next.getJSONObject("completions").put(timer.getString("timerId").replaceFirst("_break$", ""), completion);
                }
            }
            // Legacy sources deliberately remain untouched after read-back verification.
            persist(null, next); return view(next);
        }
    }

    JSONObject get() throws IOException, JSONException { synchronized (LOCK) { return view(readDurable()); } }

    private static boolean sameBytes(File source, File target) throws IOException {
        try (java.io.BufferedInputStream a = new java.io.BufferedInputStream(new java.io.FileInputStream(source));
             java.io.BufferedInputStream b = new java.io.BufferedInputStream(new java.io.FileInputStream(target))) {
            int value;
            while ((value = a.read()) != -1) if (value != b.read()) return false;
            return b.read() == -1;
        }
    }

    private void archive() throws IOException {
        String suffix = ".corrupt-" + System.currentTimeMillis();
        for (File file : new File[] { primary, previous, new File(primary + ".bak"), new File(primary + ".new") }) {
            if (!file.exists()) continue;
            File target = new File(file + suffix);
            try (java.io.FileInputStream input = new java.io.FileInputStream(file); FileOutputStream output = new FileOutputStream(target)) {
                byte[] buffer = new byte[8192]; int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.getFD().sync();
            }
            if (!sameBytes(file, target)) throw new IOException("Cannot archive damaged original");
        }
    }

    JSONObject write(JSONObject entries, long expectedRevision, boolean replace, boolean recover) throws IOException, JSONException {
        synchronized (LOCK) {
            JSONObject old = null;
            if (recover) {
                JSONObject readable = null;
                try { readable = readDurable(); }
                catch (IOException | JSONException unreadable) {
                    JSONObject control;
                    try { control = read(recoveryControl); }
                    catch (IOException | JSONException missing) { throw new IOException("Stop unreadable sessions before recovery", missing); }
                    SnapshotRules.require(fingerprint().equals(control.optString("stoppedFingerprint")), "Stop unreadable sessions again before recovery");
                }
                if (readable != null) requireFinished(readable);
                archive();
            }
            else { old = readDurable(); SnapshotRules.require(old.getLong("revision") == expectedRevision, "Native data changed; reload before retrying"); }
            JSONObject next = old == null ? SnapshotRules.empty() : new JSONObject(old.toString());
            if (replace) {
                requireFinished(next);
                next.put("sessions", new JSONObject()).put("completions", new JSONObject());
            }
            Iterator<String> keys = entries.keys();
            while (keys.hasNext()) { String key = keys.next(); next.getJSONObject("entries").put(key, entries.getString(key)); }
            if (old != null && !replace) SnapshotRules.protectSessions(old, next);
            next.put("revision", old == null ? 1 : old.getLong("revision") + 1);
            persist(old, next); return view(next);
        }
    }

    private String fingerprint() throws IOException {
        try {
            java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
            for (File file : new File[] { primary, previous, new File(primary + ".bak"), new File(primary + ".new") }) {
                digest.update(file.getName().getBytes(StandardCharsets.UTF_8));
                if (!file.exists()) continue;
                try (java.io.FileInputStream input = new java.io.FileInputStream(file)) {
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
                }
            }
            StringBuilder value = new StringBuilder();
            for (byte item : digest.digest()) value.append(String.format(java.util.Locale.ROOT, "%02x", item & 0xff));
            return value.toString();
        } catch (java.security.NoSuchAlgorithmException error) { throw new IOException(error); }
    }

    /** Called only after old alarms were successfully cancelled by the plugin. */
    JSONObject stopForRecovery() throws IOException, JSONException {
        synchronized (LOCK) {
            JSONObject old;
            try { old = readDurable(); }
            catch (IOException | JSONException unreadable) {
                JSONObject control = SnapshotRules.empty().put("stoppedFingerprint", fingerprint());
                writeAtomic(recoveryControl, control);
                return new JSONObject().put("recoveryStopped", true);
            }
            JSONObject next = new JSONObject(old.toString()); next.put("sessions", new JSONObject());
            next.put("revision", old.getLong("revision") + 1); persist(old, next); return view(next);
        }
    }

    private static void requireFinished(JSONObject snapshot) throws JSONException {
        Iterator<String> ids = snapshot.getJSONObject("sessions").keys();
        while (ids.hasNext()) SnapshotRules.require("completed".equals(snapshot.getJSONObject("sessions").getJSONObject(ids.next()).getString("state")), "Stop unfinished sessions before importing or restoring");
    }

    JSONObject timer(String action, String id, JSONObject data, long now) throws IOException, JSONException {
        return timer(action, id, data, now, null);
    }

    private String observeKey(JSONObject session) {
        String id = session.optString("sessionId", session.optString("timerId", ""));
        try { return primary.getCanonicalPath() + "\0" + id; }
        catch (IOException ignored) { return primary.getAbsolutePath() + "\0" + id; }
    }

    private void syncHighWater(JSONObject session, long now) throws JSONException {
        String key = observeKey(session);
        long prev = Math.max(HIGH_WATER.getOrDefault(key, 0L), session.optLong("lastObservedAt", 0L));
        if (prev > 0 && now < prev) {
            session.put("measurement", "estimated");
        }
        HIGH_WATER.put(key, Math.max(prev, now));
        if (session.optLong("lastObservedAt", 0L) < prev && prev > 0) {
            session.put("lastObservedAt", prev);
        }
    }

    JSONObject timer(String action, String id, JSONObject data, long now, JSONObject expected) throws IOException, JSONException {
        synchronized (LOCK) {
            JSONObject old = readDurable(); JSONObject next = new JSONObject(old.toString());
            JSONObject sessions = next.getJSONObject("sessions"); JSONObject timer = sessions.optJSONObject(id);
            if (expected != null) {
                boolean hasExpectedId = expected.has("id") && !expected.isNull("id");
                boolean hasTimerId = timer != null && timer.has("sessionId") && !timer.isNull("sessionId");
                if (hasExpectedId) {
                    SnapshotRules.require(timer != null && expected.getString("id").equals(timer.optString("sessionId")),
                        "Focus session changed before applying operation");
                } else {
                    SnapshotRules.require(timer != null && !hasTimerId,
                        "Focus session changed before applying operation");
                }
            }
            if (action.equals("start")) {
                SnapshotRules.require(data != null && id.equals(data.getString("timerId")), "Missing session payload");
                if (timer != null) {
                    SnapshotRules.require(timer.getString("taskId").equals(data.getString("taskId"))
                        && timer.getString("taskDate").equals(data.getString("taskDate"))
                        && timer.getDouble("duration") == data.getDouble("duration")
                        && timer.getBoolean("isFocusMode") == data.getBoolean("isFocusMode"), "Session ID reused for another task");
                    return view(old);
                }
                Iterator<String> ids = sessions.keys();
                while (ids.hasNext()) {
                    JSONObject other = sessions.getJSONObject(ids.next());
                    SnapshotRules.require("completed".equals(other.optString("state")), "Another session is unfinished");
                }
                timer = new JSONObject(data.toString()); long remaining = Math.round(timer.getDouble("duration") * 1000);
                timer.put("remaining", remaining).put("endTime", now + remaining).put("isActive", true).put("state", "running")
                    .put("notificationId", Math.max(1, id.hashCode() & 0x7fffffff));
                SnapshotRules.validateSession(timer);
                JSONObject task = SnapshotRules.findTask(next, timer.getString("taskDate"), timer.getString("taskId"));
                SnapshotRules.require(task != null && (!timer.getBoolean("isFocusMode") || !"completed".equals(task.optString("status")))
                    && !"deleted".equals(task.optString("status")), "Task unavailable for this session");
                timer.put("startedAt", now).put("lastObservedAt", now).put("measurement", "measured")
                    .put("sessionId", java.util.UUID.randomUUID().toString());
                HIGH_WATER.put(observeKey(timer), now);
                if (task.has("goalId")) timer.put("goalId", task.get("goalId"));
                sessions.put(id, timer);
            } else if (timer != null) {
                boolean removeHighWater = false;
                String highWaterKey = observeKey(timer);
                boolean alreadyCompleted = "completed".equals(timer.optString("state"));
                if (!alreadyCompleted && (action.equals("stop") || action.equals("pause") || action.equals("toggle") || action.equals("resume")
                    || (action.equals("complete") && now < timer.getLong("endTime")))) {
                    syncHighWater(timer, now);
                } else if (!alreadyCompleted && action.equals("complete")) {
                    // Natural deadline completion: flag rollback only if previously observed strictly past now.
                    long prev = Math.max(HIGH_WATER.getOrDefault(highWaterKey, 0L), timer.optLong("lastObservedAt", 0L));
                    if (prev > now && prev <= timer.getLong("endTime")) {
                        timer.put("measurement", "estimated");
                    }
                }
                if (action.equals("stop")) {
                    SnapshotRules.recordFocus(next, timer, now, "stopped");
                    removeHighWater = true;
                    sessions.remove(id);
                }
                else if (action.equals("complete")) {
                    SnapshotRules.complete(next, id, now, true);
                    removeHighWater = true;
                }
                else if ((action.equals("toggle") || action.equals("pause") || action.equals("resume")) && !alreadyCompleted) {
                    if ((action.equals("pause") && !timer.getBoolean("isActive")) || (action.equals("resume") && timer.getBoolean("isActive"))) return view(old);
                    if (timer.getBoolean("isActive") && timer.getLong("endTime") <= now) {
                        SnapshotRules.complete(next, id, now, false);
                        removeHighWater = true;
                    } else if (timer.getBoolean("isActive")) {
                        double durationMs = timer.getDouble("duration") * 1000;
                        boolean skewed = SnapshotRules.isClockSkewed(timer, now) || "estimated".equals(timer.optString("measurement"));
                        long rawRemaining = Math.max(0, timer.getLong("endTime") - now);
                        long clamped = (long) Math.min(durationMs, rawRemaining);
                        if (skewed) {
                            clamped = (long) Math.min(clamped, Math.max(0, timer.optDouble("remaining", durationMs)));
                            timer.put("measurement", "estimated");
                        }
                        timer.put("remaining", clamped).put("isActive", false).put("state", "paused")
                            .put("lastObservedAt", Math.max(timer.optLong("lastObservedAt", 0), now));
                    } else {
                        if (timer.has("lastObservedAt") && !timer.isNull("lastObservedAt") && now < timer.optLong("lastObservedAt")) {
                            timer.put("measurement", "estimated");
                        }
                        timer.put("endTime", now + timer.getLong("remaining")).put("isActive", true).put("state", "running")
                            .put("lastObservedAt", Math.max(timer.optLong("lastObservedAt", 0), now));
                    }
                }
                if (expected != null) {
                    JSONArray history = new JSONArray(next.getJSONObject("entries").optString("mylifeos_focus_sessions", "[]"));
                    JSONObject saved = null;
                    boolean hasExpectedId = expected.has("id") && !expected.isNull("id");
                    for (int i = 0; i < history.length(); i++) {
                        JSONObject item = history.getJSONObject(i);
                        if (hasExpectedId ? expected.getString("id").equals(item.getString("id"))
                            : id.equals(item.optString("timerId"))) { saved = item; break; }
                    }
                    SnapshotRules.require(saved != null, "Missing focus session");
                    SnapshotRules.requireSameFocusOrNaturalCompletion(saved, expected, timer);
                }
                next.put("revision", old.getLong("revision") + 1); persist(old, next);
                if (removeHighWater) HIGH_WATER.remove(highWaterKey);
                return view(next);
            }
            if (expected != null) {
                SnapshotRules.require(false, "Missing focus session");
            }
            next.put("revision", old.getLong("revision") + 1); persist(old, next); return view(next);
        }
    }

    JSONObject reconcile(long now) throws IOException, JSONException {
        synchronized (LOCK) {
            JSONObject old = readDurable(); JSONObject next = new JSONObject(old.toString()); boolean changed = false;
            Iterator<String> ids = next.getJSONObject("sessions").keys();
            while (ids.hasNext()) {
                String sessionId = ids.next();
                JSONObject session = next.getJSONObject("sessions").getJSONObject(sessionId);
                if ("running".equals(session.optString("state"))) {
                    String key = observeKey(session);
                    long endTime = session.getLong("endTime");
                    long prev = Math.max(HIGH_WATER.getOrDefault(key, 0L), session.optLong("lastObservedAt", 0L));
                    if (now >= endTime) {
                        // Do not bump lastObservedAt past endTime before natural deadline completion.
                        if (prev > now && prev <= endTime && !"estimated".equals(session.optString("measurement"))) {
                            session.put("measurement", "estimated");
                            changed = true;
                        }
                        if (SnapshotRules.complete(next, sessionId, now, false)) {
                            HIGH_WATER.remove(key);
                            changed = true;
                        }
                        continue;
                    }
                    boolean rolledBack = (prev > 0 && now < prev) || SnapshotRules.isClockSkewed(session, now);
                    if (rolledBack && !"estimated".equals(session.optString("measurement"))) {
                        double durationMs = session.getDouble("duration") * 1000;
                        long rawRemaining = Math.max(0, endTime - now);
                        long clamped = (long) Math.min(durationMs, Math.min(rawRemaining, Math.max(0, session.optDouble("remaining", durationMs))));
                        session.put("remaining", clamped).put("endTime", now + clamped).put("measurement", "estimated")
                            .put("lastObservedAt", Math.max(prev, now));
                        changed = true;
                    } else if (!rolledBack && now > prev) {
                        HIGH_WATER.put(key, now);
                        if (now - session.optLong("lastObservedAt", 0L) >= OBSERVATION_PERSIST_INTERVAL_MS) {
                            session.put("lastObservedAt", now);
                            changed = true;
                        }
                    }
                    HIGH_WATER.put(key, Math.max(prev, now));
                }
            }
            if (changed) { next.put("revision", old.getLong("revision") + 1); persist(old, next); }
            return view(next);
        }
    }

    boolean completeAlarm(String id, long now) throws IOException, JSONException {
        synchronized (LOCK) {
            JSONObject old = readDurable(); JSONObject next = new JSONObject(old.toString());
            JSONObject timer = next.getJSONObject("sessions").optJSONObject(id);
            if (timer == null || (!timer.getBoolean("isActive") && !"completed".equals(timer.optString("state")))) return false;
            if (SnapshotRules.complete(next, id, now, false)) {
                next.put("revision", old.getLong("revision") + 1); persist(old, next);
            }
            return "completed".equals(timer.optString("state"));
        }
    }

    private JSONObject view(JSONObject data) throws JSONException {
        JSONArray sessions = new JSONArray(); Iterator<String> ids = data.getJSONObject("sessions").keys();
        while (ids.hasNext()) {
            JSONObject session = new JSONObject(data.getJSONObject("sessions").getJSONObject(ids.next()).toString());
            if ("running".equals(session.optString("state"))) {
                long hw = HIGH_WATER.getOrDefault(observeKey(session), 0L);
                if (hw > session.optLong("lastObservedAt", 0L)) {
                    session.put("lastObservedAt", hw);
                }
            }
            sessions.put(session);
        }
        return new JSONObject().put("revision", data.getLong("revision")).put("entries", data.getJSONObject("entries")).put("sessions", sessions);
    }
}
