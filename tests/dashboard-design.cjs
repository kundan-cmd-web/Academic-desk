const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
module.exports=async function dashboardDesign(page,records,measureContrast){
  const dates=await page.evaluate(()=>{const d=new Date();return[1,2].map(n=>{const next=new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);return[next.getFullYear(),String(next.getMonth()+1).padStart(2,'0'),String(next.getDate()).padStart(2,'0')].join('-')})});
  records.labEvents.designCheck={title:'Design check: conference with abstract and paper deadlines',type:'Conference',authorId:'owner',createdAt:123,date:'2027-12-20',deadlines:[
    {id:'design-abstract',type:'Abstract submission',date:dates[0],status:'Pending'},
    {id:'design-paper',type:'Full paper submission',date:dates[1],status:'Pending'}]};
  await page.evaluate(()=>dispatchEvent(new Event('labEvents')));
  for(const width of [320,390,1024,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});await page.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click()},theme);
    const paper=page.locator('[data-lab-filter=paper]');await paper.focus();
    await page.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await paper.evaluate(element=>document.activeElement===element),true,'Category focus survives live refresh');
    await page.keyboard.press('Enter');
    await page.locator('[data-lab-filter=paper][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('.lab-metrics [aria-pressed=true]').count(),1);
    await page.locator('[data-lab-filter=paper] .metric-selection').getByText('Selected',{exact:true}).waitFor();
    await page.locator('#lab-overview-title').getByText('Paper submissions',{exact:true}).waitFor();
    assert.equal(await page.locator('.dashboard-result-count').innerText(),'1 event');
    assert.equal(await page.locator('#lab-overview-results [data-lab-record=designCheck]').count(),1);
    const key=page.locator('.dashboard-deadline-key');
    if(await key.getAttribute('open')===null){await key.locator('summary').focus();await page.keyboard.press('Enter');}
    await page.locator('.dashboard-deadline-key[open]').waitFor();
    assert.equal(await key.locator('li').count(),6);
    await key.getByText('Deadline passed',{exact:true}).waitFor();
    await key.getByText('Due today to 3 days',{exact:true}).waitFor();
    assert.equal(await page.locator('.lab-metrics .metric-icon svg[aria-hidden=true]').count(),8);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Dashboard fit '+width+' '+theme);
    const cardsFit=await page.locator('.lab-metrics .lab-filter').evaluateAll(cards=>cards.every(card=>{
      const title=card.querySelector('.metric-heading'),number=card.querySelector('strong'),t=title.getBoundingClientRect(),n=number.getBoundingClientRect();
      return card.scrollWidth<=card.clientWidth+1&&title.scrollWidth<=title.clientWidth+1&&t.bottom<=n.top+1;
    }));assert.ok(cardsFit,'Card wrapping/number hierarchy '+width+' '+theme);
    const contrast=await measureContrast('.lab-metrics .metric-heading>span:last-child,.lab-metrics small,.lab-metrics .metric-selection,.dashboard-result-count,.dashboard-deadline-key li,.dashboard-deadline-key summary');
    assert.ok(contrast.length>=32&&Math.min(...contrast)>=4.5,'Dashboard text contrast '+width+' '+theme+' '+Math.min(...contrast));
    if(width===390||width===1440)await page.screenshot({path:path.join(os.tmpdir(),'trog-dashboard-design-'+width+'-'+theme+'.png'),fullPage:true});
  }
  await page.locator('.calendar-workflow-filters summary').click();
  await page.locator('[data-calendar-member=owner]').click();
  await page.locator('.dashboard-filter-context').getByText('Filtered by Test owner',{exact:true}).waitFor();
  await page.locator('[data-calendar-member=""]').click();
  delete records.labEvents.designCheck;await page.evaluate(()=>dispatchEvent(new Event('labEvents')));
  await page.locator('[data-lab-filter=paper]').click();
  await page.locator('.dashboard-result-count').getByText('0 events',{exact:true}).waitFor();
  await page.locator('.lab-overview-list .empty').getByText(/Choose another category/).waitFor();
  await page.locator('[data-calendar-filter=all]').click();
  const filters=page.locator('.calendar-workflow-filters');
  if(await filters.getAttribute('open')!==null)await filters.locator('summary').click();
  console.log('PASS dashboard category hierarchy, selected state, contextual counts, accessible colour key, empty guidance and contrast at four widths in both themes');
};
