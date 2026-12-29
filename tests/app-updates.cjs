const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
  let release='26.12.26-1',browser;
  const root=path.resolve(__dirname,'..');
  const server=createServer(async(req,res)=>{
    const file=new URL(req.url,'http://localhost').pathname;
    res.setHeader('Cache-Control','no-store');
    if(file==='/'||file==='/index.html'){
      res.setHeader('Content-Type','text/html');
      res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><button id="focus">Work</button><dialog id="edit"><form><input aria-label="Unsaved title" value="Keep this draft"><button type="button" id="done">Done</button></form></dialog><script type="module">import {watchAppUpdates} from "/app-updates.js";document.querySelector("#done").onclick=()=>document.querySelector("#edit").close();navigator.serviceWorker.register("/service-worker.js").then(registration=>watchAppUpdates({registration,currentRelease:"'+release+'",hasAccess:()=>!document.body.classList.contains("access-locked")}));</script>');
    }else if(['/service-worker.js','/app-updates.js','/styles.css'].includes(file)){
      let text=await fs.readFile(path.join(root,file.slice(1)),'utf8');
      if(file==='/service-worker.js')text=text.replace(/const CACHE = .*;/,'const CACHE = prefix + '+JSON.stringify(release)+';').replace(/const ASSETS = .*;/,"const ASSETS = ['./index.html','./app-updates.js','./styles.css'];");
      res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/css');res.end(text);
    }else res.writeHead(404).end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
    const context=await browser.newContext();
    const desktop=await context.newPage(),mobile=await context.newPage();
    const origin='http://127.0.0.1:'+server.address().port;
    await desktop.goto(origin);
    await desktop.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));});
    await mobile.setViewportSize({width:390,height:844});await mobile.goto(origin);
    assert.equal(await desktop.locator('.app-update-dialog').count(),0,'First install must not announce an update');
    await mobile.evaluate(()=>document.body.classList.add('access-locked','dark'));
    release='26.12.26-2';
    await desktop.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
    const popup=desktop.getByRole('dialog',{name:'An app update is ready'});
    await popup.waitFor();
    assert.ok((await popup.innerText()).includes('Ctrl+F5'));
    assert.ok((await popup.innerText()).includes('Ctrl+Shift+R'));
    assert.equal(await mobile.locator('.app-update-dialog').count(),0,'Wait for sign-in');
    await mobile.evaluate(()=>document.body.classList.remove('access-locked'));
    const mobilePopup=mobile.getByRole('dialog',{name:'An app update is ready'});await mobilePopup.waitFor();
    assert.equal(await mobilePopup.evaluate(e=>e.getBoundingClientRect().width<=innerWidth-20),true);
    assert.equal(await mobilePopup.evaluate(e=>e.scrollWidth<=e.clientWidth),true);
    assert.ok((await mobilePopup.innerText()).includes('On a phone or tablet'));
    await popup.getByRole('button',{name:'Later',exact:true}).click();
    await desktop.locator('.app-update-dialog').waitFor({state:'detached'});
    await desktop.evaluate(()=>navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    assert.equal(await desktop.locator('.app-update-dialog').count(),0,'Do not repeat a dismissed release');
    await mobilePopup.getByRole('button',{name:'Later',exact:true}).click();
    await mobile.locator('.app-update-dialog').waitFor({state:'detached'});
    await desktop.evaluate(()=>document.querySelector('#edit').showModal());
    release='26.12.26-3';
    await desktop.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
    await mobile.getByRole('dialog',{name:'An app update is ready'}).waitFor();
    assert.equal(await desktop.locator('.app-update-dialog').count(),0,'Do not interrupt an open editor');
    assert.equal(await desktop.getByLabel('Unsaved title').inputValue(),'Keep this draft');
    await desktop.getByRole('button',{name:'Done',exact:true}).click();await popup.waitFor();
    await Promise.all([desktop.waitForEvent('load'),popup.getByRole('button',{name:'Update now',exact:true}).click()]);
    assert.equal(await desktop.locator('.app-update-dialog').count(),0,'The refreshed release does not prompt again');
    await context.setOffline(true);
    await desktop.evaluate(()=>window.dispatchEvent(new Event('online')));
    assert.equal(await desktop.locator('.app-update-dialog').count(),0);
    release='26.12.26-4';
    await context.setOffline(false);
    await desktop.getByRole('dialog',{name:'An app update is ready'}).waitFor({timeout:5000});
    assert.ok((await desktop.locator('[data-release]').innerText()).includes('Release 4'),'Reconnection checks for a newer release without the one-minute throttle');
    console.log('PASS real service-worker upgrades, same-day revisions, two clients, sign-in gate, both themes, mobile fit, deferred draft-safe popup, Later deduplication, Update now reload and offline behaviour');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
