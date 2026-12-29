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
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      const title = (text.match(/<title>([^<]*)<\/title>/i) || [])[1] || 'no title';
      const error = (text.match(/Script function not found[^<]*|(?:TypeError|ReferenceError|Exception|SyntaxError):[^<]*/) || [])[0];
      throw new Error(
        `Apps Script sent a web page, not data (HTTP ${res.status}, page title "${title}"${error ? ', ' + error : ''}). ` +
          'Check that the URL ends in /exec, access is "Anyone", and the latest Code.gs is deployed as a new version.'
      );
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
