const assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os');
module.exports=async function academicSearchChecks(owner,member,records){
  let requests=0;
  await owner.context().route('https://api.crossref.org/**',async route=>{
    requests++;
    const url=new URL(route.request().url());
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
    await page.getByRole('button',{name:'Research search',exact:true}).waitFor();
  }
  const hash=await owner.evaluate(()=>location.hash),tabs=owner.context().pages().length;
  await owner.getByRole('button',{name:'Research search',exact:true}).click();
  const panel=owner.getByRole('complementary',{name:'Research search',exact:true});
  await panel.getByLabel('Research topic, title, author or DOI').fill('urban resilience');
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText('10 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Urban flood resilience 0',exact:true}).click();
  await panel.getByText('A verified abstract about urban resilience.',{exact:true}).waitFor();
  assert.equal(await owner.evaluate(()=>window.researchInjected),undefined);
  assert.equal(await owner.evaluate(()=>location.hash),hash,'Research opens beside the current page');
  assert.equal(owner.context().pages().length,tabs,'Research stays in one tab');
  await panel.getByRole('button',{name:'Back to results',exact:true}).click();
  await panel.getByRole('button',{name:'Show more papers',exact:true}).click();
  await panel.getByRole('status').getByText('11 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  assert.equal(await panel.locator('.academic-search-card').count(),11);
  const previousRequests=requests;
  await panel.getByRole('button',{name:'Search',exact:true}).click();
  await panel.getByRole('status').getByText('10 results for “urban resilience” · Crossref.',{exact:true}).waitFor();
  assert.equal(requests,previousRequests,'Repeated searches use the recent memory cache');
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
  for(const width of [1024,390]){
    await owner.setViewportSize({width,height:900});
    await owner.getByRole('button',{name:'Research search',exact:true}).waitFor({state:'hidden'});
    await panel.waitFor({state:'hidden'});
  }
  await owner.setViewportSize({width:1440,height:900});
  await owner.getByRole('button',{name:'Research search',exact:true}).click();
  await panel.getByRole('button',{name:'Close research search',exact:true}).click();
  assert.equal(await owner.locator('#academicSearchToggle').getAttribute('aria-expanded'),'false');
  console.log('PASS desktop academic search, inline abstracts, pagination, cache, offline saved work, errors, theme fit and mobile exclusion');
};
