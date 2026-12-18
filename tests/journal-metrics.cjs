const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {chromium} = require('playwright');

const port = 4804;
const origin = 'http://127.0.0.1:'+port;
const root = 'projects/academic-desk-lab-workspace/databases/(default)/documents/';
const source = 'https://www.scopus.com/sourceid/12345';
const publisher = 'https://example.org/journals/test';
const scopusMirror = 'https://researchjournalrank.com/journal/journal-a';
const year = String(new Date().getFullYear()-1);
const previousYear = String(Number(year)-1);
const evidence = (value,url=source,category) => ({value,source:url,year,...(category?{category}:{})});
const record = (name,old='6.5') => ({name,publisher:'Example Press',url:publisher,indexing:'ESCI, DOAJ',
  speedReview:{url:publisher,checkedAt:'2026-12-18',notReported:['acceptancePercent'],notes:[
    {kind:'Reviewer target',text:'Reviewers have two weeks.',period:'Undated guidance',url:publisher},
  ]},
  citeScore:old,impactFactor:'4.0',note:'Keep this note',review:'Keep index review',
  sources:{citeScore:{url:source,year:previousYear},
    impactFactor:{url:publisher,year,note:'JCR record (ISSN 1234-5678).'}}});
const snapshot = (collection,id,kind,journals,extra={}) => ({
  name:root+collection+'/'+id,updateTime:'2026-12-18T00:00:00Z',
  fields:{kind:{stringValue:kind},contents:{stringValue:JSON.stringify({schemaVersion:1,journals})},
    ...Object.fromEntries(Object.entries(extra).map(([name,value])=>[name,{stringValue:value}]))},
});
const workbook = snapshot('sharedJournalLists','lab','workbook',[record('Journal A'),record('Journal B')],{label:'Lab list'});
const addition = snapshot('sharedJournalLists','addition','addition',[record('Journal C')]);
const apc = snapshot('sharedJournalLists','apc-support','apc-support',[record('APC directory only')]);
const personal = snapshot('privateJournalLists','member','private',[{...record('Journal A'),publisher:'Example Journals'}],{ownerUid:'user'});

async function setup(browser,{admin,width,dark=false,conflict=false}) {
  const context = await browser.newContext({viewport:{width,height:840},serviceWorkers:'block'});
  const page = await context.newPage();
  const failures = [];
  const writes = [];
  const requests = [];
  page.on('pageerror',error=>failures.push(error.message));
  await context.route(origin+'/test',route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
    <link rel="stylesheet" href="/styles.css"><body class="${dark?'dark':''}"><main id="view"></main>
    <script type="module">
    import {createJournalDirectory} from '/journal-directory.js';
    const view=document.querySelector('#view');
    const identity=()=>({user:{uid:'user',getIdToken:async()=> 'test'},profileId:'member',admin:${admin}});
    const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
    createJournalDirectory({view,isOpen:()=>true,identity,esc,webLink:value=>value,getKey:async()=> 'test'}).render();
    </script>`}));
  let savedWorkbook = workbook;
  let savedPersonal = personal;
  const privateRevision = dark ? '2026-12-18T00:30:00Z' : personal.updateTime;
  await context.route('https://firestore.googleapis.com/**',async route=>{
    const url = route.request().url();
    if (url.endsWith(':commit')) {
      writes.push(route.request().postDataJSON().writes);
      if (conflict) return route.fulfill({status:409,json:{}});
      for (const entry of writes.at(-1)) {
        const current = entry.update.name===workbook.name ? savedWorkbook : savedPersonal;
        Object.assign(entry.update,{fields:{...current.fields,...entry.update.fields},updateTime:'2026-12-18T01:00:00Z'});
        if (entry.update.name===workbook.name) savedWorkbook=entry.update;
        else savedPersonal=entry.update;
      }
      return route.fulfill({json:{}});
    }
    if (url.includes('/sharedJournalLists?')) return route.fulfill({json:{documents:[savedWorkbook,addition,apc]}});
    if (url.includes('/privateJournalLists/member?') && route.request().method()==='PATCH') {
      savedPersonal = {...savedPersonal,updateTime:privateRevision,fields:{...savedPersonal.fields,...route.request().postDataJSON().fields}};
      return route.fulfill({json:savedPersonal});
    }
    if (url.endsWith('/privateJournalLists/member')) return route.fulfill({json:savedPersonal});
    return route.abort();
  });
  await context.route('https://generativelanguage.googleapis.com/**',async route=>{
    const {input,tools,store} = route.request().postDataJSON();
    assert.deepEqual(tools,[{type:'url_context'}]);
    assert.equal(store,false);
    const targets = JSON.parse(input.split('\n')[1]);
    requests.push(targets.map(row=>row.name));
    if (targets.length>1 || targets[0].name==='Journal C') return route.fulfill({status:503,json:{}});
    const target = targets[0];
    const jcrProfile = 'https://journalcompass.com/en/journals/journal-b-12345678.html';
    if (target.name==='Journal B') assert.ok(target.urls.includes(jcrProfile));
    const results = [{id:target.id,journal:target.name,metrics:{
      citeScore:evidence('8.8'),
      impactFactor:{...evidence('6.5',publisher),year:previousYear}, // too old
      quartile:evidence('Q1',source,'Urban Studies'),
      wosQuartile:evidence('Q3',target.name==='Journal A' ? scopusMirror :
        target.name==='Journal B' ? jcrProfile : 'https://clarivate.com/unretrieved','Planning'),
      scopusIndexing:evidence('Scopus'),
      wosIndexing:evidence('SSCI',publisher),
      firstDecisionDays:{value:'7',source:publisher,statistic:'Median'},
      acceptancePercent:{value:'105',source:publisher},
      acceptanceToPublicationDays:{value:'9',source:scopusMirror},
    }}];
    return route.fulfill({json:{steps:[
      {type:'url_context_result',result:[{status:'success',url:source},{status:'success',url:publisher},
        {status:'success',url:scopusMirror},{status:'success',url:jcrProfile}]},
      {type:'model_output',content:[{type:'text',text:JSON.stringify({results})}]},
    ]}});
  });
  await page.goto(origin+'/test');
  if (dark) {
    await page.getByRole('button',{name:'Add from website'}).click();
    const add = page.getByRole('dialog',{name:'Add journal from website'});
    await add.getByLabel('Journal name').fill('Journal D');
    await add.getByRole('button',{name:'Save journal'}).click();
    await page.getByRole('button',{name:'Journal D',exact:true}).waitFor();
  }
  const refresh = page.getByRole('button',{name:'Refresh journal metrics'});
  await refresh.click();
  const dialog = page.getByRole('dialog',{name:'Refresh journal metrics'});
  const count = dark ? 4 : 3;
  await dialog.getByRole('button',{name:`Check ${count} journals`}).click();
  await dialog.getByText(`${count} of ${count} journals attempted.`,{exact:false}).waitFor();
  assert.match(await dialog.locator('[data-metrics-status]').innerText(),/returned source evidence/);
  const incomplete = dialog.locator('.journal-refresh-entry').filter({hasText:'journals with missing evidence or checks'});
  assert.equal(await incomplete.getByText('Journal C',{exact:true}).count(),1);
  assert.ok(requests.some(batch=>batch.length===1&&batch[0]==='Journal B'));
  assert.ok(requests.every(batch=>!batch.includes('APC directory only')));
  if (dark) assert.ok(requests.some(batch=>batch.includes('Journal D')));
  const entry = dialog.locator('details').filter({hasText:/^Journal A ·/});
  await entry.locator('summary').click();
  assert.ok((await entry.innerText()).includes(year+' · Urban Studies'));
  assert.ok(await entry.getByRole('link',{name:'Source'}).count());
  assert.doesNotMatch(await entry.innerText(),/Web of Science quartile|Journal Impact Factor/);
  assert.ok(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  await dialog.getByText('Evidence by field',{exact:true}).click();
  await dialog.getByText(/live · \d+ saved source records ·/).first().waitFor();
  await dialog.getByText('All journal sources and reporting years',{exact:true}).click();
  const sourceReport=dialog.locator('.journal-refresh-entry').filter({hasText:'All journal sources and reporting years'});
  const journalReport=sourceReport.locator('details').filter({hasText:/^Journal A/});
  await journalReport.getByText('Journal A',{exact:true}).click();
  await journalReport.getByText(`4.0 · ${year} · Saved`,{exact:false}).waitFor();
  if (admin) assert.equal(await entry.locator('input:disabled').count(),0);
  else assert.equal(await entry.locator('input:disabled').count(),5);
  const save = dialog.getByRole('button',{name:'Save selected updates'});
  if (dark) {
    await context.setOffline(true);
    await dialog.locator('[data-metrics-save]:disabled').waitFor();
    await context.setOffline(false);
  }
  await save.click();
  if (conflict) {
    await dialog.getByText(/A journal list changed/).waitFor();
    assert.equal(savedWorkbook,workbook);
  } else {
    await page.getByText('Selected journal metrics saved.',{exact:true}).waitFor();
    assert.equal(writes.length,1);
    assert.equal(writes[0].length,admin?2:1);
    const saved = JSON.parse(savedPersonal.fields.contents.stringValue).journals[0];
    assert.equal(saved.citeScore,'8.8');
    assert.equal(saved.impactFactor,'4.0');
    assert.match(saved.indexing,/DOAJ/);
    assert.equal(saved.review,'Keep index review');
    assert.equal(saved.sources.quartile.year,year);
    assert.equal(saved.sources.citeScore.url,source);
    assert.equal(saved.firstDecisionDays,'7');
    assert.equal(saved.sources.firstDecisionDays.statistic,'Median');
    assert.equal(saved.acceptancePercent,undefined);
    assert.equal(saved.acceptanceToPublicationDays,undefined);
    if (admin) {
      const shared = JSON.parse(savedWorkbook.fields.contents.stringValue).journals.find(journal=>journal.name==='Journal B');
      assert.equal(shared.wosQuartile,'Q3');
      assert.equal(shared.sources.wosQuartile.year,year);
    }
    await page.getByRole('button',{name:'Journal A',exact:true}).click();
    const details = page.getByRole('dialog',{name:'Journal A'});
    await details.getByText('8.8 · '+year,{exact:false}).waitFor();
    await details.locator('.journal-speed-detail dd').filter({hasText:/^7 days/}).getByRole('link',{name:'Publisher source'}).waitFor();
    await details.locator('.journal-speed-detail dd').filter({hasText:/^Not reported/}).waitFor();
    assert.ok(await details.locator('.journal-speed-detail dd').filter({hasText:/^Could not verify/}).count());
    await details.getByText('Reviewers have two weeks.',{exact:false}).waitFor();
    assert.match(await details.innerText(),/Scopus indexing|Web of Science indexing/);
    assert.deepEqual(writes[0].find(entry=>entry.update.name===personal.name).currentDocument,{updateTime:privateRevision});
  }
  assert.deepEqual(failures,[]);
  await context.close();
}

async function checkGeminiPacing(browser) {
  const context = await browser.newContext({serviceWorkers:'block'});
  try {
    await context.route(origin+'/pacing',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Gemini pacing test</title>'}));
    const arrivals=[];
    await context.route('https://generativelanguage.googleapis.com/**',route=>{
      arrivals.push(Date.now());
      return route.fulfill({json:{outputs:[{type:'text',text:'{"results":[]}'}]}});
    });
    const tabs = await Promise.all([context.newPage(),context.newPage()]);
    await Promise.all(tabs.map(tab=>tab.goto(origin+'/pacing')));
    await tabs[0].evaluate(()=>localStorage.setItem('trog-gemini-request-times',JSON.stringify(Array(11).fill(Date.now()-58_500))));
    await Promise.all(tabs.map(tab=>tab.evaluate(async()=>{
      const {requestGeminiJournalMetrics}=await import('/image-event-scan.js');
      await requestGeminiJournalMetrics([{name:'A',website:'https://example.org',sources:[]}],'test');
    })));
    assert.equal(arrivals.length,2);
    assert.ok(arrivals[1]-arrivals[0]>=750,'The second tab must wait for the shared request window');
  } finally {
    await context.close();
  }
}

async function checkCfpRecovery(browser) {
  const context = await browser.newContext({serviceWorkers:'block'});
  try {
    await context.route(origin+'/cfp-recovery',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>CFP test</title>'}));
    const requests = [];
    const official = 'https://www.sciencedirect.com/journal/cities/about/call-for-papers';
    const springer = 'https://link.springer.com/journal/11252';
    const call = 'https://www.sciencedirect.com/special-issue/123/example';
    await context.route('https://generativelanguage.googleapis.com/**',route=>{
      const pages=JSON.parse(route.request().postDataJSON().input.split('\n')[1]);
      requests.push(pages.map(page=>page.url));
      const results=pages.filter(page=>!page.url.endsWith('/collections')).map(({id,url})=>({
        id,readUrl:url.startsWith(call)?call+'?utm_source=newsletter':url,callsPage:url===official?official+'?via=ihub':'',
        calls:url===official || url.startsWith(call) ? [{title:'Example call',url:call+'?dgcid=campaign',evidenceUrl:url.split('?')[0]+'?via=ihub',
          deadline:'2199-12-30',openWithoutDate:false}] : [],
      }));
      const retrieved=pages.filter(page=>!page.url.endsWith('/collections')).map(page=>({
        retrieved_url:page.url.split('?')[0],status:'success',
      }));
      return route.fulfill({json:{steps:[{type:'url_context_result',result:retrieved},
        {type:'model_output',content:[{type:'text',text:JSON.stringify({results})}]}]}});
    });
    const page=await context.newPage();
    await page.goto(origin+'/cfp-recovery');
    const result=await page.evaluate(async springer=>{
      const {requestGeminiJournalCalls}=await import('/image-event-scan.js');
      return requestGeminiJournalCalls([
        {name:'Cities',url:'https://www.journals.elsevier.com/cities'},
        {name:'Urban Ecosystems',url:springer},
      ],'test','2026-12-18',undefined,false,undefined,true);
    },springer);
    assert.deepEqual(requests,[[official,springer+'/collections'],[springer],[call+'?dgcid=campaign']]);
    assert.deepEqual(result.map(row=>[row.checked,row.calls.length]),[[true,1],[true,0]]);
  } finally {
    await context.close();
  }
}

(async()=>{
  const server = spawn(process.execPath,['dev-server.mjs'],{env:{...process.env,PORT:String(port)},windowsHide:true});
  let browser;
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Journal test server failed to start');})]);
    browser = await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined});
    await setup(browser,{admin:true,width:1440});
    await setup(browser,{admin:false,width:390,dark:true});
    await setup(browser,{admin:true,width:390,conflict:true});
    await checkGeminiPacing(browser);
    await checkCfpRecovery(browser);
    console.log('PASS journal metrics review, permissions, evidence, conflict protection, Gemini pacing, and CFP publisher fallback');
  } finally {
    await browser?.close();
    server.kill();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
