// Fetches attendance from the Apps Script API, hides contacts and caches in memory.
const sample = require('./sample');

function createSource(env, fetchImpl = fetch, now = Date.now) {
  const showContacts = env.SHOW_CONTACTS === 'true';
  const ttl = Math.max(Number(env.CACHE_SECONDS) || 60, 15) * 1000;
  let cache = null;
  let expires = 0;
  let pending = null;

  async function read() {
    if (!env.APPS_SCRIPT_URL) return { ...sample(), sample: true };
    const url = new URL(env.APPS_SCRIPT_URL);
    url.searchParams.set('key', env.API_KEY || '');
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(120000) });
    let body;
    try {
      body = await res.json();
    } catch {
      throw new Error('Apps Script did not return data. Check the URL and that access is "Anyone".');
    }
    if (body.error) throw new Error(body.error);
    return body;
  }

  function clean(data) {
    return {
      sample: Boolean(data.sample),
      showContacts,
      skipped: data.skipped || [],
      fetchedAt: new Date(now()).toISOString(),
      students: data.students.map((s, id) => ({
        id,
        batch: s.batch,
        name: s.name,
        centre: s.centre,
        active: s.active,
        marks: s.marks,
        ...(showContacts ? { email: s.email, contact: s.contact } : {}),
      })),
    };
  }

  // Many viewers share one read of the sheets.
  return function getData() {
    if (now() < expires && cache) return Promise.resolve(cache);
    if (!pending) {
      pending = read()
        .then((data) => {
          cache = clean(data);
          expires = now() + ttl;
          return cache;
        })
        .catch((err) => {
          console.error('Sheet read failed:', err.message);
          if (!cache) throw err;
          expires = now() + ttl;
          cache = { ...cache, stale: true };
          return cache;
        })
        .finally(() => { pending = null; });
    }
    return pending;
  };
}

module.exports = { createSource };
