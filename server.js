const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createSource } = require('./lib');

const getData = createSource(process.env);
const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

function send(req, res, status, type, body) {
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    body = zlib.gzipSync(body);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, headers);
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const route = req.url.split('?')[0];
  if (route === '/') return send(req, res, 200, 'text/html; charset=utf-8', page);
  // Loading animation: shown only if public/loading.gif exists.
  if (route === '/loading.gif') {
    return fs.readFile(path.join(__dirname, 'public', 'loading.gif'), (err, gif) =>
      err ? send(req, res, 404, 'text/plain', 'Not found') : send(req, res, 200, 'image/gif', gif));
  }
  if (route === '/api/data') {
    try {
      return send(req, res, 200, 'application/json', JSON.stringify(await getData()));
    } catch (err) {
      return send(req, res, 502, 'application/json', JSON.stringify({ error: 'Cannot read the sheets right now. It will retry in a minute. See the server log for the reason.' }));
    }
  }
  return send(req, res, 404, 'text/plain', 'Not found');
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Dashboard running at http://localhost:${port}`));
