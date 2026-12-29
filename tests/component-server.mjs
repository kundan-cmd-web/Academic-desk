// Loopback-only harness for legacy personal components. Production app.js is
// unchanged; the real access gate is tested separately on the normal server.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const assets=new Set(['index.html','app.js','styles.css','db.js','service-worker.js','workflow-tools.js','day-rollover.js','app-updates.js','academic-search.js','open-access-reader.js','research-citations.js','image-event-scan.js','journal-directory.js','journal-metrics.js','csv-export.js','event-merge.js','lab-config.js','manifest.webmanifest','logo-192.png','logo-512.png','icon.svg','InterVariable.woff2']);
const types={html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',png:'image/png',woff2:'font/woff2'};
createServer(async(request,response)=>{
  const file=new URL(request.url,'http://localhost').pathname.slice(1)||'index.html';
  if(!assets.has(file)){response.writeHead(404).end();return;}
  let body=await readFile(new URL('../'+file,import.meta.url));
  if(file==='app.js')body=Buffer.from(body.toString().replace(/\/\/ BEGIN VERIFIED ACCESS GATE[\s\S]*?\/\/ END VERIFIED ACCESS GATE/,''));
  if(file==='index.html')body=Buffer.from(body.toString().replace('<body class="access-locked">','<body>'));
  response.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
}).listen(Number(process.env.PORT||4798),'127.0.0.1',()=>console.log('Legacy component test server ready'));
