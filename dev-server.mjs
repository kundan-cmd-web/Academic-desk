import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const types = {
  html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8',
  css:'text/css; charset=utf-8', webmanifest:'application/manifest+json',
  png:'image/png', woff2:'font/woff2', svg:'image/svg+xml',
};
const files = new Set(['index.html','app.js','styles.css','db.js','service-worker.js','image-event-scan.js','journal-directory.js','journal-metrics.js','csv-export.js',
  'event-merge.js','workflow-tools.js','day-rollover.js','app-updates.js','academic-search.js','open-access-reader.js','research-citations.js','lab-config.js','manifest.webmanifest','logo-192.png','logo-512.png','icon.svg','InterVariable.woff2']);
const port = Number(process.env.PORT || 4174);
createServer((request, response) => {
  const path = request.url.split('?')[0];
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!['GET','HEAD'].includes(request.method) || !files.has(file)) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.setHeader('Content-Type', types[file.split('.').pop()]);
  response.setHeader('Cache-Control','no-store');
  response.setHeader('X-Content-Type-Options','nosniff');
  if (request.method === 'HEAD') return response.end();
  const stream = createReadStream(fileURLToPath(new URL(file, import.meta.url)));
  stream.on('error', () => response.writeHead(404).end('Not found'));
  stream.pipe(response);
}).listen(port,'127.0.0.1', () => console.log('TROG Desk on http://127.0.0.1:' + port));
