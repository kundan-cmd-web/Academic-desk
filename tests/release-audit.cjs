// Run with Playwright installed and BROWSER_PATH set to a Chromium executable.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs/promises');
const root = path.resolve(__dirname, '..');
const port = 4798;
const origin = 'http://127.0.0.1:' + port;
async function main() {
  const server = spawn(process.execPath,['tests/component-server.mjs'],{cwd:root,env:{...process.env,PORT:String(port)},windowsHide:true});
  const secureServer=spawn(process.execPath,['dev-server.mjs'],{cwd:root,env:{...process.env,PORT:'4799'},windowsHide:true});
  let browser;
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(() => { throw Error('Test server could not start'); })]);
    await Promise.race([once(secureServer.stdout,'data'),once(secureServer,'exit').then(()=>{throw Error('Secure test server could not start');})]);
    browser = await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined});
    const context = await browser.newContext({timezoneId:'Asia/Kolkata',permissions:['notifications'],colorScheme:'dark'});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    const go = async route => {
      if (route === 'reports') route = 'members';
      await page.evaluate(route => { location.hash = route; },route);
      await page.waitForFunction(route => location.hash === '#' + route,route);
    };
    // No real identity, private data, or third-party service is used.
    await context.route(/^https:\/\//,route => route.abort());
    await page.addInitScript(() => { localStorage.setItem('academic-desk-lab-admin','true'); });
    await page.goto(origin + '/#events');
    await page.locator('#eventRows').waitFor();
    assert.equal(await page.locator('#eventRows tr').count(),3);
    assert.equal(await page.locator('body.dark').count(),1);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    });
    await go('settings');
    await page.getByRole('heading',{name:'Administrator access'}).waitFor();
    assert.equal(await page.locator('#googleClientId').count(),0);
    console.log('PASS startup, demo data, system theme and administrator route');
    await context.setOffline(true);
    await go('events');
    await page.reload();
    await page.locator('#eventRows').waitFor();
    const date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
    await page.locator('#quickAdd').click();
    const form = page.locator('#eventForm');
    await form.locator('[name=title]').fill('Release audit event');
    await form.locator('[name=startDate]').fill('2027-06-12');
    await form.locator('[name=endDate]').fill('2027-06-11');
    await form.locator('[type=submit]').click();
    assert.match(await page.locator('#eventSaveStatus').innerText(),/end date/);
    await form.locator('[name=endDate]').fill('2027-06-13');
    await page.locator('#addDeadline').click();
    await form.locator('[name=deadlineDate]').fill(date);
    await page.locator('#addDeadline').click();
    await form.locator('[name=deadlineDate]').last().fill(date);
    await page.locator('#savePersonalEvent').click();
    await page.locator('#eventSaveStatus').getByText(/appear twice/).waitFor();
    await form.locator('.remove-deadline').last().click();
    await page.locator('#savePersonalEvent').click();
    await page.getByRole('button',{name:'Release audit event',exact:true}).click();
    await page.locator('.detail-edit').click();
    await form.locator('[name=title]').fill('Edited audit event');
    await page.locator('#savePersonalEvent').click();
    await page.waitForSelector('#eventDialog',{state:'hidden'});
    await page.getByRole('button',{name:'Edited audit event',exact:true}).waitFor();
    await page.locator('#globalSearch').fill('Edited audit');
    assert.equal(await page.locator('#eventRows tr').count(),1);
    await page.locator('#eventRows .delete').click();
    await page.waitForFunction(() => document.querySelector('#eventCount')?.textContent === '0 events');
    await go('bin');
    await page.locator('#personalBin [data-bin-action=restore]').click();
    await page.waitForSelector('#personalBin [data-bin-action=restore]',{state:'detached'});
    await go('deadlines');
    await page.locator('#deadlineMore summary').click();
    await page.locator('[data-filter=today]').click();
    await page.getByRole('button',{name:/Edited audit event/}).waitFor();
    console.log('PASS offline reload, real IndexedDB create/edit/search/Bin/restore and deadline filtering');
    await go('notifications');
    await page.locator('#permission').click();
    await page.waitForFunction(() => Boolean(localStorage.getItem('academic-desk-reminder-delivery')));
    console.log('PASS offline service worker reminder delivery');
    await go('calendar');
    for (const mode of ['year','day','week','agenda','month']) {
      await page.locator('#calendarView').selectOption(mode);
      assert.ok((await page.locator('#calendarContent').innerText()).length);
    }
    for (const width of [320,390,768,1024,1440]) {
      await page.setViewportSize({width,height:width===768?390:800});
      for (const route of ['events','calendar','notifications','submissions','reports','bin','privacy']) {
        await go(route);
        await page.waitForTimeout(25);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),route+' overflow at '+width);
      }
    }
    await go('submissions');
    const manuscriptAnswers = ['Review manuscript','Review journal','Renamed manuscript',''];
    const manuscriptPrompt = dialog => dialog.accept(manuscriptAnswers.shift());
    page.on('dialog',manuscriptPrompt);
    await page.locator('#addSubmission').click();
    await page.locator('.submission-edit').click();
    await page.getByText('Renamed manuscript',{exact:true}).waitFor();
    await page.locator('.stage-select').selectOption('Submitted');
    await page.locator('.submission-delete').click();
    await page.getByText('No submissions tracked yet.').waitFor();
    page.off('dialog',manuscriptPrompt);
    await go('bin');
    page.once('dialog',dialog => dialog.accept());
    await page.getByRole('button',{name:'Empty Personal Bin',exact:true}).click();
    await page.waitForSelector('#personalBin [data-bin-action=purge]',{state:'detached'});
    console.log('PASS manuscript creation, edit, stage change, Bin and permanent deletion');
    await page.setViewportSize({width:390,height:844});
    await page.locator('#menuButton').click();
    assert.equal(await page.locator('#menuButton').getAttribute('aria-expanded'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#menuButton').getAttribute('aria-expanded'),'false');
    await page.locator('#themeToggle').click();
    assert.equal(await page.locator('body.dark').count(),0);
    await page.getByLabel('Theme options',{exact:true}).click();
    await page.locator('[data-theme="system"]').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('academic-desk-theme')),null);
    await page.emulateMedia({colorScheme:'dark'});
    await page.locator('body.dark').waitFor();
    await page.getByLabel('Theme options',{exact:true}).click();
    await page.locator('[data-theme="light"]').click();
    assert.equal(await page.locator('body.dark').count(),0);

    await page.keyboard.press('Escape');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>document.documentElement.style.fontSize='200%');
    await go('events');
    await page.locator('#eventRows').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'large-text mobile overflow');
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
    console.log('PASS calendar views, seven routes at five widths, large text, theme switch and keyboard drawer');
    await go('privacy');
    const download = page.waitForEvent('download');
    await page.locator('#privacyExport').click();
    const data = JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
    assert.ok(data.events.some(e => e.title==='Edited audit event'));
    await page.locator('#privacyRestore').click();
    const upload = async data => page.locator('#backupFile').setInputFiles({name:'audit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await upload({events:[{id:'extra',title:'Should not persist'},{id:'oops',title:'Bad date',startDate:'2026-02-31'}],submissions:[]});
    await page.locator('#restoreBackup').click();
    await page.locator('#importMessage').getByText(/invalid event date/).waitFor();
    await upload({events:[{id:'extra',title:'Should not persist'},{id:'bad-range',title:'Reversed',startDate:'2027-06-12',endDate:'2027-06-11'}],submissions:[]});
    await page.locator('#restoreBackup').click();
    await page.locator('#importMessage').getByText(/Reversed.*end date precedes/).waitFor();
    await upload(data);
    await page.locator('#restoreBackup').click();
    await page.waitForSelector('#importDialog',{state:'hidden'});
    await context.setOffline(false);
    await go('events');
    await page.locator('#globalSearch').fill('');
    assert.equal(await page.locator('#eventRows tr').count(),4);
    await go('calendar');
    const calendarFile = async (content) => {
      const chooser = page.waitForEvent('filechooser');
      await page.locator('#importIcs').evaluate(button=>button.click());
      await (await chooser).setFiles({name:'sample.ics',mimeType:'text/calendar',buffer:Buffer.from(content)});
    };
    const calendar = ['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:external','SUMMARY:Imported symposium','DTSTART;VALUE=DATE:20271204','DTEND;VALUE=DATE:20271206','END:VEVENT','END:VCALENDAR'].join('\r\n');
    for (const expectation of [/Imported 1 events/,/Skipped 1 duplicates/]) {
      const result = page.waitForEvent('dialog');
      await calendarFile(calendar);
      const alert = await result;
      assert.match(alert.message(),expectation); await alert.accept();
    }
    const timed = ['BEGIN:VCALENDAR','BEGIN:VEVENT','SUMMARY:Winter cutoff','DTSTART;TZID=America/New_York:20270112T233000','END:VEVENT','BEGIN:VEVENT','SUMMARY:Summer cutoff','DTSTART;TZID="America/New_York":20270615T143500','END:VEVENT','END:VCALENDAR'].join('\r\n');
    const imported = page.waitForEvent('dialog');
    await calendarFile(timed);
    const message = await imported;
    assert.match(message.message(),/Imported 2 events/);
    await message.accept();
    const exported = page.waitForEvent('download');
    await page.locator('#exportIcs').evaluate(button=>button.click());
    const ics = await fs.readFile(await (await exported).path(),'utf8');
    assert.ok(ics.includes('X-ACADEMIC-DESK-DEADLINE:Abstract submission'));
    assert.ok(ics.includes('DTEND;VALUE=DATE:20271206'));
    for (const [title,day] of [['Winter cutoff','20270113'],['Summer cutoff','20270616']]) {
      assert.ok(ics.split('BEGIN:VEVENT').some(entry=>entry.includes('SUMMARY:'+title) && entry.includes('DTSTART;VALUE=DATE:'+day)));
    }
    console.log('PASS ICS import/export, duplicates, deadline rows and exclusive end dates');
    await go('privacy');
    page.once('dialog',dialog => dialog.accept());
    await page.locator('#erasePersonal').click();
    await page.locator('#privacyStatus').getByText(/erased/).waitFor();
    await page.reload();
    await page.locator('#privacyStatus').waitFor({state:'attached'});
    await go('events');
    await page.locator('#eventCount').getByText('0 events').waitFor();
    await go('lab');
    await page.locator('#retryLab').waitFor();
    await page.getByRole('link',{name:'Open personal events'}).click();
    await page.locator('#eventRows').waitFor();
    assert.deepEqual(errors,[]);
    await page.evaluate(async () => {
      const {applyPersonalBackup} = await import('/db.js?v=26.12.02-7');
      await applyPersonalBackup({events:Array.from({length:125}, (_, n) => ({
        id:'page-' + n,title:'Pagination event ' + String(n).padStart(3,'0'),type:'Conference',startDate:'2027-01-01',
        deadlines:n === 0 ? [-1,0,3,4,-2].map((offset,i) => {
          const day = new Date(); day.setDate(day.getDate()+offset);
          return {id:'d'+i,date:day.toLocaleDateString('en-CA'),type:'Abstract submission',status:i===4?'Completed':'Pending'};
        }) : []
      })), submissions:[]});
    });
    await page.reload();
    await page.getByText('Showing 1–50 of 125 events').waitFor();
    assert.equal(await page.locator('#eventRows tr').count(),50);
    await page.locator('#nextEvents').click();
    await page.locator('#nextEvents').click();
    await page.getByText('Showing 101–125 of 125 events').waitFor();
    assert.equal(await page.locator('#eventRows tr').count(),25);
    await page.locator('#previousEvents').click();
    await page.locator('[data-sort-column="title"]').click();
    await page.locator('[data-sort-column="title"]').press('Enter');
    await page.getByText('Showing 1–50 of 125 events').waitFor();
    assert.equal(await page.locator('#eventRows .event-open').first().innerText(),'Pagination event 124');
    await page.locator('[data-sort-column="deadlineDate"]').click();
    assert.equal(await page.locator('#eventRows .event-open').first().innerText(),'Pagination event 000');
    await page.setViewportSize({width:320,height:680});
    assert.equal(await page.locator('input[type=search]:visible').count(),1);
    await page.locator('#globalSearch').fill('Pagination event 004');
    await page.getByText('1 event',{exact:true}).waitFor();
    assert.equal(await page.locator('#eventPages').isVisible(),false);
    console.log('PASS event pagination, final page and search across all pages');
    await page.locator('#globalSearch').fill('');
    await page.setViewportSize({width:1440,height:900});
    assert.equal(await page.locator('#modeFilter,#scopeFilter,#eventListOrder,#mergeEvents,#listReset').count(),0);
    for (const field of ['title','type','location','deadlineDate','actions']) {
      const header = page.locator('[data-sort-column="'+field+'"]');
      await header.click();
      assert.equal(await header.locator('..').getAttribute('aria-sort'),'ascending');
      if (field === 'title') {
        const labels = await page.locator('#eventRows .event-open b').allTextContents();
        assert.deepEqual(labels,[...labels].sort(new Intl.Collator(undefined,{numeric:true,sensitivity:'base'}).compare));
      }
      await header.press('Enter');
      assert.equal(await header.locator('..').getAttribute('aria-sort'),'descending');
    }
    await page.setViewportSize({width:390,height:900});
    const mobileHeader=page.locator('[data-sort-column="actions"]');
    await mobileHeader.click();
    assert.equal(await mobileHeader.locator('..').getAttribute('aria-sort'),'ascending');
    await mobileHeader.press('Enter');
    assert.equal(await mobileHeader.locator('..').getAttribute('aria-sort'),'descending');
    for(const width of [320,390,1440])for(const theme of ['light','dark']){
      await page.setViewportSize({width,height:900});
      await page.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      for(const header of await page.locator('[data-sort-column]').all())assert.ok(await header.isVisible());
      if(width===320)await page.screenshot({path:path.join(require('node:os').tmpdir(),'trog-events-simplified-'+theme+'.png')});
    }
    console.log('PASS removed event toolbar, single search, sortable headers and keyboard direction toggle on desktop/mobile in both themes');

    await go('deadlines');
    await page.locator('[data-filter=all]').click();
    const results = page.locator('#deadlineResults [data-event-id="page-0"]');
    assert.equal(await results.locator('.deadline.past').innerText(),'Deadline passed');
    assert.deepEqual(await results.locator('.deadline.red').allTextContents(),['Today','3d']);
    assert.equal(await results.locator('.deadline.orange').innerText(),'4d');
    await page.locator('[data-filter=completed]').click();
    assert.equal(await results.locator('.deadline.grey').innerText(),'Marked complete');
    console.log('PASS past, today, three-day, four-day and completed deadline colors');
    await go('events');
    await page.locator('#quickAdd').click();
    await page.locator('#eventForm [name=title]').fill('Recoverable draft');
    await page.locator('#addDeadline').click();
    await page.locator('#eventForm [name=deadlineDate]').fill('2099-07-01');
    await page.mouse.click(1,1);
    await page.reload();
    await page.locator('#quickAdd').click();
    assert.equal(await page.locator('#eventForm [name=title]').inputValue(),'Recoverable draft');
    assert.equal(await page.locator('#eventForm [name=deadlineDate]').inputValue(),'2099-07-01');
    await page.getByRole('button',{name:'Discard draft',exact:true}).click();
    const typeOptions = page.locator('#eventForm [name=type] option');
    assert.equal(await typeOptions.count(),7);
    const labels = await typeOptions.allTextContents();
    assert.equal(labels.length,new Set(labels).size);

    assert.equal(await page.locator('#eventForm [name=title]').inputValue(),'');
    await page.keyboard.press('Escape');
    await go('calendar');
    await page.locator('#calendarView').selectOption('year');
    assert.equal(await page.locator('[data-year-date][tabindex="0"]').count(),12);
    const firstDay = page.locator('[data-year-date]').first();
    await firstDay.focus();
    await firstDay.press('ArrowRight');
    assert.equal(await page.locator('[data-year-date]').nth(1).evaluate(e=>e===document.activeElement),true);
    await page.locator('#calendarView').selectOption('month');
    await page.locator('.calendar-date-button').first().click();
    assert.equal(await page.locator('#calendarDayDetails h2').evaluate(e=>e===document.activeElement),true);
    assert.equal(await page.locator('#eventDialog').evaluate(e=>e.open),false);
    console.log('PASS draft recovery after reload, discard, year keyboard navigation and date selection focus');
    await page.getByRole('button',{name:'Open TROG Guide',exact:true}).click();
    const guide = page.getByRole('dialog',{name:'TROG Guide',exact:true});
    await guide.getByRole('link',{name:'View my deadlines',exact:true}).waitFor();
    assert.equal(await guide.locator('.trog-character').getAttribute('viewBox'),'0 0 80 88');
    assert.equal(await guide.locator('.owl-character').count(),0);

    const firstTip = await guide.locator('[data-guide-tip]').innerText();
    await guide.getByRole('button',{name:'Another tip',exact:true}).click();
    assert.notEqual(await guide.locator('[data-guide-tip]').innerText(),firstTip);
    const messages=[];
    for(let i=0;i<24;i++) {
      await guide.getByRole('button',{name:'A little encouragement',exact:true}).click();
      messages.push(await guide.locator('[data-encouragement]').innerText());
    }
    assert.equal(new Set(messages).size,24,'Show every encouragement before repeating');
    await guide.getByRole('button',{name:'A little encouragement',exact:true}).click();
    const lastMessage=await guide.locator('[data-encouragement]').innerText();
    assert.notEqual(lastMessage,messages.at(-1),'No repeat between shuffled sets');
    await guide.getByRole('button',{name:'Close guide',exact:true}).click();
    await page.getByRole('button',{name:'Open TROG Guide',exact:true}).click();
    await guide.getByRole('button',{name:'A little encouragement',exact:true}).click();
    assert.notEqual(await guide.locator('[data-encouragement]').innerText(),lastMessage,'Reopening keeps the current shuffled set');

    await guide.getByRole('button',{name:'Minimize to Help icon',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Show TROG Guide',exact:true}).isVisible(),true);
    await page.reload();
    assert.equal(await page.getByRole('button',{name:'Show TROG Guide',exact:true}).isVisible(),true);
    await page.getByRole('button',{name:'Show TROG Guide',exact:true}).click();
    await page.getByRole('dialog',{name:'TROG Guide',exact:true}).waitFor();
    await page.getByRole('button',{name:'Close guide',exact:true}).click();
    await go('privacy');
    await page.getByLabel('Show TROG Guide mascot in the header',{exact:true}).check();
    await page.getByRole('button',{name:'Open TROG Guide',exact:true}).click();
    await page.getByRole('button',{name:'Close guide',exact:true}).click();
    await page.setViewportSize({width:1440,height:900});
    await context.setOffline(true);
    await page.locator('#connection .trog-offline').waitFor();
    assert.match(await page.locator('#connection').innerText(),/Offline/);
    await context.setOffline(false);
    await page.locator('#connection .trog-ready').waitFor();
    await page.getByRole('button',{name:'Restore personal backup',exact:true}).click();
    await page.locator('#importDialog .trog-backup-hint .trog-offline').waitFor();
    await page.keyboard.press('Escape');
    console.log('PASS mascot guide, persisted hide preference and re-enable control');
    await page.evaluate(async()=>{
      const {put}=await import('/db.js?v=26.12.02-7');
      await put('events',{id:'legacy-type-audit',title:'Legacy funding opportunity',type:'Request for Proposals (RFP)',updatedAt:1,deadlines:[]});
    });
    await page.goto(origin+'/#events');
    await page.reload();
    await page.locator('#eventRows').waitFor();
    await page.locator('#globalSearch').fill('Legacy funding opportunity');
    await page.getByRole('button',{name:'Legacy funding opportunity',exact:true}).click();
    await page.locator('#detailDialog').getByRole('button',{name:'Edit event',exact:true}).click();
    assert.equal(await page.locator('#eventForm [name=type]').inputValue(),'Request for Proposals (RFP)');
    assert.equal(await page.locator('#eventForm [name=type] option').count(),7);
    await page.getByRole('button',{name:'Save event',exact:true}).click();
    assert.equal(await page.evaluate(async()=>{const {all}=await import('/db.js?v=26.12.02-7');return(await all('events')).find(e=>e.id==='legacy-type-audit').type}),'Request for Proposals (RFP)');
    console.log('PASS seven event categories and legacy RFP type preserved during edit/save');
    await require('./install-app.cjs')(browser,origin);
    await require('./shared-workspace.cjs')(browser,'http://127.0.0.1:4799');
    await require('./portfolio-matrix.cjs')(browser,'http://127.0.0.1:4799');
    console.log('PASS atomic JSON validation, backup round trip, local erase, reconnect and provider failure recovery');
  } finally { try { if (browser) await browser.close(); } finally { server.kill();secureServer.kill(); } }
}
main().catch(error => { console.error(error); process.exitCode=1; });
