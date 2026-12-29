const test = require('node:test');
const assert = require('node:assert');
const { createSource } = require('../lib');

const payload = { students: [{ batch: 'B', name: 'A', email: 'a@x.com', contact: '1', centre: 'C', active: true, marks: {} }], skipped: [] };
const env = { APPS_SCRIPT_URL: 'https://example.com/exec', API_KEY: 'k' };
const ok = async () => ({ text: async () => JSON.stringify(payload) });

test('hides contacts unless enabled', async () => {
  const hidden = await createSource(env, ok)();
  assert.ok(!('email' in hidden.students[0]) && !('contact' in hidden.students[0]));
  const shown = await createSource({ ...env, SHOW_CONTACTS: 'true' }, ok)();
  assert.strictEqual(shown.students[0].email, 'a@x.com');
});

test('shares one read between viewers', async () => {
  let calls = 0;
  const get = createSource(env, async () => { calls++; return ok(); });
  await Promise.all([get(), get(), get()]);
  assert.strictEqual(calls, 1);
});

test('keeps old data when a later read fails', async () => {
  let time = 0;
  let fail = false;
  const get = createSource(env, async () => { if (fail) throw new Error('down'); return ok(); }, () => time, async () => {});
  await get();
  fail = true;
  time = 120000;
  assert.strictEqual((await get()).stale, true);
});

test('reports an Apps Script error', async () => {
  const get = createSource(env, async () => ({ text: async () => JSON.stringify({ error: 'Wrong or missing API key' }) }));
  await assert.rejects(get(), /API key/);
});

test('describes a web page sent instead of data', async () => {
  const get = createSource(env, async () => ({ status: 200, text: async () => '<title>Sign in</title>' }));
  await assert.rejects(get(), /HTTP 200, page title "Sign in"/);
});

test('retries a network drop once', async () => {
  let calls = 0;
  const get = createSource(env, async () => {
    if (++calls === 1) throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    return ok();
  }, Date.now, async () => {});
  assert.strictEqual((await get()).students.length, 1);
  assert.strictEqual(calls, 2);
});

test('names the real reason behind "fetch failed"', async () => {
  const get = createSource(env, async () => {
    throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
  }, Date.now, async () => {});
  await assert.rejects(get(), /ENOTFOUND: This computer could not find Google/);
});
