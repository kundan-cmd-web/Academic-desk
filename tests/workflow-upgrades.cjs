const assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os');
module.exports=async function workflowUpgrades(owner,member,records){
  const pages=[owner,member];
  const notify=async collection=>Promise.all(pages.map(page=>page.evaluate(collection=>dispatchEvent(new Event(collection)),collection)));
  const dates=await owner.evaluate(()=>{const now=new Date();const day=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));return [0,-1,2,7,3,-3,4].map(n=>new Date(day.getTime()+n*86400000).toISOString().slice(0,10));});
  const [today,yesterday,later,nextWeek,threeLater,threeBefore,fourLater]=dates;
  const format=async date=>owner.evaluate(date=>new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'}).format(new Date(date+'T00:00:00')),date);
  records.labEvents.workflow={title:'Workflow coordination test',type:'Conference',authorId:'owner',createdAt:111,date:later,deadlines:[
    {id:'wf-abstract',type:'Abstract submission',date:today,status:'Pending'},
    {id:'wf-paper',type:'Full paper submission',date:today,status:'Pending'},
    {id:'wf-camera',type:'Camera-ready submission',date:today,status:'Pending'},
    {id:'wf-old',type:'Extended abstract',date:yesterday,status:'Pending'},
    {id:'wf-registration',type:'Registration',date:nextWeek,status:'Pending'}]};
  records.labUpdates.workflowOwner={kind:'event-progress',eventId:'workflow',eventVersion:111,authorId:'owner',status:'Targeting'};
  records.labUpdates.workflowMember={kind:'event-progress',eventId:'workflow',eventVersion:111,authorId:'member',workflowType:'Conference Paper',submissionStep:'Full paper',status:'Conference Paper Submitted'};
  await notify('labEvents');await notify('labUpdates');
  for(const page of pages){await page.setViewportSize({width:1440,height:900});await page.locator('#nav a[href="#lab"]').click();}
  await owner.locator('[data-lab-filter="all"]').click();
  const administration=owner.locator('[data-lab-disclosure="administration"]');
  if(await administration.getAttribute('open')!==null)await administration.locator('summary').click();
  await owner.locator('[data-deadline-conflicts]').getByText(/3 submissions this week/).waitFor();
  await owner.locator('[data-deadline-conflicts]').click();
  await owner.locator('#deadlineResults [data-event-id="workflow"]').first().waitFor();
  assert.equal(await owner.locator('#deadlineResults [data-event-id="workflow"]').count(),3,'Conflict link uses existing submission-only week filter');
  await owner.locator('#nav a[href="#lab"]').click();
  await owner.locator('#openLabArchive').click();
  assert.equal(await owner.locator('#labArchive').getByText('Workflow coordination test',{exact:true}).count(),0,'Passed abstract and member submission must not archive future dates');
  await owner.keyboard.press('Escape');
  const filters=owner.locator('.calendar-workflow-filters');
  if(await filters.getAttribute('open')===null)await filters.locator('summary').click();
  await filters.locator('[data-calendar-member="owner"]').click();
  await filters.locator('[data-calendar-stage="Submitted"]').click();
  assert.equal(await owner.locator('#lab-common-calendar').getByRole('button',{name:'Workflow coordination test',exact:true}).count(),0);
  await filters.locator('[data-calendar-member="member"]').click();
  await owner.locator('#lab-common-calendar').getByRole('button',{name:'Workflow coordination test',exact:true}).waitFor();
  assert.equal(await owner.locator('[data-lab-filter="type-conferences"] strong').innerText(),'1');
  records.labUpdates.workflowMember.status='Conference Paper Accepted';records.labUpdates.workflowMember.updatedAt=Date.now();
  await notify('labUpdates');
  await filters.locator('[data-calendar-stage="Accepted"]').click();
  await owner.locator('#lab-common-calendar').getByRole('button',{name:'Workflow coordination test',exact:true}).waitFor();
  assert.equal(await owner.locator('#lab-research-activity').getByText('Workflow coordination test',{exact:true}).count(),0,'Filtered result is not duplicated in achievements');
  for(const width of [320,1440])for(const theme of ['light','dark']){
    await owner.setViewportSize({width,height:900});await owner.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Filter/header fit at '+width+' '+theme);
    assert.ok(await filters.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
    await filters.screenshot({path:path.join(os.tmpdir(),'trog-workflow-filters-'+width+'-'+theme+'.png')});
  }
  await owner.locator('#lab-common-calendar').getByRole('button',{name:'Workflow coordination test',exact:true}).click();
  await owner.locator('[data-progress-summary]').getByText(/Conference Paper · Full paper · Accepted/).waitFor();
  await owner.keyboard.press('Escape');
  await filters.locator('[data-calendar-member=""]').click();await filters.locator('[data-calendar-stage=""]').click();
  assert.equal(await owner.locator('#lab-common-calendar').getByRole('button',{name:'Workflow coordination test',exact:true}).count(),0);
  await owner.locator('#lab-research-activity').getByText('Workflow coordination test',{exact:true}).waitFor();

  await member.locator('#addLabReminder').click();
  const reminder=member.getByRole('dialog',{name:'Add lab reminder',exact:true});
  const source=await reminder.locator('[name=source] option').evaluateAll(options=>options.find(option=>option.value&&JSON.parse(option.value).sourceDeadlineId==='wf-abstract').value);
  await reminder.getByLabel('Use a calendar date').selectOption(source);
  await reminder.getByLabel('Days before source date').fill('3');
  assert.equal(await reminder.getByLabel('Remind on').inputValue(),threeBefore);
  await reminder.getByLabel('Reminder title').fill('Linked workflow reminder');
  await reminder.getByLabel('Remind lab members').selectOption(['member']);
  await reminder.getByRole('button',{name:'Save reminder',exact:true}).click();
  const stored=Object.values(records.labReminders).find(record=>record.title==='Linked workflow reminder');
  assert.equal(stored.sourceEventId,'workflow');assert.equal(stored.sourceDeadlineId,'wf-abstract');assert.deepEqual(stored.recipientIds,['member']);
  const count=Object.keys(records.labReminders).length;
  records.labEvents.workflow.deadlines[0].date=nextWeek;await notify('labEvents');
  for(const page of pages){
    const row=page.locator('#lab-upcoming-reminders .lab-item').filter({hasText:'Linked workflow reminder'});
    await row.getByText(new RegExp(await format(fourLater))).waitFor();
    await row.getByRole('button',{name:'View linked calendar date',exact:true}).click();
    await page.locator('#detailDialog h2').getByText('Workflow coordination test',{exact:true}).waitFor();await page.keyboard.press('Escape');
  }
  assert.equal(Object.keys(records.labReminders).length,count,'Rescheduling does not create duplicate reminder records');
  await member.locator('#labNotificationBell').click();
  const notifications=member.getByRole('dialog',{name:'Lab notifications',exact:true});
  await notifications.getByRole('button').filter({hasText:'Linked workflow reminder'}).click();
  await member.locator('#detailDialog h2').getByText('Workflow coordination test',{exact:true}).waitFor();await member.keyboard.press('Escape');
  records.labEvents.workflow.deadlines[0].date=threeLater;
  await notify('labEvents');await member.locator('#labNotificationBell').click();
  await notifications.locator('.notice-row.unread').filter({hasText:'Linked workflow reminder'}).getByText(/Reminder due today/).waitFor();
  await member.keyboard.press('Escape');
  records.labEvents.workflow.bin={id:'pause'};await notify('labEvents');
  await owner.locator('#lab-upcoming-reminders').getByText(/reminder paused/).waitFor();
  delete records.labEvents.workflow.bin;await notify('labEvents');

  records.labEvents.workflow.cfpUrl='https://conference.example/call';
  for(const [authorId,key] of [['owner','workflowOwner'],['member','workflowMember']]){
    records.labUpdates[key]={kind:'event-progress',eventId:'workflow',eventVersion:111,authorId,status:'Conference Paper Submitted'};
  }
  await notify('labEvents');await notify('labUpdates');
  const row=page=>page.locator('#myLinkedResults .pipeline-row').filter({hasText:'Workflow coordination test'});
  for(const page of pages){
    await page.locator('#nav a[href="#submissions"]').click();
    await page.locator('[data-submission-view="review"]').click();
    assert.equal(await row(page).getByRole('link',{name:/Open submission link/}).getAttribute('href'),'https://conference.example/call');
  }
  await row(owner).getByRole('button',{name:'Workflow coordination test'}).click();
  await owner.getByRole('button',{name:'Edit event',exact:true}).click();
  const editEvent=owner.getByRole('dialog',{name:'Edit event',exact:true});
  await editEvent.locator('[name=submissionPortal]').fill('https://conference.example/author');
  await editEvent.getByRole('button',{name:'Save changes'}).click();
  await editEvent.waitFor({state:'detached'});
  for(const page of pages){
    const link=row(page).getByRole('link',{name:/Check on publisher site/});
    assert.equal(await link.getAttribute('href'),'https://conference.example/author');
    assert.equal(await link.getAttribute('target'),'_blank');
    await page.locator('[data-submission-view="all"]').click();
    await link.waitFor();
  }

  await owner.locator('#nav a[href="#submissions"]').click();await owner.locator('#addSharedManuscript').click();
  const form=owner.getByRole('dialog',{name:'Add manuscript',exact:true});
  await form.getByLabel('Manuscript title').fill('Paper checklist test');
  await form.getByLabel('Work type',{exact:true}).selectOption('Journal Paper');
  await form.getByLabel('Current status').selectOption('Journal Paper Draft Stage');
  await form.getByLabel('Official submission portal URL').fill('https://publisher.example/submit');
  assert.equal(await form.getByLabel('Abstract status',{exact:true}).count(),0);
  assert.equal(await form.getByLabel('Full paper status',{exact:true}).count(),0);
  await form.getByLabel('Lab co-authors').selectOption(['member']);
  await form.locator('[data-paper-plan] summary').click();await form.getByLabel('Use a paper checklist').check();
  await form.getByLabel('Next action',{exact:true}).fill('Send abstract for supervisor review');
  await form.getByLabel('Responsible lab author').selectOption('member');
  await form.getByLabel('Lab co-authors').selectOption([]);
  assert.equal(await form.getByLabel('Responsible lab author').inputValue(),'owner');
  await form.getByLabel('Lab co-authors').selectOption(['member']);await form.getByLabel('Responsible lab author').selectOption('member');
  await form.locator('[data-add-plan-task]').click();
  assert.ok(await form.locator('[data-add-plan-task]').isDisabled());
  await form.locator('[data-remove-task]').last().click();await form.locator('[data-remove-task]').last().click();
  assert.ok(await form.locator('[data-remove-task]').first().isDisabled());
  await form.locator('[data-add-plan-task]').click();await form.getByLabel('Task description',{exact:true}).last().fill('Submission receipt');
  await form.getByLabel('Task complete',{exact:true}).first().check();
  for(const width of [390,1440])for(const theme of ['light','dark']){
    await owner.setViewportSize({width,height:900});await owner.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
    assert.ok(await form.evaluate(dialog=>dialog.scrollWidth<=dialog.clientWidth+1),'Checklist fits '+width+' '+theme);
    await form.screenshot({path:path.join(os.tmpdir(),'trog-paper-plan-'+width+'-'+theme+'.png')});
    if(width===390){await form.locator('.paper-task').last().scrollIntoViewIfNeeded();await form.screenshot({path:path.join(os.tmpdir(),'trog-paper-plan-bottom-'+theme+'.png')});}
  }
  await form.getByRole('button',{name:'Save manuscript',exact:true}).click();await form.waitFor({state:'detached'});
  const manuscript=Object.values(records.labUpdates).find(record=>record.title==='Paper checklist test');
  assert.equal(manuscript.paperPlan.responsibleId,'member');assert.equal(manuscript.paperPlan.tasks.length,4);assert.equal(manuscript.paperPlan.tasks[0].done,true);
  const manuscriptId=Object.keys(records.labUpdates).find(key=>records.labUpdates[key]===manuscript);
  records.labUpdates[manuscriptId].editorialTracking.abstract={status:'Accepted',checkedAt:100};
  records.labUpdates[manuscriptId].editorialTracking.fullPaper={status:'Under review',checkedAt:200};
  await notify('labUpdates');
  assert.equal(await owner.locator('#myManuscriptsResults').getByText('Abstract · Accepted',{exact:true}).count(),0,'Earlier decisions do not duplicate the current stage');
  const portal=owner.locator('#myManuscriptsResults').getByRole('link',{name:/Check on publisher site/});
  assert.equal(await portal.getAttribute('href'),'https://publisher.example/submit');
  assert.equal(await portal.getAttribute('target'),'_blank');
  await owner.getByRole('button',{name:'Paper checklist test',exact:true}).click();
  await owner.getByRole('button',{name:'Edit manuscript',exact:true}).click();
  const edit=owner.getByRole('dialog',{name:'Edit manuscript',exact:true});
  await edit.getByLabel('Submission step').selectOption('Manuscript review');
  await edit.getByLabel('Current status').selectOption('Journal Paper Under Review');
  await edit.getByRole('button',{name:'Save manuscript',exact:true}).click();
  await edit.waitFor({state:'detached'});
  await member.locator('#nav a[href="#members"]').click();await member.locator('[data-profile-uid="owner"]').click();
  await member.getByRole('button',{name:'Paper checklist test',exact:true}).click();
  const details=member.getByRole('dialog',{name:'Manuscript details',exact:true});
  await details.getByText('Send abstract for supervisor review',{exact:true}).waitFor();
  await details.getByText('Responsible · Test member',{exact:true}).waitFor();
  await details.getByText('Earlier recorded decisions',{exact:true}).click();
  await details.getByText('Abstract · Accepted',{exact:true}).waitFor();
  await details.getByText('Full paper · Under review',{exact:true}).waitFor();
  await details.getByText('Journal Paper · Manuscript review · Under Review',{exact:true}).waitFor();
  assert.equal(await details.getByRole('link',{name:/Check on publisher site/}).getAttribute('href'),'https://publisher.example/submit');
  assert.equal(await details.getByRole('button',{name:'Edit manuscript',exact:true}).count(),0,'Co-author remains read-only');
  await member.keyboard.press('Escape');await member.locator('#nav a[href="#lab"]').click();

  records.labUpdates.abstractAccepted={kind:'manuscript',title:'Abstract awaiting full paper',stage:'Conference Paper Abstract Accepted',workflowType:'Conference Paper',submissionStep:'Abstract',authorId:'owner',updatedAt:Date.now()};
  await notify('labUpdates');
  await owner.locator('[data-submission-view="preparing"]').click();
  await owner.locator('#myManuscriptsResults').getByRole('button',{name:'Abstract awaiting full paper',exact:true}).waitFor();
  await member.locator('#nav a[href="#members"]').click();await member.locator('[data-profile-uid="owner"]').click();
  assert.equal(await member.locator('.member-achievements').getByRole('button',{name:'Abstract awaiting full paper',exact:true}).count(),0,'Abstract acceptance is not a final paper achievement');
  delete records.labUpdates.abstractAccepted;await notify('labUpdates');
  await member.locator('#nav a[href="#lab"]').click();

  await owner.locator('#nav a[href="#lab"]').click();
  await owner.evaluate(()=>{window.testCached=true;window.testPending={labEvents:['workflow']};dispatchEvent(new Event('labEvents'));});
  await owner.locator('#syncText').getByText(/Waiting to sync.*1 pending/).waitFor();
  await owner.evaluate(()=>{window.testPending={};dispatchEvent(new Event('labEvents'));});
  await owner.locator('#syncText').getByText(/On this device/).waitFor();
  await owner.context().setOffline(true);await owner.locator('#syncText').getByText(/Offline.*cached/).waitFor();
  await owner.context().setOffline(false);await owner.evaluate(()=>window.testCached=false);
  for(const collection of ['labMembers','labEvents','labUpdates','labReminders','labAnnouncements'])await notify(collection);
  await owner.locator('#syncText').getByText(/Lab · Synced.*Last server confirmation/).waitFor();
  await owner.context().route('https://www.googleapis.com/**',route=>route.fulfill({status:403,json:{error:{message:'Reconnect test Drive account'}}}));
  await owner.locator('#nav a[href="#backup"]').click();owner.once('dialog',dialog=>dialog.accept());await owner.locator('#syncNow').click();
  await owner.locator('#personalBackupIndicator').getByText(/Reconnect Drive/).waitFor();
  await owner.locator('#nav a[href="#lab"]').click();
  assert.doesNotMatch(await owner.locator('#syncText').innerText(),/Drive|backup/i);
  assert.ok(await member.locator('#personalBackupIndicator').isHidden());
  const admin=owner.locator('[data-lab-disclosure="administration"]');assert.equal(await admin.getAttribute('open'),null);
  const currentStatuses=[
    {page:owner,id:'owner',key:'workflowOwner',step:'Abstract',status:'Conference Paper Abstract Under Review',label:'Conference Paper · Abstract · Under Review'},
    {page:member,id:'member',key:'workflowMember',step:'Full paper',status:'Conference Paper Revision Submitted',label:'Conference Paper · Full paper · Revision Submitted'},
  ];
  for(const item of currentStatuses)Object.assign(records.labUpdates[item.key],{
    workflowType:'Conference Paper',submissionStep:item.step,status:item.status,
  });
  await notify('labUpdates');
  for(const item of currentStatuses){
    await item.page.locator('#nav a[href="#submissions"]').click();
    await item.page.locator('[data-submission-view="review"]').click();
    const row=item.page.locator('#myLinkedResults .pipeline-row').filter({hasText:'Workflow coordination test'});
    await row.getByText(item.label,{exact:true}).waitFor();
    await row.getByRole('button',{name:'Workflow coordination test',exact:true}).click();
    for(const expected of currentStatuses)await item.page.locator('[data-progress-summary]').getByText(new RegExp(expected.label.replace(/[.*+?^$()|[\]\\]/g,'\\$&'))).waitFor();
    assert.equal(await item.page.getByLabel('Submission step').inputValue(),item.step);
    await item.page.keyboard.press('Escape');
    await item.page.locator('#nav a[href="#members"]').click();
    await item.page.locator('[data-profile-uid="'+item.id+'"]').click();
    await item.page.getByRole('heading',{name:item.label+' (1)',exact:true}).waitFor();
  }
  await owner.locator('#nav a[href="#lab"]').click();
  await owner.locator('[data-lab-filter="all"]').click();
  for(const item of currentStatuses)await owner.locator('#lab-common-calendar').getByText(item.label+' · '+(item.id==='owner'?'Test owner':'Test member'),{exact:true}).waitFor();
  await member.locator('#nav a[href="#lab"]').click();
  console.log('PASS same member hierarchy across submissions, shared details, portfolio headings and dashboard tags');
  console.log('PASS combined member/stage filters, consistent counts, archive safety, conflict deep link, linked reminders, shared co-author checklist, scoped Drive failures and cached/pending/server sync states');
};
