const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
(async()=>{
  const server=spawn(process.execPath,['tests/component-server.mjs'],{env:{...process.env,PORT:'4806'},windowsHide:true});
  let browser;
  try{
    await new Promise(resolve=>server.stdout.once('data',resolve));
    browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined});
    const context=await browser.newContext({timezoneId:'Asia/Kolkata'}),page=await context.newPage();
    await context.route('http://127.0.0.1:4806/reliability',route=>route.fulfill({contentType:'text/html',body:`
      <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css">
      <button id="outside">Outside</button><input aria-label="Inline draft" value="Keep my draft">
      <dialog id="editor"><input aria-label="Modal draft" value="Keep this too"><button id="close">Close editor</button></dialog>
      <div id="citation"></div><div id="eventCitation"></div>
      <script type="module">
      import {watchDayRollover} from '/day-rollover.js';
      import {createCitationDownload} from '/research-citations.js';
      window.day=29;window.refreshes=0;
      window.monitor=watchDayRollover({now:()=>new Date(2026,11,window.day,0,1),isReady:()=>!document.body.classList.contains('access-locked'),onDayChange:()=>window.refreshes++});
      document.querySelector('#close').onclick=()=>document.querySelector('#editor').close();
      document.querySelector('#citation').append(createCitationDownload({title:'Undated lab paper',citationType:'unpublished'}));
      document.querySelector('#eventCitation').append(createCitationDownload({title:'Lab conference',citationType:'event',year:2027}));
      </script>`}));
    await page.goto('http://127.0.0.1:4806/reliability');
    await page.waitForFunction(()=>Boolean(window.monitor));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    assert.equal(await page.evaluate(()=>window.refreshes),0);
    await page.getByLabel('Inline draft').focus();
    await page.evaluate(()=>{window.day=30;window.dispatchEvent(new Event('focus'));});
    assert.equal(await page.evaluate(()=>window.refreshes),0,'Do not replace an inline draft');
    await page.getByRole('button',{name:'Outside',exact:true}).click();
    await page.waitForFunction(()=>window.refreshes===1);
    assert.equal(await page.getByLabel('Inline draft').inputValue(),'Keep my draft');
    await page.evaluate(()=>document.querySelector('#editor').showModal());
    await page.evaluate(()=>{window.day=31;window.dispatchEvent(new Event('focus'));});
    assert.equal(await page.evaluate(()=>window.refreshes),1,'Wait for an open editor');
    await page.getByRole('button',{name:'Close editor'}).click();
    await page.waitForFunction(()=>window.refreshes===2);
    assert.equal(await page.getByLabel('Modal draft').inputValue(),'Keep this too');
    await page.evaluate(()=>{document.body.classList.add('access-locked');window.day=32;window.monitor.check();});
    assert.equal(await page.evaluate(()=>window.refreshes),2,'Wait for verified access');
    await page.evaluate(()=>document.body.classList.remove('access-locked'));
    await page.waitForFunction(()=>window.refreshes===3);
    await page.evaluate(()=>{window.monitor.check();window.monitor.check();});
    assert.equal(await page.evaluate(()=>window.refreshes),3,'Refresh once per new day');
    const citation=page.locator('#citation');
    assert.match(await citation.locator('.research-citation-metadata').innerText(),/Incomplete citation: authors and publication year/);
    assert.doesNotMatch(await page.locator('#eventCitation .research-citation-metadata').innerText(),/Incomplete|authors/);
    for(const format of ['bib','ris']){
      await citation.getByLabel('Citation format').selectOption(format);
      const download=page.waitForEvent('download');
      await citation.getByRole('button',{name:'Download citation'}).click();
      const text=await fs.readFile(await(await download).path(),'utf8');
      assert.match(await citation.locator('.research-citation-feedback').innerText(),/download started/);
      assert.ok(text.includes('Undated lab paper'));
      assert.doesNotMatch(text,/author\s*=|year\s*=|AU  -|PY  -/,'Never invent missing authors or years');
    }
    for(const width of [320,390,1440])for(const dark of [false,true]){
      await page.setViewportSize({width,height:844});
      await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
      assert.equal(await citation.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    }
    console.log('PASS midnight/resume refresh, preserved inline/modal drafts, sign-in gating, no duplicate refresh, honest citation metadata and exports at three widths in both themes');
  }finally{await browser?.close();server.kill();}
})().catch(error=>{console.error(error);process.exitCode=1;});
