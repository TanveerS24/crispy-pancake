const fs = require('fs');
const http = require('http');
const path = require('path');

const PORT = 8080;
const DIST_DIR = path.join(__dirname, '..', 'dist');

const MIME_TYPES = {
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.exe': 'application/octet-stream',
  '.blockmap': 'application/octet-stream',
};

const server = http.createServer((req, res) => {
  const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(DIST_DIR, safeRel === '/' || safeRel === '\\' ? '' : safeRel);

  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': fs.statSync(filePath).size,
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Serving ${DIST_DIR} at http://localhost:${PORT}`);
});
