// Fetches attendance from the Apps Script API, hides contacts and caches in memory.
const sample = require('./sample');

// Turns a failed request into a readable reason. Never includes the URL or key.
function explain(err) {
  const cause = err.cause || {};
  const code = cause.code || (cause.errors && cause.errors[0] && cause.errors[0].code) || err.name;
  const hints = {
    TimeoutError: 'Google did not answer within 120 seconds. The sheets may be too slow to read.',
    ENOTFOUND: 'This computer could not find Google (DNS). Check the internet connection.',
    EAI_AGAIN: 'DNS lookup failed for a moment. Check the internet connection.',
    ECONNRESET: 'The connection was cut off. Often a network, VPN, proxy or antivirus problem.',
    ECONNREFUSED: 'The connection was refused. Check proxy or firewall settings.',
    ETIMEDOUT: 'The network connection timed out.',
    UND_ERR_CONNECT_TIMEOUT: 'Could not connect to Google within 10 seconds. The network is slow or blocked.',
    UND_ERR_SOCKET: 'The connection closed before the reply finished.',
    SELF_SIGNED_CERT_IN_CHAIN: 'A proxy or antivirus is replacing the security certificate.',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The security certificate could not be verified (proxy or antivirus).',
  };
  const detail = cause.message && cause.message !== err.message ? ` (${cause.message})` : '';
  return `${code}: ${hints[code] || err.message}${detail}`;
}

function createSource(env, fetchImpl = fetch, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const showContacts = env.SHOW_CONTACTS === 'true';
  const ttl = Math.max(Number(env.CACHE_SECONDS) || 60, 15) * 1000;
  let cache = null;
  let expires = 0;
  let pending = null;

  // Network drops are retried once. Timeouts are not, as that would double a long wait.
  async function request(url, attempt = 1) {
    const started = Date.now();
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(120000) });
      return { res, text: await res.text() };
    } catch (err) {
      const reason = explain(err);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      console.error(`${new Date().toLocaleString()} Request to Apps Script failed after ${seconds}s (attempt ${attempt}): ${reason}`);
      if (attempt === 1 && err.name !== 'TimeoutError') {
        await wait(2000);
        return request(url, 2);
      }
      throw new Error(reason);
    }
  }

  async function read() {
    if (!env.APPS_SCRIPT_URL) return { ...sample(), sample: true };
    const url = new URL(env.APPS_SCRIPT_URL);
    url.searchParams.set('key', env.API_KEY || '');
    const { res, text } = await request(url);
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
      checks: data.checks || null,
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
          console.error(`${new Date().toLocaleString()} Sheet read failed${cache ? ', still showing older data' : ''}: ${err.message}`);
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
