const assert=require('node:assert/strict'),fs=require('node:fs/promises');
module.exports=async function labCitationChecks(owner,member,records){
  for(const uid of ['owner','member'])records.labUpdates['citation-'+uid]={
    kind:'manuscript',title:'Citation paper by '+uid,authorId:uid,coauthorIds:[uid==='owner'?'member':'owner'],
    workflowType:'Journal Paper',submissionStep:'Publication',stage:'Journal Paper Published',
    eventTitle:'Example Lab Journal',publicationYear:2025,doi:'10.0000/lab-'+uid,updatedAt:Date.now(),
  };
  records.labEvents.citationConference={title:'Citation conference event',type:'Conference',organizer:'Test Institute',
    date:'2028-06-12',authorId:'owner',createdAt:Date.now(),website:'https://conference.example/'};
  for(const page of [owner,member]){
    await page.evaluate(()=>{dispatchEvent(new Event('labUpdates'));dispatchEvent(new Event('labEvents'));});
    await page.locator('#nav a[href="#members"]').click();
    await page.locator('[data-profile-uid="owner"]').click();
    await page.getByRole('button',{name:'Citation paper by owner',exact:true}).click();
    const details=page.getByRole('dialog',{name:'Manuscript details',exact:true});
    await details.getByLabel('Citation format').selectOption('bib');
    const pending=page.waitForEvent('download');
    await details.getByRole('button',{name:'Download citation',exact:true}).click();
    const download=await pending,text=await fs.readFile(await download.path(),'utf8');
    assert.ok(download.suggestedFilename().endsWith('.bib'));
    for(const value of ['Citation paper by owner','Test owner','Test member','Example Lab Journal','2025','10.0000/lab-owner'])assert.ok(text.includes(value));
    assert.match(text,/@article/);
    await details.getByRole('button',{name:'Close manuscript',exact:true}).click();
    await page.locator('#nav a[href="#events"]').click();
    await page.locator('#globalSearch').fill('Citation conference event');
    await page.locator('#eventRows .shared-event-open').click();
    const event=page.locator('#detailDialog');
    await event.getByLabel('Citation format').selectOption('ris');
    const conferenceDownload=page.waitForEvent('download');
    await event.getByRole('button',{name:'Download citation',exact:true}).click();
    const conference=await conferenceDownload,reference=await fs.readFile(await conference.path(),'utf8');
    assert.ok(reference.includes('Citation conference event'));
    assert.ok(reference.includes('Test Institute'));
    assert.ok(reference.includes('PY  - 2028'));
    assert.doesNotMatch(reference,/AU  - Test owner|AU  - Test member/,'An event uploader is not a paper author');
    await page.keyboard.press('Escape');
    await page.locator('#globalSearch').fill('');
    await page.locator('#nav a[href="#lab"]').click();
  }
  console.log('PASS lab member and administrator citation downloads for shared papers and conferences without inventing authors');
};
