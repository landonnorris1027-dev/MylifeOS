'use strict';
// Use the same isolated profile on both sides of the installer boundary.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { freePort, waitForPageTarget, connectWebSocket, killTree } = require('../scripts/smoke-packaged');
const [exe, profile, mode] = process.argv.slice(2);
const file = path.join(profile, 'app-data.json');
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const snapshot = path.join(path.dirname(profile), 'before.json');
const business = entries => Object.fromEntries(Object.entries(entries)
  .filter(([key]) => ['mylifeos_daily_logs', 'mylifeos_habits', 'mylifeos_lang', 'mylifeos_planner_settings'].includes(key))
  .map(([key, value]) => [key, key === 'mylifeos_lang' ? value : JSON.parse(value)]));

async function verify() {
  const port = await freePort();
  const child = spawn(exe, ['--user-data-dir=' + profile, '--remote-debugging-port=' + port,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'], { stdio: 'ignore', windowsHide: true });
  const exit = new Promise((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', reject);
  });
  let client;
  try {
    const page = await waitForPageTarget(port, Date.now() + 45000);
    client = await connectWebSocket(page.webSocketDebuggerUrl);
    let id = 0;
    const evaluate = expression => new Promise((resolve, reject) => {
      const request = ++id;
      const timer = setTimeout(() => reject(Error('CDP timeout')), 15000);
      client.onMessage(raw => {
        const msg = JSON.parse(raw);
        if (msg.id !== request) return;
        clearTimeout(timer);
        if (msg.error || msg.result.exceptionDetails) reject(Error(JSON.stringify(msg)));
        else resolve(msg.result.result.value);
      });
      client.send(JSON.stringify({ id: request, method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: true } }));
    });
    const deadline = Date.now() + 30000;
    while (!await evaluate("!!document.querySelector('#root button') && !!window.electronAPI")) {
      assert.ok(Date.now() < deadline, 'Renderer did not mount');
      await delay(200);
    }
    const entries = business((await evaluate("window.electronAPI.invoke('storage-read-all')")).entries);
    assert.equal(Object.keys(entries).length, 4);
    assert.ok(JSON.stringify(entries.mylifeos_daily_logs).includes('Windows upgrade regression'));
    const timers = await evaluate("window.electronAPI.invoke('pomodoro-get-active-timers')");
    assert.equal(timers.length, 1);
    assert.equal(timers[0].isActive, false);
    assert.equal(timers[0].timerId, 'upgrade-timer');
    if (mode === 'old') fs.writeFileSync(snapshot, JSON.stringify(entries), { flag: 'wx' });
    const expected = JSON.parse(fs.readFileSync(snapshot));
    assert.deepEqual(entries, expected);
    await evaluate('setTimeout(() => window.close(), 100); true');
    const timeout = setTimeout(() => { if (child.exitCode === null) killTree(child.pid); }, 20000);
    try { assert.equal(await exit, 0); } finally { clearTimeout(timeout); }
    assert.deepEqual(business(read()), expected);
    console.log('PASS', mode, 'four persisted keys, one paused timer, clean exit');
  } finally {
    client?.close();
    if (child.pid && child.exitCode === null) killTree(child.pid);
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
