const assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os');
const fs=require('node:fs/promises');
module.exports=async function academicSearchChecks(owner,member,records){
  let requests=0,lookups=0;
  const live=process.env.TROG_LIVE_READER_TEST==='1';
  const stream='BT /F1 18 Tf 40 720 Td (TROG Desk open-access reader verification) Tj ET\n';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf='%PDF-1.4\n',offsets=[0];
  for(const [index,object]of objects.entries()){offsets.push(Buffer.byteLength(pdf));pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';}
  const xref=Buffer.byteLength(pdf);
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  await owner.context().route('https://open-copy.example/**',route=>route.fulfill({headers:{'content-type':'application/pdf'},body:Buffer.from(pdf)}));
  await owner.context().route('https://open-article.example/**',route=>route.fulfill({headers:{'content-type':'text/html'},body:'<h1>Open-access article in the panel</h1><p>Verified test article.</p>'}));
  await owner.context().route('https://api.openalex.org/**',async route=>{
    const doi=decodeURIComponent(new URL(route.request().url()).pathname.slice('/works/'.length));
    if(live&&doi.toLowerCase()==='https://doi.org/10.18653/v1/n19-1423'){await route.continue();return;}
    lookups++;
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{
      doi,best_oa_location:{is_oa:true,pdf_url:'https://open-copy.example/paper.pdf',source:{display_name:'Open Repository'},license:'cc-by',version:'publishedVersion'},
      locations:[
        {is_oa:true,pdf_url:'https://open-copy.example/paper.pdf'},
        {is_oa:true,landing_page_url:'https://open-article.example/paper',license:'cc-by'},
        {is_oa:false,pdf_url:'https://closed-copy.example/paper.pdf'},
        {is_oa:true,pdf_url:'javascript:alert(1)'},
      ],
    }});
  });
  if(live)await owner.context().route('https://arxiv.org/pdf/1810.04805*',route=>route.continue());
  await owner.context().route('https://api.crossref.org/**',async route=>{
    requests++;
    const url=new URL(route.request().url());
    if(url.searchParams.get('query.bibliographic')==='delayed search'){
      await new Promise(resolve=>setTimeout(resolve,250));
      await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{message:{'total-results':1,items:[{DOI:'10.0000/outdated',title:['Outdated response']}]}}}).catch(()=>{});
      return;
    }
    if(live&&decodeURIComponent(url.pathname).toLowerCase()==='/works/10.18653/v1/n19-1423'){await route.continue();return;}
    if(url.searchParams.get('query.bibliographic')==='rate limit'){
      await route.fulfill({status:429,headers:{'access-control-allow-origin':'*'},body:'Busy'});return;
    }
    const offset=Number(url.searchParams.get('offset')||0);
    await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{message:{'total-results':11,
      items:Array.from({length:offset?1:10},(_,index)=>({
        DOI:'10.0000/research-'+(offset+index),title:['Urban flood resilience '+(offset+index)],
        author:[{given:'Test',family:'Researcher'}],published:{'date-parts':[[2026]]},
        'container-title':['Research Journal'],type:'journal-article',
        abstract:'<jats:p>A verified abstract about urban resilience.</jats:p><img src="bad" onerror="window.researchInjected=true">',
      })),
    }}});
  });
  for(const page of [owner,member]){
    await page.setViewportSize({width:1440,height:900});
    await page.locator('#nav a[href="#lab"]').click();
    await page.getByRole('button',{name:'Search Article',exact:true}).waitFor();
  }
  const hash=await owner.evaluate(()=>location.hash),tabs=owner.context().pages().length;
  await owner.getByRole('button',{name:'Search Article',exact:true}).click();
  const panel=owner.locator('#academicSearchPanel');
  await panel.getByLabel('Research topic, title, author or DOI').fill('urban resilience');
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText('10 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Urban flood resilience 0',exact:true}).click();
  await panel.getByText('A verified abstract about urban resilience.',{exact:true}).waitFor();
  assert.equal(await owner.evaluate(()=>window.researchInjected),undefined);
  assert.equal(await owner.evaluate(()=>location.hash),hash,'Research opens beside the current page');
  assert.equal(owner.context().pages().length,tabs,'Research stays in one tab');
  for(const [format,marker]of [['bib','@article'],['ris','TY  - JOUR'],['text','Urban flood resilience 0']]){
    await panel.getByLabel('Citation format').selectOption(format);
    const pending=owner.waitForEvent('download');
    await panel.getByRole('button',{name:'Download citation',exact:true}).click();
    const download=await pending,text=await fs.readFile(await download.path(),'utf8');
    assert.ok(download.suggestedFilename().endsWith('.'+(format==='text'?'txt':format)));
    assert.ok(text.includes(marker));
    assert.ok(text.includes('10.0000/research-0'));
  }
  const pdfResponse=owner.waitForResponse(response=>response.url()==='https://open-copy.example/paper.pdf');
  await panel.getByRole('button',{name:'Find open-access copy',exact:true}).click();
  assert.equal((await pdfResponse).headers()['content-type'],'application/pdf');
  const frame=panel.locator('.academic-document-frame');
  assert.equal(await frame.getAttribute('sandbox'),null,'Native Chrome PDF viewer receives a PDF frame');
  const readerCitation=owner.waitForEvent('download');
  await panel.getByRole('button',{name:'Download citation',exact:true}).click();
  assert.ok((await readerCitation).suggestedFilename().endsWith('.bib'));
  assert.match(await frame.getAttribute('src'),/^https:\/\/open-copy.example\/paper.pdf#view=FitH$/);
  assert.equal(await panel.getByLabel('Available copy').locator('option').count(),2,'Closed, unsafe and duplicate locations are omitted');
  await panel.getByRole('button',{name:'Widen reader'}).click();
  assert.ok(await panel.evaluate(element=>element.clientWidth>500));
  await panel.getByRole('button',{name:'Compact reader'}).click();
  await panel.getByLabel('Available copy').selectOption('1');
  await panel.frameLocator('.academic-document-frame').getByRole('heading',{name:'Open-access article in the panel'}).waitFor();
  assert.equal(await frame.getAttribute('sandbox'),'allow-scripts allow-same-origin');
  assert.equal(owner.context().pages().length,tabs);
  await panel.getByRole('button',{name:'Back to paper details'}).click();
  assert.equal(await frame.count(),0,'Returning from the reader releases its frame');
  await panel.getByRole('button',{name:'Find open-access copy',exact:true}).click();
  await panel.getByRole('button',{name:'Back to paper details'}).waitFor();
  assert.equal(lookups,1,'Opening the same DOI again reuses its open-access lookup');
  await panel.getByRole('button',{name:'Back to paper details'}).click();
  await panel.getByRole('button',{name:'Back to results',exact:true}).click();
  await panel.getByRole('button',{name:'Show more papers',exact:true}).click();
  await panel.getByRole('status').getByText('11 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  assert.equal(await panel.locator('.academic-search-card').count(),11);
  const previousRequests=requests;
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText('10 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  assert.equal(requests,previousRequests,'Repeated searches use the recent memory cache');
  await panel.getByLabel('Research topic, title, author or DOI').fill('delayed search');
  const delayed=owner.waitForRequest(request=>request.url().includes('query.bibliographic=delayed+search'));
  await panel.getByRole('button',{name:'Search',exact:true}).click();await delayed;
  await panel.getByLabel('Research topic, title, author or DOI').fill('replacement query');
  await panel.getByRole('status').getByText('Search text changed. Press Search to use the new text.',{exact:true}).waitFor();
  await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(await panel.getByRole('button',{name:'Outdated response',exact:true}).count(),0);
  assert.equal(await panel.getByRole('button',{name:'Search',exact:true}).isEnabled(),true);
  for(const width of [1100,1366,1920])for(const theme of ['light','dark']){
    await owner.setViewportSize({width,height:900});
    await owner.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
    assert.ok(await panel.evaluate(element=>element.scrollWidth<=element.clientWidth+1),'Research panel fits '+width+' '+theme);
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Workspace fits with research panel '+width+' '+theme);
    if(width===1366)await owner.screenshot({path:path.join(os.tmpdir(),'trog-desktop-research-'+theme+'.png')});
  }
  await panel.getByLabel('Research topic, title, author or DOI').fill('rate limit');
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText(/Crossref is busy/).waitFor();
  if(live){
    await panel.getByLabel('Research topic, title, author or DOI').fill('10.18653/v1/N19-1423');
    await panel.getByRole('button',{name:'Search',exact:true}).click();
    const liveTitle=panel.getByRole('button',{name:/BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding/i});
    await liveTitle.waitFor({timeout:25000});await liveTitle.click();
    const livePdf=owner.waitForResponse(response=>response.url().startsWith('https://arxiv.org/pdf/1810.04805')&&response.headers()['content-type']?.includes('application/pdf'),{timeout:30000});
    await panel.getByRole('button',{name:'Find open-access copy',exact:true}).click();
    const copies=panel.getByLabel('Available copy');
    await copies.waitFor({timeout:25000});
    const value=await copies.locator('option').evaluateAll(options=>options.find(option=>option.title.startsWith('https://arxiv.org/pdf/1810.04805'))?.value);
    assert.ok(value,'Live open-access record includes a repository PDF');
    if(await copies.inputValue()!==value)await copies.selectOption(value);
    await livePdf;
    await panel.getByRole('button',{name:'Widen reader'}).click();
    await panel.locator('.academic-document-frame').waitFor();
    await owner.waitForTimeout(1500);
    assert.equal(owner.context().pages().length,tabs);
    await owner.screenshot({path:path.resolve(__dirname,'../.codex-attachments/ui-tools/trog-open-access-live.png')});
    await panel.getByRole('button',{name:'Back to paper details'}).click();
    console.log('PASS live Crossref DOI, OpenAlex OA locations and repository PDF loaded in the same panel');
  }
  await panel.getByLabel('Search in').selectOption('saved');
  const savedTitle=records.labEvents.workflow.title;
  await panel.getByLabel('Research topic, title, author or DOI').fill(savedTitle);
  await owner.context().setOffline(true);
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('button',{name:savedTitle,exact:true}).waitFor();
  await panel.getByLabel('Search in').selectOption('papers');
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText(/You are offline/).waitFor();
  await owner.context().setOffline(false);
  await owner.waitForFunction(()=>navigator.onLine);
  await owner.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  for(const width of [320,390,768,1024])for(const dark of [false,true]){
    await owner.setViewportSize({width,height:844});
    await owner.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
    const trigger=owner.getByRole('button',{name:'Search Article',exact:true});
    await trigger.click();
    await owner.getByRole('dialog',{name:'Search Article',exact:true}).waitFor();
    assert.equal(await owner.locator('.app-shell').evaluate(element=>element.inert),true);
    assert.equal(await panel.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    assert.equal(await panel.evaluate(element=>element.getBoundingClientRect().width<=innerWidth),true);
    assert.equal(await panel.getByLabel('Research topic, title, author or DOI').evaluate(element=>parseFloat(getComputedStyle(element).fontSize)>=16),true);
    await panel.getByLabel('Research topic, title, author or DOI').fill('urban resilience');
    await panel.getByRole('button',{name:'Search',exact:true}).click();
    await panel.getByRole('button',{name:'Urban flood resilience 0',exact:true}).click();
    await panel.getByRole('button',{name:'Find open-access copy',exact:true}).click();
    await panel.locator('.academic-document-frame').waitFor();
    assert.equal(await panel.getByRole('button',{name:'Widen reader'}).isVisible(),false);
    assert.equal(await panel.locator('.academic-document-frame').evaluate(element=>element.getBoundingClientRect().right<=innerWidth),true);
    for(const format of ['bib','ris']){
      await panel.getByLabel('Citation format').selectOption(format);
      const download=owner.waitForEvent('download');
      await panel.getByRole('button',{name:'Download citation',exact:true}).click();
      assert.ok((await download).suggestedFilename().endsWith('.'+format));
    }
    await panel.getByLabel('Available copy').selectOption('1');
    await panel.frameLocator('.academic-document-frame').getByRole('heading',{name:'Open-access article in the panel'}).waitFor();
    await panel.getByRole('button',{name:'Close Search Article',exact:true}).press('Shift+Tab');
    assert.equal(await panel.evaluate(element=>element.contains(document.activeElement)),true,'Mobile keyboard focus stays inside search');
    await owner.keyboard.press('Escape');
    await panel.waitFor({state:'hidden'});
    assert.equal(await owner.locator('.app-shell').evaluate(element=>element.inert),false);
    assert.equal(await panel.locator('iframe').count(),0,'Closing mobile search releases its reader');
    assert.equal(await trigger.evaluate(element=>element===document.activeElement),true);
  }
  await owner.setViewportSize({width:1440,height:900});
  await owner.getByRole('button',{name:'Search Article',exact:true}).click();
  await panel.getByRole('button',{name:'Close Search Article',exact:true}).click();
  assert.equal(await owner.locator('#academicSearchToggle').getAttribute('aria-expanded'),'false');
  console.log('PASS desktop and mobile article search, PDF/article readers, BibTeX/RIS downloads, keyboard focus, pagination, cache, offline saved work, errors and four mobile/tablet widths in both themes');
};
