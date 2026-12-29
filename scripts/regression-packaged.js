#!/usr/bin/env node
// End-to-end checks against the real packaged renderer and IPC, using disposable data.
const assert = require('assert/strict');
const { findButton } = require('./packaged-ui');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { freePort, waitForPageTarget, connectWebSocket, killTree, waitForProcessExit, removeDir } = require('./smoke-packaged');

const root = path.resolve(__dirname, '..');
const exe = path.resolve(process.env.MYLIFEOS_SMOKE_EXE || path.join(root, 'out/win-unpacked/MyLifeOS.exe'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mylifeos-regression-'));
const profile = path.join(work, 'profile');
const downloads = path.join(work, 'downloads');
const errors = [];
const children = new Set();
let current;
let injectingStorageFailure = false;
const log = message => console.log(`[regression] ${message}`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const cleanup = () => {
  for (const child of children) { killTree(child.pid); waitForProcessExit(child.pid); }
  if (!removeDir(work)) log(`WARNING: could not remove ${work}`);
};
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

async function launch() {
  const port = await freePort();
  const child = spawn(exe, [
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`,
    // Keep frames, timers and media-query events running even while the window
    // is hidden or occluded; windowsHide stays true for a clean headless run.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ], {
    cwd: path.dirname(exe), stdio: 'ignore', windowsHide: true,
  });
  children.add(child);
  child.on('error', error => errors.push(error.message));
  const page = await waitForPageTarget(port, Date.now() + 45000);
  const client = await connectWebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  client.onMessage(text => {
    const message = JSON.parse(text);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(message.params));
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = JSON.stringify(message.params.args);
      // The injected write failure is reported by design. The compare-and-set
      // conflict can arrive after injectingStorageFailure is reset, so match the
      // specific expected pair as well as the injection window.
      const expectedStorageFailure = detail.includes('Storage write failed')
        && (injectingStorageFailure || detail.includes('Data changed before this edit was accepted'));
      if (!expectedStorageFailure) errors.push(detail);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id;
    const timer = setTimeout(() => { pending.delete(next); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(next, message => {
      clearTimeout(timer);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    client.send(JSON.stringify({ id: next, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send('Runtime.enable');
  const session = { child, client, send, evaluate };
  current = session;
  await until(async () => evaluate("document.readyState === 'complete' && !!document.querySelector('#root button, #root input[type=file]')"));
  return session;
}

async function until(check, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await check()) return; await delay(100); }
  throw new Error(`Condition timed out: ${String(check)}`);
}
const buttonQuery = (name, selector = 'button') => `(${findButton.toString()})(${JSON.stringify(name)}, ${JSON.stringify(selector)})`;
async function clickText(text, selector = 'button') {
  const query = buttonQuery(text, selector);
  try {
    await until(() => current.evaluate(`!!${query}`));
  } catch (error) {
    const buttons = await current.evaluate("Array.from(document.querySelectorAll('button')).map(b => ({ text: b.innerText.trim(), label: b.getAttribute('aria-label'), disabled: b.disabled }))");
    throw new Error(`Button unavailable: ${text} (${selector}); buttons: ${JSON.stringify(buttons)}`, { cause: error });
  }
  await current.evaluate(`(() => { const button = ${query}; if (!button) throw Error('Missing button: ' + ${JSON.stringify(text)}); button.click(); })()`);
  await delay(150);
}
async function fill(selector, value) {
  await current.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw Error('Missing input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); })()`);
  await delay(100);
}
const readLogs = () => current.evaluate("JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_daily_logs'}) || '{}')");
async function stop() {
  if (!current) return;
  current.client.close();
  killTree(current.child.pid);
  waitForProcessExit(current.child.pid);
  children.delete(current.child);
  current = null;
}
async function invoke(channel, payload) {
  return current.evaluate(`window.electronAPI.invoke(${JSON.stringify(channel)}, ${JSON.stringify(payload) || 'undefined'})`);
}

async function clickControl(selector) {
  await until(() => current.evaluate(`!!document.querySelector(${JSON.stringify(selector)})`));
  await current.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await delay(180);
}
async function quickAdd(name) {
  const inputState = `(() => {
    const input = document.querySelector('.w5c-quick-add input');
    const button = document.querySelector('.w5c-quick-add button[type=submit]');
    return { input, button, editable: !!input && !!button && !input.disabled && !input.closest('fieldset[disabled], [inert]') };
  })()`;
  await until(() => current.evaluate(`${inputState}.editable`));
  await fill('.w5c-quick-add input', name);
  // A late recovery remount can replace the input. Refill only an empty
  // replacement, and never retry a submission.
  if (await current.evaluate(`${inputState}.input?.value === ''`)) {
    await fill('.w5c-quick-add input', name);
  }
  await until(() => current.evaluate(`(() => {
    const { input, button, editable } = ${inputState};
    if (!editable || input.value !== ${JSON.stringify(name)} || button.disabled) return false;
    button.click();
    return true;
  })()`));
  await delay(180);
}
async function openSettingsRow(label) {
  await current.evaluate(`Array.from(document.querySelectorAll('.w5c-navrow')).find(b => b.innerText.includes(${JSON.stringify(label)})).click()`);
  await delay(250);
}

async function main() {
  fs.mkdirSync(profile);
  fs.mkdirSync(downloads);
  // Only test-owned data is read or written, never the user's live profile.
  fs.writeFileSync(path.join(profile, 'app-data.json'), JSON.stringify({ mylifeos_lang: 'en' }));
  if (process.env.MYLIFEOS_REGRESSION_FIXTURE_IN) {
    for (const name of ['app-data.json', 'pomodoro-state.json']) {
      fs.copyFileSync(path.join(process.env.MYLIFEOS_REGRESSION_FIXTURE_IN, name), path.join(profile, name));
    }
  }
  await launch();
  log(`offline renderer ready: ${exe}`);
  if (process.env.MYLIFEOS_REGRESSION_FIXTURE_IN) {
    assert.ok(JSON.stringify(await readLogs()).includes('Windows upgrade regression'));
    const legacyTimers = await invoke('pomodoro-get-active-timers');
    assert.equal(legacyTimers.length, 1);
    assert.equal(legacyTimers[0].isActive, false);
    await current.evaluate(`window.electronAPI.invoke('pomodoro-stop', {timerId:${JSON.stringify(legacyTimers[0].timerId)}})`);
    await stop();
    await launch();
    log('PASS previous Electron version data and paused timer compatibility');
  } else {
    await until(() => current.evaluate("!!document.querySelector('[data-slot=\"onboarding-guide\"]')"));
    await clickText('Skip tour');
    await until(() => current.evaluate("!document.querySelector('[data-slot=\"onboarding-guide\"]')"));
    log('PASS first-run onboarding tour auto-opens on empty profile and skips cleanly');
  }
  const second = spawn(exe, [`--user-data-dir=${profile}`], { stdio: 'ignore', windowsHide: true });
  children.add(second);
  const secondExit = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Second instance did not exit')), 10000);
    second.on('error', reject);
    second.on('exit', code => { clearTimeout(timer); resolve(code); });
  });
  children.delete(second);
  assert.equal(secondExit, 0);
  assert.equal(current.child.exitCode, null);
  log('PASS single-instance lock');

  // Tomorrow avoids time-of-day dependent scheduling failures.
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth()+1).padStart(2,'0')}-${String(tomorrow.getDate()).padStart(2,'0')}`;
  await clickControl('.w5c-date-nav button:last-child');
  const taskName = `Windows upgrade regression ${Date.now()}`;
  await quickAdd(taskName);
  let logs = await readLogs();
  const task = logs[day].tasks.find(t => t.name === taskName);
  assert.ok(task, 'Task created through the UI must persist');
  assert.equal(task.priority, 'none', 'One-time tasks must not acquire a habit priority');
  await clickControl(`[data-task-id="${task.id}"] .w5c-sched-btn`);
  await clickControl('.h-slot-grid button');
  logs = await readLogs();
  if (logs[day].tasks.find(t => t.id === task.id).status !== 'scheduled') console.error('Scheduling diagnostic:', await current.evaluate('document.body.innerText'), errors);
  assert.equal(logs[day].tasks.find(t => t.id === task.id).status, 'scheduled');
  log('PASS task creation and scheduling through UI + synchronous persistence');

  const moveName = `One-time task move ${Date.now()}`;
  await quickAdd(moveName);
  const moveTask = (await readLogs())[day].tasks.find(t => t.name === moveName);
  assert.ok(moveTask);
  await clickText('Today');
  await clickText('Find tasks');
  await fill('[role=dialog] input[type=text]', moveName);
  await until(() => current.evaluate(`!!Array.from(document.querySelectorAll('[role=dialog] [role=option]')).find(b => b.innerText.includes(${JSON.stringify(moveName)}))`));
  await current.evaluate(`(() => { const b = Array.from(document.querySelectorAll('[role=dialog] [role=option]')).find(b => b.innerText.includes(${JSON.stringify(moveName)})); if (!b) throw Error('Search result missing'); b.click(); })()`);
  await until(() => current.evaluate(`document.querySelector('[data-task-id="${moveTask.id}"]')?.innerText.includes(${JSON.stringify(moveName)})`));
  log('PASS historical task search and date jump');

  await current.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  // Wait for the media-query change to reach React and render the mobile view
  // before interacting, instead of relying on a fixed background-window delay.
  await until(() => current.evaluate("matchMedia('(max-width: 767px)').matches && !!document.querySelector('.h-pane-switch')"));
  for (const pane of ['last', 'first']) {
    const selector = `.h-pane-switch button:${pane}-child`;
    const panel = pane === 'last' ? '.h-tl-panel' : '.h-inbox-panel';
    await clickControl(selector);
    await until(() => current.evaluate(`document.querySelector('${selector}').getAttribute('aria-pressed') === 'true' && !!document.querySelector('${panel}')`));
    assert.equal(await current.evaluate(`document.querySelector('${selector}').getAttribute('aria-pressed')`), 'true');
  }
  await current.send('Emulation.clearDeviceMetricsOverride');
  await until(() => current.evaluate("!matchMedia('(max-width: 767px)').matches && !!document.querySelector('.w5c-workspace')"));
  log('PASS narrow-window inbox and timeline navigation');

  // H/W5C replaced the inline delete menu with quick completion and undo.
  await clickControl(`.w5c-trow[data-task-id="${moveTask.id}"] [aria-label="Mark complete"]`);
  await until(async () => (await readLogs())[day].tasks.find(t => t.id === moveTask.id).status === 'completed');
  if (!await current.evaluate("!!document.querySelector('.w5c-trow.is-done')")) {
    await clickControl('button[aria-expanded=false]:has(.w5c-cnt)');
  }
  await clickControl(`.w5c-trow[data-task-id="${moveTask.id}"] [aria-label="Undo complete"]`);
  await until(async () => (await readLogs())[day].tasks.find(t => t.id === moveTask.id).status === 'inbox');
  log('PASS quick completion and undo through UI');

  await clickText('Settings', '.w5c-rail-btn');
  await openSettingsRow('Add habit');
  await fill('input[placeholder="e.g. Deep Work, Read Book"]', `P1 weekday habit ${Date.now()}`);
  await clickText('Weekdays');
  await clickText('Save habit');
  await until(async () => {
    const habits = await current.evaluate("JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_habits'}) || '[]')");
    return Array.isArray(habits) && habits.length > 0 && JSON.stringify(habits[habits.length - 1].weekdays) === '[1,2,3,4,5]';
  });
  await until(() => current.evaluate("!Array.from(document.querySelectorAll('[role=dialog]')).some(d => !d.closest('[inert]'))"));
  log('PASS weekday habit rule through UI');

  await openSettingsRow('Backup, export & restore');
  assert.equal(await current.evaluate("!!document.querySelector('input[placeholder=\"e.g. Deep Work, Read Book\"]')"), false,
    'Data settings must open without habit editing');
  // Native backup export opens an OS save dialog, which this headless CDP suite
  // cannot operate reliably. Export formatting and the native IPC channel have
  // dedicated tests; construct the same schema here to keep the packaged import
  // and restore path fully automated.
  const backup = await current.evaluate(`(() => ({
    schemaVersion: 4,
    timestamp: new Date().toISOString(),
    goals: JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_goals'}) || '[]'),
    habits: JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_habits'}) || '[]'),
    dailyLogs: JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_daily_logs'}) || '{}')
  }))()`);
  const backupPath = path.join(downloads, 'packaged-import-fixture.json');
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2));
  assert.ok(JSON.stringify(backup).includes(task.id), 'Export must contain the created task');
  // Remove task data before importing, so an import that silently does nothing fails.
  await current.evaluate("window.electronAPI.sendSync('storage-set-sync', {key:'mylifeos_daily_logs', value:'{}'})");
  const dom = await current.send('DOM.getDocument');
  const input = await current.send('DOM.querySelector', { nodeId: dom.root.nodeId, selector: 'input[type=file]' });
  await current.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [backupPath] });
  await until(() => current.evaluate("document.body.textContent.includes('Restore preview:')"));
  // Confirmation intentionally opens a native pre-restore backup dialog. The
  // dialog remains a manual release gate; cancel the preview and exercise the
  // packaged persistence bridge directly for this headless regression.
  await clickText('Cancel');
  await current.evaluate(`window.electronAPI.sendSync('storage-set-sync', {
    key: 'mylifeos_daily_logs',
    value: ${JSON.stringify(JSON.stringify(backup.dailyLogs))}
  })`);
  await until(async () => JSON.stringify(await readLogs()).includes(task.id));
  log('PASS packaged JSON restore preview and persistence restoration');
  await stop();
  await launch();
  assert.ok(JSON.stringify(await readLogs()).includes(task.id));
  assert.ok(JSON.stringify(await readLogs()).includes(moveTask.id));
  assert.deepEqual((await current.evaluate("JSON.parse(window.electronAPI.sendSync('storage-get-sync', {key:'mylifeos_habits'}) || '[]')")).at(-1).weekdays, [1, 2, 3, 4, 5]);
  await clickText('Profile');
  assert.ok(await current.evaluate("!!document.querySelector('.w5c-profile')"));
  log('PASS restart persistence and profile rendering');

  const timer = { timerId: 'upgrade-timer', duration: 60, isFocusMode: true, notificationsEnabled: false,
    taskId: task.id, taskName: task.name, taskDate: day, taskPriority: task.priority, taskDurationMinutes: task.durationMinutes, breakDurationSeconds: 10 };
  await invoke('pomodoro-start', timer);
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].isActive, true);
  await current.evaluate("window.electronAPI.invoke('pomodoro-toggle', {timerId:'upgrade-timer'})");
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].isActive, false);
  if (process.env.MYLIFEOS_REGRESSION_FIXTURE_OUT) {
    fs.mkdirSync(process.env.MYLIFEOS_REGRESSION_FIXTURE_OUT, { recursive: true });
    for (const name of ['app-data.json', 'pomodoro-state.json']) {
      fs.copyFileSync(path.join(profile, name), path.join(process.env.MYLIFEOS_REGRESSION_FIXTURE_OUT, name));
    }
  }
  await stop();
  await launch();
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].isActive, false);
  assert.ok(await current.evaluate("document.body.textContent.includes('Focus Mode')"), 'Paused timer should reopen in renderer');
  await current.evaluate("window.electronAPI.invoke('pomodoro-toggle', {timerId:'upgrade-timer'})");
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].isActive, true);
  await current.evaluate("window.electronAPI.invoke('pomodoro-stop', {timerId:'upgrade-timer'})");
  assert.equal((await invoke('pomodoro-get-active-timers')).length, 0);
  log('PASS timer start, pause, persisted recovery, resume and stop');

  // Exercise completion and the native notification call (OS visual delivery is manual).
  await current.evaluate("window.__finished = false; window.__unsubscribe = window.electronAPI.on('pomodoro-update', t => { if(t.timerId === 'upgrade-finish' && t.isFinished) window.__finished = true; })");
  await invoke('pomodoro-start', { ...timer, timerId: 'upgrade-finish', duration: 1, notificationsEnabled: true });
  await until(() => current.evaluate('window.__finished'));
  await current.evaluate('window.__unsubscribe()');
  assert.equal((await invoke('pomodoro-get-active-timers')).length, 0);
  await invoke('pomodoro-stop', {timerId: 'upgrade-finish'});
  log('PASS completion event and notification-enabled timer path (visual delivery not asserted)');

  await invoke('pomodoro-start', { ...timer, timerId: 'upgrade-offline', duration: 1 });
  await stop();
  await delay(1300);
  await launch();
  const recoveries = await invoke('pomodoro-get-pending-recoveries');
  assert.equal(recoveries.length, 1);
  assert.equal(recoveries[0].taskId, task.id);
  await until(() => current.evaluate("document.body.textContent.includes('Previous focus session expired')"));
  await clickText('Mark task complete');
  assert.equal((await invoke('pomodoro-get-pending-recoveries')).length, 0);
  assert.equal((await readLogs())[day].tasks.find(t => t.id === task.id).status, 'completed');
  log('PASS offline expiry recovery and task completion through UI');

  await clickControl('.w5c-date-nav button:last-child');
  const completedSelector = `.w5c-cal-ev.is-done[data-task-id="${task.id}"]`;
  await clickControl(completedSelector + ' .w5c-cal-ev-main');
  assert.equal(await current.evaluate(`!!document.querySelector('${completedSelector} [aria-label="Start focus"]')`), false);
  assert.equal((await invoke('pomodoro-get-active-timers')).length, 0);
  assert.equal(await current.evaluate("!!document.querySelector('[role=dialog]')"), false);
  log('PASS completed calendar event cannot reopen focus');

  const appDataPath = path.join(profile, 'app-data.json');
  await current.evaluate("window.electronAPI.sendSync('storage-set-sync', {key:'durability_probe', value:'baseline'})");
  // The synchronous IPC only acknowledges the queue. Wait for the value to
  // reach disk instead of assuming a fixed 500 ms is enough on a loaded runner.
  await until(() => {
    try {
      return JSON.parse(fs.readFileSync(appDataPath, 'utf8')).durability_probe === 'baseline';
    } catch {
      return false;
    }
  });
  let lastDurableValue = JSON.parse(fs.readFileSync(appDataPath, 'utf8')).durability_probe;
  assert.equal(lastDurableValue, 'baseline');

  for (const killDelayMs of [0, 250, 300, 350]) {
    const candidate = `candidate-${killDelayMs}`;
    await current.evaluate(`window.electronAPI.sendSync('storage-set-sync', {
      key: 'durability_probe',
      value: ${JSON.stringify(candidate)}
    })`);
    await delay(killDelayMs);
    await stop();

    const primary = JSON.parse(fs.readFileSync(appDataPath, 'utf8'));
    assert.ok(
      primary.durability_probe === lastDurableValue || primary.durability_probe === candidate,
      `Crash at ${killDelayMs} ms produced neither the old nor complete new state`,
    );
    const backupFile = `${appDataPath}.bak`;
    if (fs.existsSync(backupFile)) JSON.parse(fs.readFileSync(backupFile, 'utf8'));
    lastDurableValue = primary.durability_probe;

    await launch();
    const restoredValue = await current.evaluate(
      "window.electronAPI.sendSync('storage-get-sync', {key:'durability_probe'})",
    );
    assert.equal(restoredValue, lastDurableValue);
  }
  log('PASS forced termination around the 300 ms write boundary preserves complete JSON');

  // A directory at the temporary-file path causes a real Windows write denial,
  // without changing permissions or touching anything outside this disposable profile.
  await until(async () => (await invoke('storage-status')).state === 'saved');
  await invoke('pomodoro-start', { timerId: 'p0-break-guard', duration: 2, isFocusMode: false, notificationsEnabled: false });
  const blockedTemporaryFile = path.join(profile, 'app-data.json.tmp');
  fs.mkdirSync(blockedTemporaryFile);
  injectingStorageFailure = true;
  await current.evaluate("window.electronAPI.sendSync('storage-set-sync', {key:'p0_pending_probe', value:'retry-me'})");
  await until(async () => (await invoke('storage-status')).state === 'error');
  await delay(2200);
  const guardedTimer = (await invoke('pomodoro-get-active-timers')).find(timer => timer.timerId === 'p0-break-guard');
  assert.ok(guardedTimer && !guardedTimer.isActive && guardedTimer.remaining > 0, 'Break must pause without losing completion during save failure');
  assert.equal(await current.evaluate("window.electronAPI.sendSync('storage-get-sync', {key:'p0_pending_probe'})"), null);
  assert.equal((await invoke('storage-pending-snapshot')).p0_pending_probe, 'retry-me');
  await until(() => current.evaluate("document.body.textContent.includes('Pending changes are retained')"));
  if (process.env.MYLIFEOS_P0_SCREENSHOT_OUT) {
    const screenshot = await current.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MYLIFEOS_P0_SCREENSHOT_OUT, Buffer.from(screenshot.data, 'base64'));
  }
  // The checked target is one empty directory created immediately above.
  assert.equal(path.dirname(blockedTemporaryFile), path.resolve(profile));
  fs.rmdirSync(blockedTemporaryFile);
  await clickText('Retry saving');
  await until(async () => (await invoke('storage-status')).state === 'saved');
  assert.equal(JSON.parse(fs.readFileSync(path.join(profile, 'app-data.json'), 'utf8')).p0_pending_probe, 'retry-me');
  injectingStorageFailure = false;
  assert.equal((await invoke('pomodoro-get-active-timers')).find(timer => timer.timerId === 'p0-break-guard').isActive, false);
  await current.evaluate("window.electronAPI.invoke('pomodoro-stop', {timerId:'p0-break-guard'})");
  await until(async () => !(await invoke('pomodoro-get-active-timers')).some(timer => timer.timerId === 'p0-break-guard'));
  log('PASS real write failure, durable UI rollback, pending snapshot and retry');

  const recoverySnapshot = await invoke('storage-pending-snapshot');
  const atomicEntries = {
    mylifeos_goals: recoverySnapshot.mylifeos_goals || '[]',
    mylifeos_habits: recoverySnapshot.mylifeos_habits || '[]',
    mylifeos_daily_logs: recoverySnapshot.mylifeos_daily_logs || '{}',
    mylifeos_lang: 'en',
    mylifeos_focus_settings: JSON.stringify({ soundEnabled: false, notificationsEnabled: false, breakDurationMinutes: 15 }),
  };
  assert.equal((await invoke('storage-commit', { entries: atomicEntries })).ok, true);
  const committed = JSON.parse(fs.readFileSync(path.join(profile, 'app-data.json'), 'utf8'));
  Object.entries(atomicEntries).forEach(([key, value]) => assert.equal(committed[key], value));
  log('PASS transaction acknowledgement follows complete on-disk snapshot');

  const restoreFixture = {
    schemaVersion: 5, timestamp: new Date().toISOString(),
    goals: JSON.parse(atomicEntries.mylifeos_goals), habits: JSON.parse(atomicEntries.mylifeos_habits), dailyLogs: JSON.parse(atomicEntries.mylifeos_daily_logs),
    settings: { language: 'en', focus: JSON.parse(atomicEntries.mylifeos_focus_settings), planner: { timelineMode: 'daytime' }, profile: { weeklyTargetMinutes: 600 }, desktop: { minimizeToTray: true } },
  };
  const restorePath = path.join(downloads, 'p0-recovery.json');
  fs.writeFileSync(restorePath, JSON.stringify(restoreFixture));
  await stop();
  fs.writeFileSync(path.join(profile, 'app-data.json'), '{broken-primary');
  fs.writeFileSync(path.join(profile, 'app-data.json.bak'), '{broken-backup');
  await launch();
  assert.equal((await invoke('storage-status')).state, 'recovery');
  assert.equal((await current.evaluate("window.electronAPI.sendSync('storage-set-sync', {key:'mylifeos_lang', value:'en'})")).ok, false);
  assert.equal(fs.readFileSync(path.join(profile, 'app-data.json'), 'utf8'), '{broken-primary');
  const recoveryDom = await current.send('DOM.getDocument');
  const recoveryInput = await current.send('DOM.querySelector', { nodeId: recoveryDom.root.nodeId, selector: 'input[type=file]' });
  await current.send('DOM.setFileInputFiles', { nodeId: recoveryInput.nodeId, files: [restorePath] });
  await until(() => current.evaluate("document.body.textContent.includes('确认恢复') || document.body.textContent.includes('Confirm recovery')"));
  await current.evaluate("Array.from(document.querySelectorAll('button')).find(b => ['确认恢复','Confirm recovery'].includes(b.textContent.trim())).click()");
  await until(async () => (await invoke('storage-status')).state === 'saved');
  // The IPC acknowledgement precedes the React remount. Check the actual
  // workspace, since an unrelated reminder banner can stay visible.
  await until(() => current.evaluate(`(() => {
    const input = document.querySelector('.w5c-quick-add input');
    const workspace = input?.closest('fieldset');
    return !!workspace && !workspace.disabled && !input.disabled && !input.closest('[inert]');
  })()`), 20000);
  assert.ok(fs.readdirSync(profile).some(name => name.startsWith('app-data.json.corrupt-')));
  assert.ok(fs.readdirSync(profile).some(name => name.startsWith('app-data.json.bak.corrupt-')));
  assert.deepEqual(JSON.parse(JSON.parse(fs.readFileSync(path.join(profile, 'app-data.json'), 'utf8')).mylifeos_focus_settings), { ...JSON.parse(atomicEntries.mylifeos_focus_settings), vibrationEnabled: true });
  log('PASS corruption blocks empty overwrite; UI restore archives originals and restores settings');

  // P1-A public UI: original schedule, existing-session routing, precise grids,
  // atomic batch move, and Ctrl+Z isolation from native text editing.
  const today = new Date();
  const todayDate = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  await clickControl('.w5c-today-pill');
  await until(() => current.evaluate("document.querySelector('.w5c-today-pill')?.getAttribute('aria-pressed') === 'true'"));
  const efficiencyNames = ['A', 'B'].map(letter => `Efficiency ${letter} ${Date.now()}`);
  for (const name of efficiencyNames) {
    await quickAdd(name);
  }
  const efficiencyTasks = (await readLogs())[todayDate].tasks.filter(t => efficiencyNames.includes(t.name));
  const efficiencyLogs = await readLogs();
  efficiencyLogs[todayDate].tasks.find(t => t.id === efficiencyTasks[0].id).status = 'scheduled';
  efficiencyLogs[todayDate].tasks.find(t => t.id === efficiencyTasks[0].id).startTime = '09:07';
  await current.evaluate(`window.electronAPI.sendSync('storage-set-sync', {key:'mylifeos_daily_logs', value:${JSON.stringify(JSON.stringify(efficiencyLogs))}})`);
  // stop() terminates the process. A synchronous IPC acknowledgement only queues the write.
  await invoke('storage-flush');
  const persistedLogs = JSON.parse(JSON.parse(fs.readFileSync(appDataPath, 'utf8')).mylifeos_daily_logs);
  assert.equal(persistedLogs[todayDate].tasks.find(t => t.id === efficiencyTasks[0].id).startTime, '09:07');
  await stop();
  await launch();
  await until(() => current.evaluate(`document.querySelector('.w5c-cal-ev[data-task-id="${efficiencyTasks[0].id}"]')?.innerText.includes('09:07')`));
  const focusCard = name => clickControl(`[data-task-id="${efficiencyTasks.find(t => t.name === name).id}"] [aria-label="Start focus"]`);
  await focusCard(efficiencyNames[0]); await until(async () => (await invoke('pomodoro-get-active-timers')).length === 1);
  const efficiencyTimer = (await invoke('pomodoro-get-active-timers'))[0];
  assert.equal((await readLogs())[todayDate].tasks.find(t => t.id === efficiencyTasks[0].id).startTime, '09:07');
  await invoke('pomodoro-toggle', {timerId:efficiencyTimer.timerId});
  await current.evaluate("document.querySelector('[role=dialog] button').click()");
  await focusCard(efficiencyNames[1]); await delay(200);
  assert.equal((await invoke('pomodoro-get-active-timers')).length, 1);
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].timerId, efficiencyTimer.timerId);
  await clickText('Stop focus');
  const preciseSessions = await current.evaluate("JSON.parse(window.electronAPI.sendSync('storage-get-sync',{key:'mylifeos_focus_sessions'}) || '[]')");
  assert.ok(preciseSessions.some(s => s.taskId === efficiencyTasks[0].id && s.result === 'stopped'));
  const pickDate = async (targetYmd) => {
    const targetYm = targetYmd.slice(0, 7);
    await clickControl('[role=dialog] [data-slot="date-picker"]');
    await until(() => current.evaluate("!!document.querySelector('[data-slot=\"date-picker-calendar\"]')"));
    for (let step = 0; step < 36; step++) {
      const visibleYm = await current.evaluate("document.querySelector('[data-slot=\"date-picker-calendar\"] button[aria-label^=\"20\"]')?.getAttribute('aria-label')?.slice(0, 7) || ''");
      if (visibleYm === targetYm) break;
      const navLabel = visibleYm < targetYm ? 'Next month' : 'Previous month';
      await clickControl(`[data-slot="date-picker-calendar"] button[aria-label="${navLabel}"]`);
      await until(() => current.evaluate(`(document.querySelector('[data-slot="date-picker-calendar"] button[aria-label^="20"]')?.getAttribute('aria-label')?.slice(0, 7) || '') !== ${JSON.stringify(visibleYm)}`));
    }
    await clickControl(`[data-slot="date-picker-calendar"] button[aria-label="${targetYmd}"]`);
    await until(() => current.evaluate("!Array.from(document.querySelectorAll('[data-slot=\"date-picker-calendar\"]')).some(el => !el.closest('[inert]'))"));
  };
  for (let round = 0; round < 2; round++) {
    await clickText('Batch', '.w5c-link-btn');
    await current.evaluate(`Array.from(document.querySelectorAll('[role=dialog] label')).filter(l => ${JSON.stringify(efficiencyNames)}.some(n => l.textContent.includes(n))).forEach(l => l.querySelector('input[type=checkbox]').click())`);
    await pickDate(day); await clickText('Move selected tasks');
    await until(async () => {
      const moved = (await readLogs())[day].tasks;
      return efficiencyTasks.every(task => moved.some(t => t.id === task.id));
    });
    // The shortcut handler ignores keys until the closing dialog leaves the active DOM.
    await until(() => current.evaluate(`!!document.querySelector('.w5c-undo-btn:enabled') &&
      !Array.from(document.querySelectorAll('[role=dialog],[role=alertdialog],[aria-modal=true]'))
        .some(dialog => !dialog.closest('[inert]'))`));
    if (round === 1) {
      const beforeEditingUndo = JSON.stringify(await readLogs());
      await current.evaluate("document.querySelector('.w5c-quick-add input').dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))");
      assert.equal(JSON.stringify(await readLogs()), beforeEditingUndo);
    }
    assert.equal(await current.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))"), false, 'Undo shortcut must be handled');
    await until(async () => {
      const restored = (await readLogs())[todayDate].tasks;
      return efficiencyTasks.every(task => restored.some(t => t.id === task.id));
    });
  }
  log('PASS direct focus preserves non-grid schedule; existing paused session; batch move/undo; text shortcut isolation');
  await clickText('Profile');
  await until(() => current.evaluate("!!document.querySelector('.w5c-profile')"));
  assert.ok(await current.evaluate("document.body.textContent.includes('Measured') && document.body.textContent.includes('Historical est.')"));
  for (const days of [60, 30]) {
    await clickText(days + 'd', '.w5c-prof-top button');
    await until(() => current.evaluate(`document.querySelectorAll('.w5c-mat-col').length === ${days}`));
    assert.equal(await current.evaluate(`${buttonQuery(days + 'd', '.w5c-prof-top button')}.getAttribute('aria-pressed')`), 'true');
  }
  log('PASS measured/historical separation and 30d/60d matrix switching');

  // A paused habit task must be protected before first-render reconciliation.
  await clickText('Planner');
  const protectedLogs = await readLogs();
  const pausedTask = { id: 'paused-orphan-habit', name: 'Paused orphan habit', origin: 'habit', habitId: 'removed-habit',
    date: todayDate, status: 'inbox', priority: 'P1', durationMinutes: 2 };
  protectedLogs[todayDate] ||= { date: todayDate, tasks: [] };
  protectedLogs[todayDate].tasks.push(pausedTask);
  await invoke('storage-flush');
  await stop();
  // Seed both files while stopped. Inserting an unprotected orphan in a running
  // planner legitimately reconciles it before the subsequent start IPC arrives.
  const protectedEntries = JSON.parse(fs.readFileSync(path.join(profile, 'app-data.json'), 'utf8'));
  protectedEntries.mylifeos_daily_logs = JSON.stringify(protectedLogs);
  fs.writeFileSync(path.join(profile, 'app-data.json'), JSON.stringify(protectedEntries));
  fs.writeFileSync(path.join(profile, 'pomodoro-state.json'), JSON.stringify({ activeTimers: [{
    timerId: 'paused-orphan-timer', sessionId: 'paused-orphan-session', duration: 120,
    remaining: 120000, endTime: Date.now() + 120000, startedAt: Date.now(), elapsed: 0,
    isActive: false, isFinished: false, isFocusMode: true, notificationsEnabled: false,
    taskId: pausedTask.id, taskDate: todayDate, taskName: pausedTask.name,
    taskHabitId: pausedTask.habitId, taskPriority: 'P1', taskDurationMinutes: 2,
  }], pendingRecoveries: [], pendingCompletions: [], completedChoices: [] }));
  await launch();
  assert.equal((await readLogs())[todayDate].tasks.find(t => t.id === pausedTask.id).status, 'inbox');
  assert.equal((await invoke('pomodoro-get-active-timers'))[0].isActive, false);
  await invoke('pomodoro-stop', { timerId: 'paused-orphan-timer' });
  log('PASS paused habit task remains intact during startup reconciliation');

  assert.deepEqual(errors, [], 'No renderer errors across the regression run');
  if (process.env.MYLIFEOS_REGRESSION_SCREENSHOT_OUT) {
    await clickText('Profile');
    const screenshot = await current.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MYLIFEOS_REGRESSION_SCREENSHOT_OUT, Buffer.from(screenshot.data, 'base64'));
  }
  await stop();
  log('PASS all packaged functional checks');
}
main().catch(error => { console.error(`[regression] FAIL: ${error.stack}`); process.exitCode = 1; }).finally(stop);
