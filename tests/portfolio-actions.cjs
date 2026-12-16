const assert=require('node:assert/strict');
module.exports=async function portfolioActions(owner,member,records){
  const entry=Object.entries(records.labUpdates).find(([,record])=>record.title==='Fieldwork fellowship');
  assert.ok(entry);const [id,original]=entry;
  const row=page=>page.locator('.member-achievements .lab-item').filter({hasText:'Fieldwork fellowship'});
  await row(owner).getByRole('button',{name:'Edit',exact:true}).click();
  let editor=owner.getByRole('dialog',{name:'Edit research update',exact:true});
  await editor.getByLabel('Entry title').fill('Fieldwork fellowship reviewed by admin');
  await editor.getByRole('button',{name:'Save changes',exact:true}).click();await editor.waitFor({state:'detached'});
  assert.equal(records.labUpdates[id].title,'Fieldwork fellowship reviewed by admin');
  assert.equal(records.labUpdates[id].authorId,original.authorId);
  await member.locator('#nav a[href="#members"]').click();await member.locator('[data-profile-uid="member"]').click();
  await row(member).getByRole('button',{name:'Edit',exact:true}).click();
  editor=member.getByRole('dialog',{name:'Edit research update',exact:true});
  await editor.getByLabel('Entry title').fill('Fieldwork fellowship');
  await editor.getByLabel('Progress and next steps').fill('Updated from the academic portfolio.');
  await editor.getByRole('button',{name:'Save changes',exact:true}).click();await editor.waitFor({state:'detached'});
  assert.equal(records.labUpdates[id].description,'Updated from the academic portfolio.');
  await row(member).getByRole('button',{name:'Move to Bin',exact:true}).click();
  await row(member).waitFor({state:'detached'});await row(owner).waitFor({state:'detached'});
  assert.ok(records.labUpdates[id].bin);
  await member.locator('#nav a[href="#bin"]').click();
  await member.locator('#sharedBin .lab-item').filter({hasText:'Fieldwork fellowship'}).getByRole('button',{name:'Restore',exact:true}).click();
  await member.locator('#sharedBin .lab-item').filter({hasText:'Fieldwork fellowship'}).waitFor({state:'detached'});
  assert.equal(records.labUpdates[id].bin,undefined);
  await member.locator('#nav a[href="#members"]').click();await member.locator('[data-profile-uid="member"]').click();
  await row(member).waitFor();await row(owner).waitFor();
  for(const page of [owner,member])for(const width of [320,390,1024,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});
    await page.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
    const layout=await page.locator('.member-work-columns').evaluate(element=>{
      const a=element.querySelector('.member-achievements').getBoundingClientRect(),b=element.querySelector('.member-profile-manuscripts').getBoundingClientRect();
      const leftHeading=element.querySelector('.member-achievements h3').getBoundingClientRect(),rightHeading=element.querySelector('.member-profile-manuscripts h3').getBoundingClientRect();
      return {side:b.left>=a.right-1&&Math.abs(a.top-b.top)<2&&Math.abs(leftHeading.top-rightHeading.top)<2,stack:b.top>=a.bottom-1,fits:element.scrollWidth<=element.clientWidth+1,headingGap:leftHeading.top-rightHeading.top,panelGap:a.top-b.top};
    });
    assert.ok(width>=1200?layout.side:layout.stack,'Portfolio layout at '+width+' '+theme+' '+JSON.stringify(layout));
    assert.ok(layout.fits);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(width===1440)assert.ok(await page.locator('.member-work-columns :is(.lab-item,.pipeline-row):has(>.actions)').evaluateAll(rows=>rows.every(row=>{
      const text=row.firstElementChild.getBoundingClientRect(),actions=row.querySelector('.actions').getBoundingClientRect();return actions.left>=text.right-1&&text.width>=200;
    })),'Desktop portfolio actions remain beside readable text');
    if(page===owner&&(width===390||width===1440))await page.locator('.member-work-columns').screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-portfolio-columns-'+width+'-'+theme+'.png')});
  }
  records.labUpdates.portfolioProtected={title:'Portfolio author-only activity',stage:'Research in Progress',authorId:'owner',createdAt:1};
  await Promise.all([owner,member].map(page=>page.evaluate(()=>dispatchEvent(new Event('labUpdates')))));
  await member.locator('[data-profile-uid="owner"]').click();
  const protectedRow=member.locator('.member-achievements .lab-item').filter({hasText:'Portfolio author-only activity'});
  await protectedRow.waitFor();assert.equal(await protectedRow.getByRole('button',{name:'Edit',exact:true}).count(),0);assert.equal(await protectedRow.getByRole('button',{name:'Move to Bin',exact:true}).count(),0);
  delete records.labUpdates.portfolioProtected;await Promise.all([owner,member].map(page=>page.evaluate(()=>dispatchEvent(new Event('labUpdates')))));
  await member.locator('[data-profile-uid="member"]').click();
  await owner.setViewportSize({width:1440,height:900});await member.setViewportSize({width:1440,height:900});
  console.log('PASS portfolio activity edits by administrator and author, shared Bin removal and recovery without duplicate records');
};
