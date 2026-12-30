const assert = require('node:assert/strict');

// In-memory provider adapter for UI integration tests. No production project receives requests.
module.exports = async function checkSharedWorkspace(browser,origin) {
  const records = {labGoogleAccess:{"owner@example.test":{memberId:"owner"},"member@example.test":{memberId:"member"}},labSettings:{admin:{uid:'owner'}},labMembers:{owner:{displayName:'Test owner'},member:{displayName:'Test member'}},labEvents:{
    legacy:{title:'Old shared copy',sourcePersonalId:'old-personal',authorId:'owner',createdAt:Date.UTC(2026,9,15)},
  },labAnnouncements:{},labReminders:{},labUpdates:{}};
  const clients = [];
  const failures = [];
  let planningScans = 0;
  let failedPublisherRequests = 0;
  let workingPublisherRequests = 0;
  let rateLimited = false;
  let holdCfp = false;
  let recoverUnavailable = false;
  const sentCfp = [];
  const unavailableJournal='https://unavailable.example/journal';
  const workingJournal='https://working.example/journal';
  const journalDirectory={schemaVersion:1,sheet:'Journal List',journals:[
    {name:'Example Research Journal',publisher:'Test Press',indexing:'Scopus, SSCI',quartile:'Q1',impactFactor:'3.246',citeScore:'5',firstDecisionDays:'14',acceptancePercent:'5.4',sources:{firstDecisionDays:{url:'https://example.com/journal',statistic:'Median'}},decisionTime:'14 days',reviewTime:'8 weeks',acceptanceRate:'5.40%',apc:'$3,800',topics:'Urban accessibility',note:'Special issue reference',url:'https://example.com/journal'},
    {name:'Example Methods Journal',publisher:'Lab Press',indexing:'AHCI, ESCI',quartile:'Q2',wosQuartile:'N/A',topics:'Research methods'},
  ]};
  const enc = stringValue => ({stringValue});
  const sharedJournals = ['Akhil','Apoorva'].map(label=>({
    name:'documents/sharedJournalLists/'+label.toLowerCase(),fields:{kind:enc('workbook'),label:enc(label),
      contents:enc(JSON.stringify({schemaVersion:1,journals:[{name:label+' journal',indexing:'SSCI',review:'Conflicting workbook indexing.',
        url:label==='Akhil'?unavailableJournal:workingJournal}]}))},
  }));
  sharedJournals.push({name:'documents/sharedJournalLists/apc-support',fields:{
    kind:enc('apc-support'),label:enc('IIT (BHU) APC support'),
    contents:enc(JSON.stringify({schemaVersion:1,journals:[
      {name:'Example Research Journal',publisher:'Test Press',eissn:'1234-5679',topics:'Planning'},
      ...Array.from({length:26},(_,n)=>({name:`Waiver example ${n+1}`,publisher:'Other Provider',topics:'Engineering',url:'https://apc.example/'+n})),
    ]})),
  }});
  const lookup = (collection,id) => id ? records[collection][id] || null : Object.entries(records[collection]);
  const app = 'export const initializeApp=()=>({});';
  const auth = `const withToken=user=>user&&Object.assign(user,{getIdToken:async()=>user.uid});
    const auth={currentUser:withToken(JSON.parse(sessionStorage.getItem('test-google-session')||'null')),authStateReady:async()=>{}};
    const listeners=[];const changed=()=>listeners.forEach(callback=>callback(auth.currentUser));
    export const getAuth=()=>auth, onAuthStateChanged=(_,callback)=>{listeners.push(callback);queueMicrotask(()=>callback(auth.currentUser));return()=>{};}, GoogleAuthProvider=class {setCustomParameters(params){this.params=params;}};
    export async function signInWithPopup(identity,provider){ if(provider.params.prompt!=="select_account")throw Error("Account picker missing"); auth.currentUser=withToken({uid:window.testUid==="member"?"new-google-uid":window.testUid,emailVerified:window.testAuthVariant!=='unverified',email:window.testUid+"@example.test",isAnonymous:window.testAuthVariant==='anonymous',providerData:[{providerId:window.testAuthVariant==='password'?'password':'google.com'}]});changed();return {user:auth.currentUser}; }
    export const getAdditionalUserInfo=()=>({isNewUser:false}), reauthenticateWithPopup=async()=>{},deleteUser=async()=>{auth.currentUser=null;sessionStorage.removeItem('test-google-session');changed();};
    export async function signOut(){auth.currentUser=null;sessionStorage.removeItem('test-google-session');changed();}`;
  const firestore = `export const persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({}),initializeFirestore=()=>({});
    export const deleteField=()=>({__testDeleteField:true});
    export const collection=(_,path)=>({path}),doc=(_,path,id)=>({path,id});
    const snap=(id,value)=>({id,exists:()=>!!value,data:()=>value,metadata:{fromCache:false,hasPendingWrites:false}});
    export const getDoc=async r=>snap(r.id,await testRead(r.path,r.id));
    export const getDocFromServer=async r=>{if(!navigator.onLine)throw Error('No server while offline');return getDoc(r);};
    export function onSnapshot(ref,options,listener){
      const callback=typeof options==='function'?options:listener;
      let active=true;
      const refresh=async()=>{const values=await testRead(ref.path,ref.id);
        if(active)callback(ref.id?snap(ref.id,values):{docs:values.map(([id,v])=>({...snap(id,v),metadata:{hasPendingWrites:(window.testPending?.[ref.path]||[]).includes(id)}})),metadata:{fromCache:!!window.testCached}});};
      window.addEventListener(ref.path,refresh);refresh();
      return ()=>{active=false;window.removeEventListener(ref.path,refresh)};
    }
    export const runTransaction=async(_,callback)=>{
      const changes=[];
      await callback({get:getDoc,set:(ref,data)=>changes.push(()=>testCreate(ref.path,data,ref.id)),
        delete:ref=>changes.push(()=>testRemove(ref.path,ref.id)),
        update:(ref,data)=>changes.push(()=>testCreate(ref.path,data,ref.id))});
      for(const change of changes)await change();
    };
    export const addDoc=async(ref,data)=>testCreate(ref.path,data),
      setDoc=async(ref,data)=>testCreate(ref.path,data,ref.id),
      updateDoc=async(ref,data)=>testCreate(ref.path,data,ref.id),
      deleteDoc=async ref=>testRemove(ref.path,ref.id);`;
  try {
    for (const uid of ['owner','member','outside']) {
      const ctx = await browser.newContext({serviceWorkers:'block'});
      const page = await ctx.newPage(); clients.push(page);
      page.setDefaultTimeout(6000);
      page.on('pageerror',e=>failures.push(e.message));
      await page.addInitScript(uid=>window.testUid=uid,uid);
      await page.exposeFunction('testRead',lookup);
      await page.exposeFunction('testRemove',async(collection,id)=>{delete records[collection][id];await Promise.all(clients.map(client=>client.evaluate(path=>dispatchEvent(new Event(path)),collection)));});
      await page.exposeFunction('testCreate',async(collection,data,key)=>{
        const id = key || String(Object.keys(records[collection]).length+1);
        records[collection][id]={...records[collection][id],...data};
        for(const [field,value]of Object.entries(data))if(value?.__testDeleteField)delete records[collection][id][field];
        await Promise.all(clients.map(p=>p.evaluate(path=>dispatchEvent(new Event(path)),collection)));
        return {id};
      });
      await ctx.route(/^https:\/\//,async route=>{
        const request=route.request(), url=new URL(request.url());
        const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, PATCH, OPTIONS',
          'access-control-allow-headers':'authorization, content-type, x-goog-api-key'};
        if(url.hostname==='generativelanguage.googleapis.com'){
          const {input}=request.postDataJSON();
          const forCalls=input.includes('Return one result per input id');
          const targets=forCalls?JSON.parse(input.split('\n')[1]):[];
          if (forCalls) sentCfp.push(targets.map(target=>target.name));
          if (forCalls && holdCfp) await new Promise(resolve=>setTimeout(resolve,700));
          if (forCalls && rateLimited) {
            return route.fulfill({headers:cors,status:429,json:{error:{
              details:[{'@type':'type.googleapis.com/google.rpc.RetryInfo',retryDelay:'1s'}],
            }}});
          }
          const source='https://example.com/journal';
          if (!recoverUnavailable && targets.some(journal=>journal.url===unavailableJournal)) {
            failedPublisherRequests++;
            return route.fulfill({headers:cors,status:503,json:{error:{message:'Service unavailable'}}});
          }
          if (targets.some(journal=>journal.url===workingJournal) && ++workingPublisherRequests===1) {
            return route.fulfill({headers:cors,status:503,json:{error:{message:'Temporarily unavailable'}}});
          }
          if (targets.some(journal=>journal.url===source)) planningScans++;
          const planningUrl=planningScans>1?'https://example.com/short/cfp':'https://example.com/journal/sample/cfp';
          const designUrl='https://example.com/journal/sample/design';
          const wrongYearUrl='https://example.com/journal/sample/wrong-year';
          const verified=[source,workingJournal,planningUrl,designUrl,wrongYearUrl,...(recoverUnavailable?[unavailableJournal]:[])]
            .map(url=>({retrieved_url:url,status:'success'}));
          const draft={name:{source,value:'Website Evidence Journal'},publisher:{source,value:'Evidence Press'},
            impactFactor:{source,value:'3.2',year:'2025'},indexing:{source,value:'AHCI, SCIE'},
            citeScore:{source:'https://unread.example/metrics',value:'8.4'}};
          const candidates=[
            {title:'Planning Futures',url:planningUrl,deadline:'2199-12-31'},
            ...(planningScans>1 ? [{title:'Design Futures',url:designUrl,deadline:'2199-12-30'}] : []),
            {title:'Wrong year on journal index',url:wrongYearUrl,deadline:'2199-12-31'},
            {title:'Homepage only',url:source,deadline:'2199-12-31'},
            {title:'Expired',url:'https://example.com/journal/old',deadline:'2000-01-01'},
            {title:'Wrong publisher',url:'https://foreign.example/cfp',deadline:'2199-12-31'},
          ];
          const results=targets.filter(journal=>verified.some(page=>page.retrieved_url===journal.url)).map(({id,url})=>({id,readUrl:url,
            calls:(url===source?candidates:candidates.filter(candidate=>candidate.url===url)).map(candidate=>({
              ...candidate,evidenceUrl:url,openWithoutDate:false,
              deadline:url===wrongYearUrl?'2000-12-31':candidate.deadline,
            })),
          }));
          return route.fulfill({headers:cors,json:{usage:{total_tokens:250},steps:[{type:'url_context_result',result:verified},
            {type:'model_output',content:[{type:'text',text:JSON.stringify(forCalls?{results}:draft)}]}]}});
        }
        if(url.hostname==='firestore.googleapis.com' && url.pathname.endsWith('/documents/sharedJournalLists')){
          if(request.method()==='POST'){
            const doc={name:'documents/sharedJournalLists/'+url.searchParams.get('documentId'),...request.postDataJSON()};
            sharedJournals.push(doc);
            return route.fulfill({headers:cors,json:doc});
          }
          return route.fulfill({headers:cors,json:{documents:sharedJournals}});
        }
        if(url.hostname==='firestore.googleapis.com' && url.pathname.includes('/documents/privateJournalLists/')){
          const headers={'access-control-allow-origin':'*'};
          if(url.pathname.endsWith('/owner') && request.headers().authorization==='Bearer owner')
            return route.fulfill({headers,json:{fields:{ownerUid:{stringValue:'owner'},contents:{stringValue:JSON.stringify(journalDirectory)}}}});
          return route.fulfill({headers,status:403,body:'Private directory'});
        }
        const type = /\/firebase-(app|auth|firestore)\.js$/.exec(route.request().url())?.[1];
        if(!type)return route.abort();
        return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:{app,auth,firestore}[type]});
      });
      await page.goto(origin+'/#lab');
      if(uid==='member') { await page.evaluate(async()=>{
        const {put}=await import('/db.js?v=26.12.02-7');
        await put('submissions',{id:'legacy-manuscript',title:'Existing member manuscript',eventTitle:'Target journal',stage:'Full Paper Submitted',updatedAt:1});
      }); await page.reload(); }
      await page.locator('#googleLabSignIn').click();
      if(uid==='outside'){
        await page.locator('#labSignInStatus').getByText(/outside the lab roster/).waitFor();
        assert.equal(await page.locator('#addLabEvent').count(),0);
        for(const target of ['events','calendar','submissions','members','bin','settings','backup','privacy','journal-list']){
          await page.goto(origin+'/#'+target);await page.locator('#googleLabSignIn').waitFor();
          assert.equal(await page.locator('#eventRows,#eventForm:visible,#labMemberProfile,#personalBin').count(),0);
          assert.ok(await page.locator('#quickAdd').isHidden());
        }
        for(const width of [320,390,1440])for(const theme of ['light','dark']){
          await page.setViewportSize({width,height:844});await page.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
          assert.ok(await page.locator('#pageTitle').evaluate(title=>title.getBoundingClientRect().width>100));
          if(width===320)await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-access-gate-'+theme+'.png')});
        }
        for(const variant of ['unverified','password','anonymous']){
          await page.evaluate(variant=>{window.testUid='owner';window.testAuthVariant=variant;},variant);
          await page.locator('#googleLabSignIn').click();
          await page.locator('#labSignInStatus').getByText(/verified Google account/).waitFor();
          assert.equal(await page.locator('#addLabEvent,#addLabMember').count(),0);
        }
        await page.goto(origin+'/#lab');
        await page.evaluate(()=>{window.testUid='member';window.testAuthVariant='';});
        await page.locator('#googleLabSignIn').click();
        await page.locator('#addLabEvent').waitFor();
      } else {
        await page.locator('#addLabEvent').waitFor();
        assert.equal(await page.locator('#nav a[href="#settings"]').count(),uid==='owner'?1:0);
      }
    }
    const [owner,member]=clients;
    await require('./profile-menu.cjs')(owner,'administrator');
    await require('./profile-menu.cjs')(member,'member');
    await owner.locator('#nav a[href="#journal-list"]').click();
    await owner.getByRole('button',{name:'All shortlisted journals (4)',exact:true}).waitFor();
    await owner.getByRole('checkbox',{name:'Automatically check for calls for papers'}).waitFor();
    assert.match(await owner.locator('#cfpAutoHelp').innerText(),/once a day.*Journal metrics refresh separately/);
    await owner.locator('#journalOrderContext').getByText('Journal name · A–Z',{exact:true}).waitFor();
    for (const sort of ['quartile','impactFactor','citeScore','scopus','onos']) {
      const header = owner.locator(`[data-journal-sort="${sort}"]`);
      await header.press('Enter');
      assert.equal(await owner.locator('#journalResults button').first().textContent(),'Example Research Journal');
    }
    await owner.locator('[data-journal-sort="ESCI"]').click();
    assert.equal(await owner.locator('#journalResults button').first().textContent(),'Example Methods Journal');
    await owner.locator('[data-journal-sort="citeScore"]').click();
    const citationHeader=owner.locator('th').filter({has:owner.locator('[data-journal-sort="citeScore"]')});
    assert.equal(await citationHeader.getAttribute('aria-sort'),'descending');
    await owner.locator('[data-journal-sort="citeScore"]').press('Enter');
    assert.equal(await citationHeader.getAttribute('aria-sort'),'ascending');
    await owner.locator('#journalCombineSort').check();
    await owner.locator('[data-journal-sort="publisher"]').click();
    assert.match(await owner.locator('#journalOrderContext').innerText(),/1\. CiteScore.*2\. Publisher/);
    assert.equal(await citationHeader.getAttribute('aria-sort'),'ascending');
    await owner.locator('#journalResetSort').click();
    await owner.locator('#journalOnos').selectOption('listed');
    assert.equal(await owner.locator('#journalCount').textContent(),'1 of 4 journals');
    await owner.getByRole('button',{name:'My private list (2)',exact:true}).click();
    await owner.locator('#journalCount').getByText('2 of 2 journals',{exact:true}).waitFor();
    assert.equal(await owner.getByText('AHCI',{exact:true}).count(),0);
    assert.equal(await owner.locator('#journalResults td[data-label="SSCI"] [aria-label="Listed"]').count(),1);
    assert.equal(await owner.locator('#journalResults td[data-label="ESCI"] [aria-label="Listed"]').count(),1);
    assert.equal(await owner.getByText('ONOS APC list',{exact:true}).count(),1);
    assert.equal(await owner.getByText('3.2',{exact:true}).count(),1);
    assert.equal(await owner.getByText('5.0',{exact:true}).count(),1);
    assert.equal(await owner.getByText('NA',{exact:true}).count(),1);
    const shortlistDownload = owner.waitForEvent('download');
    await owner.locator('#journalExport').click();
    const shortlistFile = await shortlistDownload;
    assert.equal(shortlistFile.suggestedFilename(),'journal-shortlist.csv');
    const shortlistCsv = await require('node:fs/promises').readFile(await shortlistFile.path(),'utf8');
    assert.match(shortlistCsv.split('\r\n')[0],/"First decision source"/);
    assert.match(shortlistCsv.split('\r\n')[0],/"First decision availability"/);
    assert.match(shortlistCsv,/"Could not verify"/);
    assert.match(shortlistCsv,/"14 days","https:\/\/example.com\/journal"/);
    await owner.locator('#journalIndex').selectOption('@wos');
    assert.equal(await owner.locator('#journalCount').textContent(),'2 of 2 journals');
    await owner.locator('#journalIndex').selectOption('SSCI');
    assert.equal(await owner.locator('#journalCount').textContent(),'1 of 2 journals');
    await owner.locator('#journalIndex').selectOption('');
    await owner.getByRole('button',{name:'Example Methods Journal',exact:true}).waitFor();
    const q1=owner.locator('[data-journal-quartile="scopus"][value="Q1"]');
    const q2=owner.locator('[data-journal-quartile="scopus"][value="Q2"]');
    await q1.check();
    assert.equal(await owner.locator('#journalCount').textContent(),'1 of 2 journals');
    await q2.check();
    assert.equal(await owner.locator('#journalCount').textContent(),'2 of 2 journals');
    await q1.uncheck();
    assert.equal(await owner.locator('#journalCount').textContent(),'1 of 2 journals');
    await q2.uncheck();
    for(const width of [320,1440]) for(const theme of ['light','dark']){
      await owner.setViewportSize({width,height:900});
      await owner.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
      await owner.locator('#journalSearch').fill('accessibility');
      await owner.locator('#journalCount').getByText('1 of 2 journals',{exact:true}).waitFor();
      await owner.locator('#journalIndex').selectOption('Scopus');
      await q1.check();
      await owner.getByRole('button',{name:'Example Research Journal',exact:true}).click();
      const detail=owner.getByRole('dialog',{name:'Example Research Journal'});
      await detail.getByText('$3,800',{exact:true}).waitFor();
      await detail.locator('.journal-speed-detail dd').filter({hasText:/^5\.4%/}).waitFor();
      await detail.getByRole('link',{name:'Publisher source'}).waitFor();
      await detail.getByText('Previously recorded figures',{exact:true}).click();
      await detail.getByText('Acceptance rate · 5.40%',{exact:true}).waitFor();
      assert.equal(await detail.getByRole('link',{name:'Open journal website'}).getAttribute('href'),'https://example.com/journal');
      const overflow = await owner.evaluate(()=>({
        width:innerWidth,scroll:document.documentElement.scrollWidth,
        elements:[...document.querySelectorAll('#view *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1)
          .slice(0,8).map(el=>[el.tagName,el.id,String(el.className),Math.round(el.getBoundingClientRect().right)]),
      }));
      assert.ok(overflow.scroll<=overflow.width+1,JSON.stringify(overflow));
      assert.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await owner.keyboard.press('Escape');
      await owner.locator('#journalSearch').fill('');
      await owner.locator('#journalIndex').selectOption('');
      await q1.uncheck();
    }
    await owner.getByRole('button',{name:'IIT (BHU) APC support (27)',exact:true}).click();
    assert.equal(await owner.locator('#apcRows > li').count(),25);
    await owner.locator('#apcNext').click();
    await owner.locator('#apcCount').getByText('Showing 26–27 of 27 titles',{exact:true}).waitFor();
    assert.equal(await owner.locator('#apcRows > li').count(),2);
    await owner.locator('#apcSearch').fill('12345679');
    await owner.locator('#apcRows').getByText('Example Research Journal',{exact:true}).waitFor();
    assert.equal(await owner.locator('#apcRows > li').count(),1);
    await owner.locator('#apcPublisher').selectOption('Other Provider');
    await owner.locator('#apcCount').getByText('No matching titles',{exact:true}).waitFor();
    assert.equal(await owner.locator('#cfpCheck').count(),0);
    await owner.getByRole('button',{name:'My private list (2)',exact:true}).click();
    await member.evaluate(()=>location.hash='journal-list');
    await member.getByRole('button',{name:'Akhil (1)',exact:true}).waitFor();
    await member.getByRole('button',{name:'All shortlisted journals (2)',exact:true}).waitFor();
    assert.equal(await member.getByText('Indexing needs review',{exact:true}).count(),2);
    await member.getByRole('button',{name:'Apoorva (1)',exact:true}).click();
    await member.getByRole('button',{name:'Apoorva journal',exact:true}).waitFor();
    assert.equal(await member.getByRole('button',{name:/My private list|Example Research Journal/}).count(),0);
    await member.getByRole('button',{name:'IIT (BHU) APC support (27)',exact:true}).click();
    await member.locator('#apcCount').getByText('Showing 1–25 of 27 titles',{exact:true}).waitFor();
    await owner.evaluate(()=>localStorage.setItem('academic-desk-gemini-key:owner','mock-key'));
    await owner.getByRole('button',{name:'Check for calls',exact:true}).click();
    const cfp=owner.getByRole('dialog',{name:'New journal calls for papers'});
    await cfp.getByRole('link',{name:'Planning Futures'}).waitFor();
    assert.match(await owner.locator('#cfpCounts').textContent(),/^3 of 3 sites attempted · 2 confirmed · 1 unconfirmed · 0 pending/);
    assert.match(await owner.locator('#cfpStatus').textContent(),/^1 new call\./);
    assert.match(await owner.locator('#cfpUsage').textContent(),/Gemini API requests sent.*tokens reported/);
    assert.ok(failedPublisherRequests>=3);
    assert.equal(workingPublisherRequests,2);
    assert.equal(await cfp.getByText(/Expired|Wrong publisher|Wrong year|Homepage only/).count(),0);
    await owner.keyboard.press('Escape');
    // Start a new rate window for the next simulated scan.
    await owner.evaluate(()=>localStorage.removeItem('trog-gemini-request-times'));
    await owner.getByRole('button',{name:'Check for calls',exact:true}).press('Enter');
    await cfp.getByRole('link',{name:'Design Futures'}).waitFor();
    assert.equal(await cfp.getByRole('link',{name:'Planning Futures'}).count(),0);
    await cfp.getByRole('button',{name:'Mark these as read'}).click();
    assert.equal(await cfp.count(),0);
    const bulkRequests = Number((await owner.locator('#cfpUsage').innerText()).match(/^\d+/)[0]);
    await owner.getByRole('button',{name:'Example Research Journal',exact:true}).click();
    await owner.getByRole('dialog',{name:'Example Research Journal'}).getByRole('button',{name:'Check this journal'}).click();
    await owner.locator('#cfpCounts').getByText('1 of 1 sites attempted · 1 confirmed · 0 unconfirmed · 0 pending.',{exact:true}).waitFor();
    assert.equal(await cfp.count(),0);
    const sentBeforeResume = sentCfp.length;
    await owner.getByRole('button',{name:'Resume pending checks (1)',exact:true}).press('Enter');
    await owner.locator('#cfpStatus').getByText('0 new calls.',{exact:true}).waitFor();
    await owner.locator('#cfpCounts').getByText('3 of 3 sites attempted · 2 confirmed · 1 unconfirmed · 0 pending.',{exact:true}).waitFor();
    assert.ok(sentCfp.slice(sentBeforeResume).every(names=>names.join()==='Akhil journal'));
    assert.equal(await cfp.count(),0);
    await owner.evaluate(()=>localStorage.removeItem('trog-gemini-request-times'));
    rateLimited = true;
    await owner.getByRole('button',{name:'Resume pending checks (1)',exact:true}).click();
    await owner.locator('#cfpStatus').getByText(/quota limit/).waitFor();
    assert.match(await owner.locator('#cfpCounts').textContent(),/3 of 3 sites attempted · 2 confirmed · 1 unconfirmed/);
    assert.equal(Number((await owner.locator('#cfpUsage').innerText()).match(/^\d+/)[0]),bulkRequests+sentCfp.length-sentBeforeResume);
    assert.equal(await owner.locator('#cfpMeter').getAttribute('value'),'3');
    rateLimited = false;
    holdCfp = true;
    await owner.getByRole('button',{name:'Resume pending checks (1)',exact:true}).click();
    await owner.getByRole('button',{name:'Pause CFP check',exact:true}).click();
    await owner.locator('#cfpStatus').getByText(/Check paused/).waitFor();
    await owner.getByRole('button',{name:'Resume pending checks (1)',exact:true}).waitFor();
    holdCfp = false;
    const savedUsage = await owner.locator('#cfpUsage').innerText();
    await owner.evaluate(async()=>{
      const {getAuth}=await import('https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js');
      sessionStorage.setItem('test-google-session',JSON.stringify(getAuth().currentUser));
    });
    await owner.reload();
    await owner.locator('#cfpStatus').getByText(/Check paused/).waitFor();
    assert.equal(await owner.locator('#cfpUsage').innerText(),savedUsage);
    const beforeRecovery = sentCfp.length;
    await owner.evaluate(()=>localStorage.removeItem('trog-gemini-request-times'));
    recoverUnavailable = true;
    await owner.getByRole('button',{name:'Resume pending checks (1)',exact:true}).click();
    await owner.locator('#cfpCounts').getByText('3 of 3 sites attempted · 3 confirmed · 0 unconfirmed · 0 pending.',{exact:true}).waitFor();
    assert.deepEqual(sentCfp.slice(beforeRecovery),[['Akhil journal']]);
    assert.equal(Number((await owner.locator('#cfpUsage').innerText()).match(/^\d+/)[0]),Number(savedUsage.match(/^\d+/)[0])+1);
    assert.ok(await owner.locator('#cfpRetry').isHidden());
    await owner.evaluate(()=>sessionStorage.removeItem('test-google-session'));
    await owner.getByRole('button',{name:'Add from website',exact:true}).click();
    const journalEditor=owner.getByRole('dialog',{name:'Add journal from website'});
    await journalEditor.getByLabel('Official journal website').fill('https://example.com/journal');
    await journalEditor.getByRole('button',{name:'Read website'}).click();
    await journalEditor.getByText('Review the extracted fields.',{exact:false}).waitFor();
    assert.equal(await journalEditor.getByLabel('Journal name').inputValue(),'Website Evidence Journal');
    assert.equal(await journalEditor.getByLabel('Indexing',{exact:true}).inputValue(),'SCIE');
    assert.equal(await journalEditor.getByLabel('CiteScore',{exact:true}).inputValue(),'');
    await journalEditor.getByLabel('Save to').selectOption('additions');
    await journalEditor.getByRole('button',{name:'Save journal',exact:true}).click();
    await owner.getByRole('button',{name:'Website Evidence Journal',exact:true}).waitFor();
    await member.evaluate(async()=>{
      const {getAuth}=await import('https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js');
      sessionStorage.setItem('test-google-session',JSON.stringify(getAuth().currentUser));
    });
    await member.reload();
    await member.getByRole('button',{name:'Lab additions (1)',exact:true}).click();
    await member.getByRole('button',{name:'Website Evidence Journal',exact:true}).waitFor();
    await member.evaluate(()=>sessionStorage.removeItem('test-google-session'));
    await owner.getByRole('button',{name:'My private list (2)',exact:true}).waitFor();
    await owner.evaluate(()=>localStorage.removeItem('academic-desk-gemini-key:owner'));
    await Promise.all([owner,member].map(page=>page.locator('#nav a[href="#lab"]').click()));
    console.log('PASS shared and private Journal Lists, source review, CFP filtering and duplicate alerts, mobile and desktop, and member isolation');
    records.labMembers.member.phdProgress={rpecCommittee:[{role:'Supervisor',name:'Dr Harsimran Kaur',department:'Architecture'},{role:'Internal Member',name:'Dr Vishal Chettry',department:'Architecture'},{role:'External Member',name:'Dr Lakshay',department:'Mechanical Engineering'}],milestones:[
      {label:'Date of Registration',date:'2023-07-20',note:'Hidden source note'},
      {label:'RPEC 10',date:'2029-05-03'},
      {label:'RPEC 2',date:'2024-12-12'},
      {label:'RPEC 1',date:'2024-04-03'},
      {label:'Comprehensive Exam',date:'2024-12-12'},
      {label:'SOTA',date:''},
      {label:'RPEC date to confirm',date:'',candidateDates:['2024-04-03','2024-05-03'],needsConfirmation:true}],
      cumulativeScore:{label:'CPI',value:'9.20',note:'Latest supplied cumulative value; not a new CGPA calculation.'}};
    await owner.evaluate(()=>dispatchEvent(new Event('labMembers')));

    const greeting=owner.getByRole('region',{name:'Encouragement from TROG',exact:true});
    await greeting.waitFor();
    const openingMessage=await greeting.locator('p').innerText();
    assert.ok(openingMessage.length>10);
    await owner.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await greeting.getByText(openingMessage,{exact:true}).waitFor();
    assert.equal(await greeting.count(),1);
    await greeting.getByRole('button',{name:'Dismiss encouragement',exact:true}).click();
    await owner.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await owner.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await greeting.count(),0);
    await owner.locator('#nav a[href="#members"]').click();
    await owner.locator('#nav a[href="#lab"]').click();
    await greeting.waitFor();
    assert.notEqual(await greeting.locator('p').innerText(),openingMessage);

    await owner.getByText('Administrator controls',{exact:true}).click();
    await owner.getByRole('button',{name:'Add lab member',exact:true}).click();
    let enrolment=owner.getByRole('dialog',{name:'Add lab member',exact:true});
    await enrolment.getByLabel('Display name',{exact:true}).fill('New test colleague');
    await enrolment.getByLabel('Google account email',{exact:true}).fill('new@example.test');
    await enrolment.getByRole('button',{name:'Add member',exact:true}).click();
    await enrolment.waitFor({state:'detached'});
    const newId=records.labGoogleAccess['new@example.test'].memberId;
    assert.equal(records.labMembers[newId].displayName,'New test colleague');
    assert.equal(await member.getByRole('button',{name:'Add lab member',exact:true}).count(),0);
    await owner.getByRole('button',{name:'Add lab member',exact:true}).click();
    enrolment=owner.getByRole('dialog',{name:'Add lab member',exact:true});
    await enrolment.getByLabel('Display name',{exact:true}).fill('Duplicate');
    await enrolment.getByLabel('Google account email',{exact:true}).fill('new@example.test');
    await enrolment.getByRole('button',{name:'Add member',exact:true}).click();
    await enrolment.getByRole('status').getByText(/already on the lab roster/).waitFor();
    await enrolment.getByRole('button',{name:'Close member form',exact:true}).click();
    const nameField=owner.locator('[data-member-name="'+newId+'"]');
    await nameField.fill('Updated test colleague');
    await nameField.locator('..').locator('..').getByRole('button',{name:'Save',exact:true}).click();
    await owner.waitForFunction(id=>document.querySelector('[data-member-name="'+id+'"]').value==='Updated test colleague',newId);
    assert.equal(records.labMembers[newId].displayName,'Updated test colleague');
    owner.once('dialog',dialog=>dialog.accept());
    await nameField.locator('..').locator('..').getByRole('button',{name:'Remove',exact:true}).click();
    await nameField.waitFor({state:'detached'});
    assert.equal(records.labMembers[newId],undefined);
    assert.equal(records.labGoogleAccess['new@example.test'].memberId,newId);
    const removedClient=clients[2];
    await removedClient.locator('.compact-profile summary').click();await removedClient.getByRole('button',{name:'Sign out of lab'}).click();
    await removedClient.evaluate(()=>window.testUid='new');await removedClient.locator('#googleLabSignIn').click();
    await removedClient.locator('#labSignInStatus').getByText(/outside the lab roster/).waitFor();
    await removedClient.evaluate(()=>window.testUid='member');await removedClient.locator('#googleLabSignIn').click();await removedClient.locator('#addLabEvent').waitFor();
    await owner.locator('#nav a[href="#members"]').click();
    await owner.locator('[data-profile-uid="member"]').click();
    await owner.locator('.member-profile-manuscripts').getByText('Existing member manuscript',{exact:true}).waitFor();
    assert.equal(Object.values(records.labUpdates).filter(item=>item.sourceSubmissionId==='legacy-manuscript').length,1);
    await member.locator('#nav a[href="#submissions"]').click();
    await member.locator('.pipeline-row').filter({hasText:'Existing member manuscript'}).getByRole('button',{name:'Edit',exact:true}).click();
    const legacyEditor=member.getByRole('dialog',{name:'Edit manuscript',exact:true});
    assert.equal(await legacyEditor.getByLabel('Current status',{exact:true}).inputValue(),'Full Paper Submitted');
    assert.equal(await legacyEditor.getByLabel('Submission step').inputValue(),'Earlier record');
    await legacyEditor.getByRole('button',{name:'Close manuscript',exact:true}).click();
    await member.getByRole('button',{name:'Add manuscript',exact:true}).click();
    let manuscript = member.getByRole('dialog',{name:'Add manuscript',exact:true});
    await manuscript.getByLabel('Manuscript title',{exact:true}).fill('Shared research manuscript');
    const workflows = {
      'Journal Paper':['Preparation','Manuscript review','Publication'],
      'Book Chapter':['Preparation','Chapter proposal','Chapter review','Publication'],
      'Conference Paper':['Preparation','Abstract','Full paper','Camera-ready paper','Presentation','Publication'],
      'Poster':['Preparation','Abstract','Poster review','Presentation'],
      'Proposal':['Preparation','Proposal review'],
    };
    assert.deepEqual(await manuscript.locator('[name=workflowType] option').allTextContents(),Object.keys(workflows));
    for(const [type,expected] of Object.entries(workflows)) {
      await manuscript.getByLabel('Work type',{exact:true}).selectOption(type);
      assert.deepEqual(await manuscript.locator('[name=submissionStep] option').allTextContents(),expected);
      assert.deepEqual(await manuscript.locator('[name=stage] option').allTextContents(),['Choose status','Drafting']);
    }
    await manuscript.getByLabel('Work type',{exact:true}).selectOption('Conference Paper');
    await manuscript.getByLabel('Submission step').selectOption('Abstract');
    await manuscript.getByLabel('Current status').selectOption('Conference Paper Abstract Accepted');
    await manuscript.getByLabel('Submission step').selectOption('Full paper');
    assert.equal(await manuscript.getByLabel('Current status').inputValue(),'','Moving to full paper requires its own status');
    assert.equal(await manuscript.getByLabel('Abstract status',{exact:true}).count(),0,'Only the main workflow sets the status');
    await manuscript.getByLabel('Current status',{exact:true}).selectOption('Conference Paper Submitted');
    await manuscript.getByRole('button',{name:'Save manuscript',exact:true}).click();
    const publicManuscript = owner.locator('.member-profile-manuscripts .pipeline-row').filter({hasText:'Shared research manuscript'});
    await publicManuscript.waitFor();
    const savedWorkflow = Object.values(records.labUpdates).find(item=>item.title==='Shared research manuscript');
    assert.equal(savedWorkflow.workflowType,'Conference Paper');
    assert.equal(savedWorkflow.stage,'Conference Paper Submitted');
    assert.equal(savedWorkflow.submissionStep,'Full paper');

    assert.equal(await publicManuscript.getByRole('button',{name:'Edit',exact:true}).count(),1);
    assert.equal(await publicManuscript.getByRole('button',{name:'Details',exact:true}).count(),0);
    assert.equal(await publicManuscript.getByRole('button',{name:'Edit',exact:true}).locator('svg').count(),1);
    assert.equal(await publicManuscript.getByRole('button',{name:'Move to Bin',exact:true}).locator('svg').count(),1);
    await member.locator('.pipeline-row').filter({hasText:'Shared research manuscript'}).getByRole('button',{name:'Edit',exact:true}).click();
    manuscript=member.getByRole('dialog',{name:'Edit manuscript',exact:true});
    await manuscript.getByLabel('Current status',{exact:true}).selectOption('Conference Paper Accepted');
    await manuscript.getByRole('button',{name:'Save manuscript',exact:true}).click();
    const achievedManuscript = owner.locator('.member-achievements .pipeline-row').filter({hasText:'Shared research manuscript'});
    await achievedManuscript.getByText(/Conference Paper · Full paper · Accepted/).waitFor();
    await achievedManuscript.getByText('By Test member',{exact:true}).waitFor();
    await achievedManuscript.getByRole('button',{name:'Shared research manuscript',exact:true}).focus();
    await owner.keyboard.press('Enter');
    const details = owner.getByRole('dialog',{name:'Manuscript details',exact:true});
    await details.getByRole('heading',{name:'Shared research manuscript',exact:true}).waitFor();
    assert.equal(await details.locator('input,select:not([aria-label="Citation format"]),textarea').count(),0);
    await details.getByRole('button',{name:'Edit manuscript',exact:true}).click();
    await owner.getByRole('dialog',{name:'Edit manuscript',exact:true}).getByLabel('Manuscript title',{exact:true}).waitFor();
    await owner.getByRole('dialog',{name:'Edit manuscript',exact:true}).getByRole('button',{name:'Close manuscript',exact:true}).click();
    assert.equal(await owner.locator('#labMemberProfile').getByText('Shared research manuscript',{exact:true}).count(),1);
    assert.equal(await owner.locator('.member-profile-manuscripts').getByText('Shared research manuscript',{exact:true}).count(),0);
    await member.locator('.pipeline-row').filter({hasText:'Shared research manuscript'}).getByRole('button',{name:'Edit',exact:true}).click();
    manuscript=member.getByRole('dialog',{name:'Edit manuscript',exact:true});
    const concurrentlyEdited = Object.values(records.labUpdates).find(item=>item.title==='Shared research manuscript');
    concurrentlyEdited.editRevision++;
    await manuscript.getByLabel('Manuscript title',{exact:true}).fill('Stale edit must not overwrite');
    await manuscript.getByRole('button',{name:'Save manuscript',exact:true}).click();
    await manuscript.getByRole('status').getByText(/changed elsewhere/).waitFor();
    assert.equal(concurrentlyEdited.title,'Shared research manuscript');
    await manuscript.getByRole('button',{name:'Close manuscript',exact:true}).click();
    await member.locator('.pipeline-row').filter({hasText:'Shared research manuscript'}).getByRole('button',{name:'Move to Bin',exact:true}).click();
    await achievedManuscript.waitFor({state:'detached'});
    const originalCount = Object.values(records.labUpdates).filter(item=>item.sourceSubmissionId==='legacy-manuscript').length;
    await member.locator('#nav a[href="#submissions"]').click();
    assert.equal(originalCount,1);
    await owner.locator('#nav a[href="#lab"]').click();
    await member.locator('#nav a[href="#lab"]').click();
    assert.equal(await owner.locator('#nav a[href="#reports"]').count(),0);

    await member.locator('#nav a[href="#lab"]').click();
    await member.locator('#addLabEvent').click();
    const grantForm = member.locator('.lab-compose[open]');
    await grantForm.locator('[name=title]').fill('Research grant test');
    await grantForm.locator('[name=type]').selectOption('Research Grant');
    await grantForm.locator('[name=date]').fill('2099-06-15');
    await grantForm.locator('[type=submit]').click();
    await owner.locator('#nav a[href="#events"]').click();
    const grant = Object.values(records.labEvents).find(event => event.title === 'Research grant test');
    const due = new Date(); due.setDate(due.getDate()+2);
    grant.deadlines = [{id:'grant-deadline',type:'Grant application',date:due.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}),status:'Pending'}];
    for (const page of [owner,member]) await page.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await owner.locator('#nav a[href="#funding"]').click();
    await owner.getByText('Research grant test',{exact:true}).waitFor();
    await owner.locator('#nav a[href="#journals"]').click();
    await owner.locator('#pageTitle').getByText('Articles',{exact:true}).waitFor();
    assert.equal(await owner.getByText('Research grant test',{exact:true}).count(),0);
    await owner.locator('#nav a[href="#lab"]').click();

    await owner.locator('[data-lab-filter="week"] strong').getByText('1',{exact:true}).waitFor();
    await member.locator('#trogMascot').click();
    const mascotGuide = member.getByRole('dialog',{name:'TROG Guide',exact:true});
    await mascotGuide.getByText('Hello, Test member!',{exact:true}).waitFor();
    await mascotGuide.locator('.mascot-next').getByText('Research grant test',{exact:true}).waitFor();
    await mascotGuide.getByRole('button',{name:'Open deadline',exact:true}).click();
    await member.locator('#detailDialog[open]').waitFor();
    await member.keyboard.press('Escape');
    await member.evaluate(() => localStorage.setItem('academic-desk-gemini-key','legacy-test-key'));
    await member.locator('#nav a[href="#calendar"]').click();
    await member.getByText('More actions',{exact:true}).click();
    await member.getByRole('button',{name:'Import link or image with AI'}).click();
    await member.locator('[name=image]').setInputFiles({name:'poster.png',mimeType:'image/png',buffer:Buffer.from('test poster')});
    await member.route('https://generativelanguage.googleapis.com/**', route => {
      assert.equal(route.request().headers()['x-goog-api-key'],'member-test-key');
      return route.fulfill({json:{outputs:[{type:'text',text:JSON.stringify({title:'Member poster',deadlines:[]})}]}});
    });
    member.once('dialog',dialog => dialog.accept('member-test-key'));
    await member.getByRole('button',{name:'Create draft'}).click();
    await member.locator('#eventDialog[open]').waitFor();
    assert.equal(await member.locator('#eventForm [name=title]').inputValue(),'Member poster');
    assert.equal(await member.evaluate(()=>localStorage.getItem('academic-desk-gemini-key:new-google-uid')),'member-test-key');
    await member.keyboard.press('Escape');
    await member.locator('#nav a[href="#lab"]').click();
    if (!(await owner.locator('body').evaluate(body => body.classList.contains('dark')))) await owner.locator('#themeToggle').click();
    const measureContrast = selector => owner.evaluate(selector => {
      const luminance = color => {
        const [r,g,b] = color.match(/[\d.]+/g).slice(0,3).map(Number).map(value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return .2126*r + .7152*g + .0722*b;
      };
      return Array.from(document.querySelectorAll(selector), label => {
        let background = label;
        while (getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)') background = background.parentElement;
        const a = luminance(getComputedStyle(label).color), b = luminance(getComputedStyle(background).backgroundColor);
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      });
    },selector);
    const contrast = await measureContrast('.lab-section-jump, .lab-grid .section-head h2');
    assert.equal(contrast.length,6);
    assert.ok(Math.min(...contrast)>=4.5);
    console.log('PASS dark dashboard label contrast, minimum '+Math.min(...contrast).toFixed(1)+':1');
    await require('./dashboard-design.cjs')(owner,records,measureContrast);
    await require('./workspace-design.cjs')(owner,records,measureContrast);
    await require('./workflow-design.cjs')(owner,records,measureContrast);


    for (let n = 0; n < 6; n++) records.labAnnouncements[n] = {title:'Lab notice ' + n,authorId:'owner',createdAt:n+1};
    await owner.evaluate(() => dispatchEvent(new Event('labAnnouncements')));
    assert.equal(await owner.locator('#lab-announcements').count(),0);
    await owner.locator('#announcementIcon').click();
    await owner.getByRole('dialog',{name:'Lab announcements',exact:true}).waitFor();
    assert.equal(await owner.locator('#lab-announcements .lab-item').count(),6);
    await owner.getByRole('button',{name:'Close announcements'}).click();
    await member.locator('#addLabEvent').click();
    const form = member.getByRole('dialog',{name:'Add shared event'});
    await form.getByLabel('Event title').fill('Two-session test');
    await form.getByRole('button',{name:'Share event'}).click();
    assert.equal(await form.getByLabel('Event title').inputValue(),'Two-session test');
    await form.getByLabel('Event date').fill('2027-09-03');
    await form.getByRole('button',{name:'Share event'}).click();
    for(const page of [member,owner]){
      await page.locator('#lab-common-calendar').getByText('Two-session test',{exact:true}).first().waitFor();
    }

    await member.locator('#addLabReminder').click();
    const reminder = member.getByRole('dialog',{name:'Add lab reminder'});
    const sourceValue=await reminder.locator('[name=source] option').evaluateAll(options=>options.find(option=>option.value&&JSON.parse(option.value).sourceDate==='2027-09-03'&&JSON.parse(option.value).sourceKind==='event').value);
    await reminder.getByLabel('Use a calendar date').selectOption(sourceValue);
    await reminder.getByLabel('Days before source date').fill('0');
    assert.equal(await reminder.getByLabel('Remind on').inputValue(),'2027-09-03');
    assert.match(await reminder.getByLabel('Reminder title').inputValue(),/Two-session test/);
    await reminder.getByLabel('Reminder notes').fill('Bring the abstract.');
    await reminder.getByRole('button',{name:'Save reminder'}).click();
    await owner.locator('#lab-upcoming-reminders').getByText(/Bring the abstract/).waitFor();
    for (const [id,heading,label,action] of [
      ['addLabAnnouncement','Post announcement','Headline','Post announcement'],
      ['addLabUpdate','Add academic activity','Entry title','Share entry']
    ]) {
      if (id === 'addLabAnnouncement') await member.locator('#announcementIcon').click();
      await member.locator('#'+id).click();
      const editor = member.getByRole('dialog',{name:heading});
      await editor.getByLabel(label).fill('New ' + heading);
      if (id === 'addLabUpdate') {
        const labels = await editor.locator('[name=stage] option').allTextContents();
        assert.equal(labels.length,new Set(labels).size);
        await editor.getByLabel('Research stage').selectOption('Paper Drafting');
        await editor.getByLabel('Progress and next steps').fill('Detailed research notes and source references should remain available in details, not on dashboard cards.');
      }
      await editor.getByRole('button',{name:action}).click();
      await editor.waitFor({state:'detached'});
      if (id === 'addLabAnnouncement') await member.getByRole('button',{name:'Close announcements'}).click();
    }
    await owner.locator('#lab-research-activity').getByText('Paper Drafting',{exact:true}).waitFor();
    for (const page of [owner,member]) {
      const activity=page.locator('#lab-research-activity');
      assert.equal(await activity.getByText(/Detailed research notes/).count(),0);
      await activity.getByRole('button',{name:'New Add academic activity',exact:true}).click();
      await page.getByRole('dialog',{name:'New Add academic activity',exact:true}).getByText(/Detailed research notes/).waitFor();
      await page.keyboard.press('Escape');
    }
    const phone = clients[2];
    await phone.setViewportSize({width:390,height:844});
    await phone.locator('#nav a[href="#events"]').evaluate(link=>link.click());
    await phone.locator('#eventRows').getByText('Two-session test',{exact:true}).waitFor();
    assert.equal(await phone.locator('#eventRows .badge').getByText('DEMO',{exact:true}).count(),0);
    await phone.goto(origin+'/#dashboard');
    await phone.waitForURL('**/#lab');
    const calendar = owner.locator('#lab-common-calendar');
    const direct = calendar.locator('.lab-item').filter({hasText:'Two-session test'});
    const memberCalendar = member.locator('#lab-common-calendar .lab-item').filter({hasText:'Two-session test'});
    assert.equal(await direct.getByRole('button',{name:'+ Deadline',exact:true}).count(),0);
    assert.equal(await direct.getByRole('button',{name:'Details',exact:true}).count(),0);
    const sharedEvent=Object.values(records.labEvents).find(record=>record.title==='Two-session test');
    sharedEvent.deadlines=[
      {id:'first-abstract',type:'Abstract submission',date:'2099-06-15',status:'Pending'},
      {id:'duplicate-abstract',type:'Abstract submission',date:'2099-06-15',status:'Pending'}
    ];
    for(const page of [owner,member]) await page.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await direct.getByRole('button',{name:'Two-session test',exact:true}).click();
    assert.equal(await owner.locator('#detailDialog .shared-deadline-row').count(),1,'Repeated type/date appears only once');
    await owner.getByRole('button',{name:'Edit Abstract submission on 2099-06-15',exact:true}).click();
    let editor=owner.getByRole('dialog',{name:'Edit deadline',exact:true});
    await editor.getByLabel('Due date').fill('2099-06-16');
    await editor.getByRole('button',{name:'Save deadline',exact:true}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    const savedEvent=()=>Object.values(records.labEvents).find(record=>record.title==='Two-session test');
    assert.equal(savedEvent().deadlines.length,1,'Editing also removes the legacy duplicate');
    assert.equal(savedEvent().deadlines[0].date,'2099-06-16');
    assert.equal(savedEvent().deadlines[0].id,'first-abstract');
    await owner.getByRole('button',{name:'Add deadline',exact:true}).click();
    editor=owner.getByRole('dialog',{name:'Add deadline',exact:true});
    await editor.getByLabel('Due date').fill('2099-06-16');
    await editor.getByRole('button',{name:'Save deadline',exact:true}).click();
    await editor.getByRole('status').getByText(/already exist/).waitFor();
    assert.equal(savedEvent().deadlines.length,1);
    // A different deadline type on the same day remains legitimate.
    await editor.getByLabel('Deadline type').selectOption('Full paper submission');
    await editor.getByRole('button',{name:'Save deadline',exact:true}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    assert.equal(savedEvent().deadlines.length,2);
    await owner.getByRole('button',{name:'Edit Full paper submission on 2099-06-16',exact:true}).click();
    editor=owner.getByRole('dialog',{name:'Edit deadline',exact:true});
    await editor.getByLabel('Deadline type').selectOption('Abstract submission');
    await editor.getByRole('button',{name:'Save deadline',exact:true}).click();
    await editor.getByRole('status').getByText(/already exist/).waitFor();
    await editor.getByLabel('Deadline type').selectOption('Full paper submission');
    await editor.getByLabel('Deadline status').selectOption('Completed');
    for (const width of [390,1440]) for (const theme of ['light','dark']) {
      await owner.setViewportSize({width,height:844});
      await owner.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click();},theme);
      const fits=await editor.evaluate(dialog=>{
        const bounds=dialog.getBoundingClientRect();
        return bounds.left>=0&&bounds.right<=innerWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1;
      });
      assert.ok(fits,'Deadline editor must fit at '+width+'px in '+theme);
      await editor.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-deadline-editor-'+width+'-'+theme+'.png')});
    }
    await editor.getByRole('button',{name:'Save deadline',exact:true}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    assert.equal(savedEvent().deadlines.find(row=>row.type==='Full paper submission').status,'Completed');
    await owner.getByRole('button',{name:'Edit Full paper submission on 2099-06-16',exact:true}).click();
    owner.once('dialog',dialog=>dialog.accept());
    await owner.getByRole('button',{name:'Remove deadline',exact:true}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    assert.equal(savedEvent().deadlines.length,1);
    await owner.locator('#detailDialog').getByRole('button',{name:'Add deadline',exact:true}).click();
    const deadlineEditor = owner.getByRole('dialog',{name:'Add deadline',exact:true});
    await deadlineEditor.getByLabel('Deadline type').selectOption('Grant application');
    await deadlineEditor.getByLabel('Due date').fill('2099-06-15');
    await deadlineEditor.getByRole('button',{name:'Cancel',exact:true}).click();

    for (const [page, row] of [[owner,direct],[member,memberCalendar]]) {
      await row.getByRole('button',{name:'Two-session test',exact:true}).click();
      assert.equal(await page.getByLabel('Work type',{exact:true}).inputValue(),'Planning',
        'A member without a status must see Targeting without switching work type');
      await page.getByLabel('My event status').selectOption('Targeting');
      await page.getByRole('button',{name:'Save my status'}).click();
      await page.getByText('Status saved.',{exact:true}).waitFor();
      await page.keyboard.press('Escape');
    }
    await direct.getByText('Targeting · Test member',{exact:true}).waitFor();
    await memberCalendar.getByText('Targeting · Test owner',{exact:true}).waitFor();
    assert.deepEqual(Object.values(records.labUpdates).filter(record=>record.kind==='event-progress'&&record.status==='Targeting')
      .map(record=>record.authorId).sort(),['member','owner']);
    await memberCalendar.getByRole('button',{name:'Two-session test',exact:true}).click();
    await member.getByRole('button',{name:'Clear status',exact:true}).click();
    await member.getByText('Status cleared.',{exact:true}).waitFor();
    assert.ok(Object.values(records.labUpdates).some(record=>record.kind==='event-progress'&&record.authorId==='owner'&&record.status==='Targeting'));
    await member.keyboard.press('Escape');
    console.log('PASS two members targeting independently, clearing only own status, compact activity cards with shared details, deadline deduplication/edit/status/remove');
    await memberCalendar.getByRole('button',{name:'Two-session test',exact:true}).click();
    await member.getByLabel('Work type',{exact:true}).selectOption('Conference Paper');
    await member.getByLabel('Submission step').selectOption('Full paper');
    await member.getByLabel('My event status').selectOption('Conference Paper Submitted');
    await member.getByRole('button',{name:'Save my status'}).click();
    await member.getByText('Status saved.',{exact:true}).waitFor();
    await member.keyboard.press('Escape');
    await memberCalendar.getByText('Targeting · Test owner',{exact:true}).waitFor();
    await owner.locator('#nav a[href="#deadlines"]').click();
    await owner.getByRole('button').filter({hasText:'Two-session test'}).waitFor();
    await owner.locator('#nav a[href="#lab"]').click();
    await member.locator('#nav a[href="#submissions"]').click();
    await member.locator('.panel').filter({has:member.getByRole('heading',{name:'My shared lab submissions'})}).getByText('Two-session test',{exact:true}).waitFor();
    await member.locator('#nav a[href="#lab"]').click();

    await direct.getByText('Conference Paper · Full paper · Submitted · Test member',{exact:true}).waitFor();
    await owner.locator('[data-lab-filter="all"]').click();
    const taggedRow = direct;
    assert.deepEqual((await taggedRow.locator('.event-member-tag').allTextContents()).sort(),
      ['Conference Paper · Full paper · Submitted · Test member','Targeting · Test owner']);
    assert.equal(await owner.locator('.lab-directory').count(),0);
    await owner.locator('#nav a[href="#members"]').click();
    await owner.locator('[data-profile-uid="member"]').click();
    assert.match(owner.url(), /#members\/member$/);
    assert.equal(await owner.getByRole('button',{name:'Add entry'}).count(),0);
    const profile = owner.getByRole('region',{name:'Test member',exact:true});
    await profile.getByRole('button',{name:'Export CV (PDF / print)',exact:true}).waitFor();
    await owner.evaluate(()=>dispatchEvent(new Event('beforeprint')));
    await owner.emulateMedia({media:'print'});
    await profile.locator('.member-cv-print').getByRole('heading',{name:'Test member',exact:true}).waitFor();
    await profile.locator('.member-cv-print').getByText('Comprehensive Exam',{exact:true}).waitFor();
    assert.equal(await profile.locator('.member-cv-header').isHidden(),true);
    await owner.emulateMedia({media:'screen'});
    await owner.evaluate(()=>dispatchEvent(new Event('afterprint')));
    assert.equal(await profile.getByText(/Detailed research notes/).count(),0);
    await profile.getByRole('button',{name:'New Add academic activity',exact:true}).click();
    await owner.getByRole('dialog',{name:'New Add academic activity',exact:true}).getByText(/Detailed research notes/).waitFor();
    await owner.keyboard.press('Escape');
    const reviews=profile.locator('.phd-reviews');
    await reviews.locator('summary').click();
    await reviews.getByText('9.20',{exact:true}).waitFor();
    const committee=reviews.getByRole('region',{name:'RPEC committee',exact:true});
    await committee.getByText('Dr Harsimran Kaur',{exact:true}).waitFor();
    await committee.getByText('Dr Vishal Chettry',{exact:true}).waitFor();
    await committee.getByText('Department of Mechanical Engineering',{exact:true}).waitFor();
    for(const department of ['Civil','Civil Engineering','Department of Civil Engineering']){
      records.labMembers.member.phdProgress.rpecCommittee[2].department=department;
      await owner.evaluate(()=>dispatchEvent(new Event('labMembers')));
      await committee.getByText('Department of Civil Engineering',{exact:true}).waitFor();
      assert.equal(await committee.getByText('Department of Department of Civil Engineering',{exact:true}).count(),0);
    }
    records.labMembers.member.phdProgress.rpecCommittee[2].department='Mechanical Engineering';
    await owner.evaluate(()=>dispatchEvent(new Event('labMembers')));
    await committee.getByText('Department of Mechanical Engineering',{exact:true}).waitFor();
    assert.equal(await committee.locator('dt').count(),3);
    assert.equal(await reviews.locator('.phd-score-note').count(),0);
    assert.equal(await reviews.getByText('Hidden source note',{exact:true}).count(),0);
    assert.equal(await reviews.getByText('Biannual RPEC progress reviews, Comprehensive Exam and State of the Art (SOTA).',{exact:true}).count(),0);
    await reviews.getByRole('row').filter({hasText:'Date of Registration'}).locator('time[datetime="2023-07-20"]').waitFor();
    assert.deepEqual((await reviews.locator('tbody th').allTextContents()).slice(0,6),['Date of Registration','Comprehensive Exam','SOTA','RPEC 1','RPEC 2','RPEC 10']);
    await reviews.getByRole('row').filter({hasText:'Compre'}).locator('time[datetime="2024-12-12"]').waitFor();
    await reviews.getByRole('row').filter({hasText:'SOTA'}).getByText('Not supplied',{exact:true}).waitFor();
    await reviews.locator('.phd-date-unconfirmed').getByText(/2024.*or.*2024.*confirm/).waitFor();
    assert.equal(await profile.locator('.member-achievements').getByText('RPEC 1',{exact:true}).count(),0);
    await owner.evaluate(()=>dispatchEvent(new Event('labMembers')));
    await owner.locator('#labMemberProfile .phd-reviews[open]').waitFor();
    for(const width of [320,390,1024,1440]) {
      await owner.setViewportSize({width,height:844});
      for(const theme of ['light','dark']) {
        if(await owner.locator('body').evaluate(body=>body.classList.contains('dark'))!==(theme==='dark'))await owner.locator('#themeToggle').click();
        assert.ok(await reviews.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        const positions=await reviews.evaluate(el=>{
          const a=el.querySelector('.phd-milestone-panel').getBoundingClientRect(),b=el.querySelector('.rpec-committee').getBoundingClientRect();
          return {side:b.left>=a.right-1&&Math.abs(b.top-a.top)<2,stack:b.top>=a.bottom-1};
        });
        assert.ok(width>1000?positions.side:positions.stack,'PhD sections at '+width+' in '+theme);
        const ratios=await measureContrast('.phd-milestone-panel h4,.rpec-committee h4,.rpec-committee dd strong,.rpec-committee dd span');
        assert.ok(ratios.length>=5&&Math.min(...ratios)>=4.5);
        if(width===320||width===1440)await reviews.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-phd-layout-'+width+'-'+theme+'.png')});
      }
    }
    await owner.setViewportSize({width:1440,height:900});

    await profile.getByRole('heading',{name:'Conference Paper · Full paper · Submitted (1)',exact:true}).waitFor();
    assert.equal(await profile.locator('.member-profile-events').getByRole('button',{name:'Two-session test'}).count(),1);
    await memberCalendar.getByRole('button',{name:'Two-session test',exact:true}).click();
    await member.getByLabel('Work type',{exact:true}).selectOption('Planning');
    await member.getByLabel('My event status').selectOption('Needs review');
    await member.getByRole('button',{name:'Save my status'}).click();
    await profile.getByRole('heading',{name:'Needs review (1)',exact:true}).waitFor();
    await member.getByLabel('Work type',{exact:true}).selectOption('Conference Paper');
    await member.getByLabel('Submission step').selectOption('Full paper');
    await member.getByLabel('My event status').selectOption('Conference Paper Accepted');
    await member.getByRole('button',{name:'Save my status'}).click();
    await profile.locator('.member-achievements').getByText('Conference Paper · Full paper · Accepted',{exact:true}).waitFor();
    assert.equal(await profile.getByText('Two-session test',{exact:true}).count(),1);
    assert.equal(await profile.locator('.member-profile-events').getByText('Two-session test',{exact:true}).count(),0);
    await profile.locator('.member-achievements').getByRole('button',{name:'Two-session test',exact:true}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    await owner.keyboard.press('Escape');

    await owner.locator('#pageTitle').getByText("Lab Members' Academic Portfolio",{exact:true}).waitFor();
    assert.equal(await profile.locator('.portfolio-header').count(),0);
    await member.keyboard.press('Escape');
    assert.equal(await profile.getByRole('heading',{name:'Conference Paper · Full paper · Submitted (1)',exact:true}).count(),0);
    await profile.locator('.member-achievements').getByRole('button',{name:'Two-session test'}).click();
    await owner.locator('#detailDialog[open]').waitFor();
    await owner.locator('#detailDialog .modal').click({position:{x:10,y:10}});
    assert.equal(await owner.locator('#detailDialog').evaluate(dialog=>dialog.open),true);
    await owner.mouse.click(1,1);
    await owner.locator('#detailDialog[open]').waitFor({state:'hidden'});
    await profile.locator('.member-achievements').getByRole('button',{name:'Two-session test'}).click();
    await owner.locator('#detailDialog[open]').waitFor();

    await owner.keyboard.press('Escape');
    for (let i=0;i<2;i++) {
      const ratios = await measureContrast('#labMemberProfile h2,#labMemberProfile h3,#labMemberProfile h4,#labMemberProfile .text-button');
      assert.ok(ratios.length >= 5 && Math.min(...ratios)>=4.5);
      await owner.locator('#themeToggle').click();
    }
    await profile.locator('[data-profile-uid="owner"]').click();
    await owner.locator('#labMemberProfile [data-profile-uid="owner"][aria-current="page"]').waitFor();
    await owner.locator('#nav a[href="#lab"]').click();
    assert.equal(await member.locator('.lab-directory').count(),0);
    await member.locator('#nav a[href="#members"]').click();
    await member.locator('[data-profile-uid="owner"]').click();
    await member.getByRole('region',{name:'Test owner',exact:true}).getByRole('button',{name:'Two-session test'}).waitFor();
    await member.locator('#labMemberProfile [data-profile-uid="member"]').click();
    await member.locator('#nav a[href="#lab"]').click();
    await member.locator('#nav a[href="#members"]').click();
    await member.locator('[data-profile-uid="member"]').click();
    await member.getByRole('button',{name:'Add entry'}).click();
    const achievementForm = member.locator('.lab-compose[open]');
    await achievementForm.locator('[name=title]').fill('Fieldwork fellowship');
    await achievementForm.locator('[name=stage]').selectOption('Grant awarded');
    await achievementForm.locator('[type=submit]').click();
    await owner.locator('#nav a[href="#members"]').click();
    await owner.locator('[data-profile-uid="member"]').click();
    await owner.locator('.member-achievements').getByText('Fieldwork fellowship').waitFor();
    await owner.locator('.member-achievements').getByText('New Add academic activity',{exact:true}).waitFor();
    assert.equal(await owner.locator('.member-achievements .portfolio-progress').count(),0);
    await owner.locator('.member-achievements').getByRole('heading',{name:/Achievements & academic activity/}).waitFor();
    await require('./portfolio-actions.cjs')(owner,member,records);

    await owner.locator('#nav a[href="#lab"]').click();
    await member.locator('#nav a[href="#lab"]').click();
    records.labAnnouncements.binOwned = {title:'Own deleted announcement',authorId:'member',bin:{id:'bin-owned',deletedAt:Date.now()}};
    records.labAnnouncements.binOther = {title:'Other deleted announcement',authorId:'owner',bin:{id:'bin-other',deletedAt:Date.now()}};
    await member.evaluate(() => dispatchEvent(new Event('labAnnouncements')));
    await member.locator('#nav a[href="#bin"]').click();
    await member.locator('#sharedBin').getByText('Own deleted announcement',{exact:true}).waitFor();
    assert.equal(await member.locator('#sharedBin').getByText('Other deleted announcement',{exact:true}).count(),0);
    member.once('dialog',dialog=>dialog.accept());
    await member.getByRole('button',{name:'Empty Shared lab Bin',exact:true}).click();
    await member.waitForFunction(()=>true);
    await member.evaluate(() => dispatchEvent(new Event('labAnnouncements')));
    await member.getByRole('button',{name:'Empty Shared lab Bin',exact:true}).waitFor();
    assert.equal(records.labAnnouncements.binOwned,undefined);
    assert.ok(records.labAnnouncements.binOther);
    await member.locator('#nav a[href="#lab"]').click();
    await owner.locator('#nav a[href="#deadlines"]').click();
    await owner.locator('#deadlineResults').getByRole('button').filter({hasText:'Two-session test'}).click();
    await owner.getByLabel('Work type',{exact:true}).selectOption('Proposal');
    await owner.getByLabel('Submission step').selectOption('Proposal review');
    await owner.getByLabel('My event status').selectOption('Proposal Submitted');
    await owner.getByRole('button',{name:'Save my status'}).click();
    await owner.keyboard.press('Escape');
    await owner.locator('#deadlineResults').getByRole('button').filter({hasText:'Two-session test'}).waitFor();
    await owner.locator('#nav a[href="#lab"]').click();
    await owner.locator('#lab-research-activity').getByText('Two-session test',{exact:true}).waitFor();
    assert.equal(await owner.locator('#lab-common-calendar').getByText('Two-session test',{exact:true}).count(),0);
    records.labEvents.wrap = {title:'20th International Conference on Human Development, Communication and Emerging Research Opportunities with a Very Long Event Title',date:'2099-06-15',authorId:'member',createdAt:10};
    await owner.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await owner.locator('#nav a[href="#calendar"]').click();
    await owner.locator('#calendarJumpDate').fill('2099-06-15');
    const inspector = owner.locator('#calendarDayDetails');
    await inspector.getByRole('button').filter({hasText:'20th International'}).waitFor();
    for (const width of [1100,1440,390]) {
      await owner.setViewportSize({width,height:900});
      const box = inspector.locator('[data-calendar-event="wrap"]');
      const fits = await box.evaluate(button => {
        const bounds = button.getBoundingClientRect(), author = button.querySelector('small').getBoundingClientRect();
        return getComputedStyle(button).display === 'block' && author.bottom <= bounds.bottom && button.scrollHeight <= button.clientHeight+1;
      });
      assert.ok(fits,'Calendar detail title and author must fit without clipping');
    }
    delete records.labEvents.wrap;
    await owner.evaluate(()=>dispatchEvent(new Event('labEvents')));
    await owner.setViewportSize({width:1440,height:900});
    await owner.locator('#nav a[href="#lab"]').click();
    await owner.locator('#lab-research-activity').getByText('Two-session test',{exact:true}).waitFor();
    assert.equal(await owner.locator('#lab-common-calendar').getByText('Two-session test',{exact:true}).count(),0);
    const dateLabels = await owner.locator('#lab-research-activity .lab-item').filter({hasText:'Two-session test'}).locator('.lab-event-dates span').allTextContents();
    assert.equal(dateLabels.length,2);
    assert.equal(dateLabels[0].slice('Added · '.length),dateLabels[1].slice('Shared with lab · '.length));
    assert.doesNotMatch(await calendar.locator('.lab-item').filter({hasText:'Old shared copy'}).innerText(),/Added ·|Date unavailable/);
    await calendar.getByRole('button',{name:'Old shared copy',exact:true}).click();
    await owner.locator('#detailDialog').getByText(/Original date not recorded/).waitFor();
    await owner.keyboard.press('Escape');
    assert.equal(await owner.getByRole('heading',{name:'Submission deadline status'}).count(),0);
    await owner.locator('[data-calendar-filter="upcoming"]').click();
    await calendar.getByRole('heading',{name:'Upcoming deadline timeline'}).waitFor();
    assert.equal(await calendar.locator('.lab-item').count(),0);
    await owner.locator('[data-lab-filter="all"]').click();
    await owner.locator('#lab-research-activity').getByText('Two-session test',{exact:true}).waitFor();
    assert.equal(await owner.locator('#lab-common-calendar').getByText('Two-session test',{exact:true}).count(),0);
    assert.equal(await owner.locator('.lab-dashboard-tools .archive-toolbar').count(),1);
    const personalCreatedAt = Date.UTC(2026,8,12,12);
    await member.evaluate(async createdAt => {
      const {put} = await import('/db.js?v=26.12.02-7');
      await put('events',{id:'audit-personal',title:'Shared personal event',type:'Conference',createdAt,startDate:'2027-04-12'});
    },personalCreatedAt);
    await member.reload();
    await member.locator('#googleLabSignIn').click();
    await member.locator('#addLabEvent').waitFor();
    await member.locator('#nav a[href="#events"]').click();
    await member.getByRole('button',{name:'Shared personal event',exact:true}).click();
    await member.locator('#detailDialog').getByText('Added',{exact:true}).waitFor();
    const share = async expectedDialogs => {
      await member.getByRole('button',{name:/^(Share with lab|Update shared copy)$/}).click();
      assert.equal(await expectedDialogs,'Shared with the lab.');
    };
    const handleShare = () => new Promise(resolve => {
      const handler = async dialog => {
        await dialog.accept();
        if (dialog.type() === 'alert') { member.off('dialog',handler); resolve(dialog.message()); }
      };
      member.on('dialog',handler);
    });
    await share(handleShare());
    const original = records.labEvents['personal-member-audit-personal'];
    assert.equal(original.sourceCreatedAt,personalCreatedAt);
    assert.ok(original.createdAt > personalCreatedAt);
    await calendar.locator('.lab-item').filter({hasText:'Shared personal event'}).getByRole('button',{name:'Shared personal event',exact:true}).click();
    await owner.locator('#detailDialog').getByText('Shared with lab',{exact:true}).waitFor();
    await owner.keyboard.press('Escape');
    await share(handleShare());
    assert.equal(records.labEvents['personal-member-audit-personal'].createdAt,original.createdAt);
    assert.equal(records.labEvents['personal-member-audit-personal'].sourceCreatedAt,personalCreatedAt);
    await member.keyboard.press('Escape');
    await member.locator('#nav a[href="#lab"]').click();
    await owner.locator('#nav a[href="#settings"]').click();
    await owner.locator('#googleClientId').fill('audit.apps.googleusercontent.com');
    owner.once('dialog',d=>d.accept());
    await owner.locator('#saveGoogleClient').click();
    await owner.locator('#nav a[href="#backup"]').click();
    let driveBackup;
    await owner.evaluate(() => {
      window.google = {accounts:{oauth2:{initTokenClient:options=>({requestAccessToken:()=>options.callback({access_token:'test-token',expires_in:3600})})}}};
    });
    await owner.context().route('https://www.googleapis.com/**',async route=>{
      const req=route.request();
      const url=new URL(req.url());
      let data;
      if(url.pathname.startsWith('/upload/')) {
        const parts=req.postData().split('Content-Type: application/json; charset=UTF-8\r\n\r\n').slice(1);
        const metadata=JSON.parse(parts[0].split('\r\n--')[0]);
        assert.equal(Boolean(metadata.parents),req.method()==='POST');
        driveBackup=JSON.parse(parts[1].split('\r\n--')[0]);
        data={id:'test-file'};
      } else if (url.searchParams.get('alt')==='media') data=driveBackup;
      else data={files:driveBackup?[{id:'test-file'}]:[]};
      await route.fulfill({json:data});
    });
    for (let i=0;i<2;i++) {
      const notice=owner.waitForEvent('dialog').then(async dialog=>{const msg=dialog.message();await dialog.accept();return msg});
      await owner.locator('#syncNow').click();
      assert.match(await notice,/synchronized/);
    }
    assert.equal(driveBackup.events.length,0);
    await owner.locator('#nav a[href="#lab"]').click();
    const paper = type => ({type,date:'2099-06-15',status:'Pending'});
    records.labEvents.grouped = {title:'Grouped symposium',authorId:'owner',deadlines:[
      paper('Full paper submission'),paper('Camera-ready submission'),paper('Abstract submission')]};
    records.labEvents.namesake = {title:'Grouped symposium',authorId:'member',deadlines:[paper('Full paper submission')]};
    await owner.evaluate(() => dispatchEvent(new Event('labEvents')));
    const paperFilter = owner.locator('[data-lab-filter="paper"]');
    await paperFilter.locator('strong').getByText('2',{exact:true}).waitFor();
    await paperFilter.click();
    const grouped = owner.locator('#lab-overview-results [data-lab-record="grouped"]');
    assert.equal(await grouped.count(),1);
    assert.equal(await grouped.locator('.lab-submission-line').count(),2);
    assert.equal(await owner.locator('#lab-overview-results [data-lab-record="namesake"]').count(),1);
    await grouped.click();
    await owner.locator('#detailDialog[open]').waitFor();
    await owner.keyboard.press('Escape');
    await owner.locator('[data-lab-filter="abstract"]').click();
    assert.equal(await grouped.locator('.lab-submission-line').count(),1);
    await owner.locator('#openLabArchive').click();
    assert.ok(await owner.locator('dialog[open]').count());
    await owner.keyboard.press('Escape');
    await owner.setViewportSize({width:320,height:680});
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    records.labUpdates.coauthoredBook={kind:'manuscript',title:'Coauthored conference paper',stage:'Conference Paper Published',workflowType:'Conference Paper',presentationStatus:'Presented',publicationMonth:'2024-05',authorId:'member',coauthorIds:['owner'],updatedAt:1};
    for (const [index,stage] of ['Poster Presented','Conference Paper Presented','Journal Paper Accepted','Journal Paper Published'].entries()) {
      records.labUpdates['achievement-'+index]={kind:'manuscript',title:'Milestone '+stage,stage,authorId:'member',updatedAt:index+1};
    }
    await Promise.all([owner,member].map(p=>p.evaluate(()=>dispatchEvent(new Event('labUpdates')))));
    await owner.setViewportSize({width:1440,height:900});
    await owner.locator('#nav a[href="#lab"]').click();
    const mobileMore=owner.locator('#lab-research-activity details:not([open]) summary');
    if(await mobileMore.count())await mobileMore.click();
    const savedMemberName=records.labMembers.member.displayName;
    records.labMembers.member.displayName='Dr Harsimran Kaur, Principal Investigator';
    records.labUpdates.mobileLongTitle={kind:'manuscript',title:'Urban Heat Islands in the Himalayas: Investigating Land Use Land Cover Change Effects in Shimla City, Himachal Pradesh A Spatio-Temporal Analysis of Urban Climate Dynamics in a Himalayan Setting',stage:'Journal Paper Published',authorId:'member',updatedAt:1};
    await owner.evaluate(()=>{dispatchEvent(new Event('labMembers'));dispatchEvent(new Event('labUpdates'));});
    for(const width of [320,360,390,430,1024,1440]) {
      await owner.setViewportSize({width,height:844});
      for(const theme of ['light','dark']) {
        if(await owner.locator('body').evaluate(body=>body.classList.contains('dark'))!==(theme==='dark'))await owner.locator('#themeToggle').click();
        const attribution=owner.locator('#lab-research-activity .research-attribution').first();
        await attribution.waitFor();
        assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),theme+' mobile page overflow at '+width);
        const fits=await owner.locator('#lab-research-activity .pipeline-row').evaluateAll(rows=>rows.every(row=>{
          const text=row.querySelector('.research-attribution'),title=row.querySelector('[data-manuscript-view]'),actions=row.querySelector('.actions');
          if(!text)return true;
          const a=text.getBoundingClientRect(),b=title.getBoundingClientRect(),r=row.getBoundingClientRect(),c=actions.getBoundingClientRect();
          return a.left>=r.left&&a.right<=r.right+1&&a.bottom<=b.top+1&&text.scrollWidth<=text.clientWidth+1&&
            (c.left>=b.right-1||c.top>=b.bottom-1);
        }));
        assert.ok(fits,theme+' achievement names/title/actions overlap at '+width);
        const buttons=await owner.locator('#lab-research-activity .pipeline-row').evaluateAll(rows=>rows.map(row=>{
          const edit=row.querySelector('[data-manuscript-edit]');return edit?.getBoundingClientRect().left;
        }).filter(x=>x!==undefined));
        assert.ok(buttons.length>=4&&Math.max(...buttons)-Math.min(...buttons)<2,'Dashboard Edit icon column at '+width+' '+theme);

        const ratios=await measureContrast('#installApp,#lab-research-activity .research-attribution');
        assert.ok(ratios.length>1&&Math.min(...ratios)>=4.5,theme+' install/name contrast at '+width);
        if(width===320){await attribution.scrollIntoViewIfNeeded();await owner.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-achievements-'+theme+'.png')});}
        const install=owner.getByRole('button',{name:'Install app',exact:true});
        await install.click();
        const help=owner.getByRole('dialog',{name:'Install TROG Desk'});
        assert.ok(await help.evaluate(el=>el.scrollWidth<=el.clientWidth+1),theme+' installation help overflow at '+width);
        await help.getByRole('button',{name:'Close installation instructions',exact:true}).click();
      }
    }
    records.labMembers.member.displayName=savedMemberName;
    await Promise.all([owner,member].map(p=>p.evaluate(()=>{dispatchEvent(new Event('labMembers'));dispatchEvent(new Event('labUpdates'));})));
    console.log('PASS mobile installation help and achievement author layout/contrast at four widths in both themes');
    for (const client of [owner,member]) {
      await client.setViewportSize({width:1440,height:900});
      await client.locator('#nav a[href="#lab"]').click();
      const more=client.locator('#lab-research-activity details:not([open]) summary');
      if(await more.count()) await more.click();
      for (const stage of ['Poster Presented','Conference Paper Presented','Journal Paper Accepted','Journal Paper Published']) {
        await client.locator('#lab-research-activity').getByText('Milestone '+stage,{exact:true}).waitFor();
        await client.locator('#lab-research-activity .pipeline-row').filter({hasText:'Milestone '+stage}).getByText('By Test member',{exact:true}).waitFor();
        assert.equal(await client.locator('#lab-common-calendar').getByText('Milestone '+stage,{exact:true}).count(),0);
      }
      await client.locator('#nav a[href="#members"]').click();
      await client.locator('[data-profile-uid="member"]').click();
      await client.locator('#labMemberProfile[data-uid="member"]').waitFor();
      const portfolioMore=client.locator('.member-achievements .portfolio-more:not([open])>summary');
      if(await portfolioMore.count())await portfolioMore.click();
      for (const stage of ['Poster Presented','Conference Paper Presented','Journal Paper Accepted','Journal Paper Published']) {
        await client.locator('.member-achievements').getByText('Milestone '+stage,{exact:true}).waitFor();
        assert.equal(await client.locator('.member-profile-manuscripts').getByText('Milestone '+stage,{exact:true}).count(),0);
      }
      const portfolioColumns=await client.locator('.member-achievements .pipeline-row').evaluateAll(rows=>{
        const xs=rows.map(row=>row.querySelector('[data-manuscript-edit]')?.getBoundingClientRect().left).filter(x=>x!==undefined);
        return xs.length>=4&&Math.max(...xs)-Math.min(...xs)<2;
      });
      assert.ok(portfolioColumns,'Long and short portfolio titles must keep Edit icons in the same column');
      if(client===owner)for(const theme of ['light','dark']) {
        if(await owner.locator('body').evaluate(body=>body.classList.contains('dark'))!==(theme==='dark'))await owner.locator('#themeToggle').click();
        await owner.locator('.member-achievements').screenshot({path:require('node:path').join(require('node:os').tmpdir(),'trog-portfolio-actions-'+theme+'.png')});
      }
      await client.locator('#labMemberProfile [data-profile-uid="owner"]').click();
      await client.locator('.member-achievements').getByText('Coauthored conference paper',{exact:true}).waitFor();
      assert.equal(await client.locator('#labMemberProfile').getByText('Coauthored conference paper',{exact:true}).count(),1);
      await client.locator('.member-achievements .pipeline-row').filter({hasText:'Coauthored conference paper'}).getByText(/Presented & Published.*May 2024/).waitFor();
      await client.locator('.member-achievements .pipeline-row').filter({hasText:'Coauthored conference paper'}).getByText(/By .*Test owner/).waitFor();
      const aligned=await client.locator('.member-achievements .pipeline-row').evaluateAll(rows=>{
        const values=rows.map(row=>row.querySelector('[data-manuscript-edit]')?.getBoundingClientRect().left).filter(x=>x!==undefined);
        return values.length>0&&Math.max(...values)-Math.min(...values)<2;
      });
      assert.ok(aligned,'Portfolio action buttons must share a column');

      await client.locator('#nav a[href="#lab"]').click();
      await client.locator('#lab-research-activity').waitFor();
      const sharedMore=client.locator('#lab-research-activity details:not([open]) summary');
      if(await sharedMore.count())await sharedMore.click();
      assert.equal(await client.locator('#lab-research-activity').getByText('Coauthored conference paper',{exact:true}).count(),1);
    }
    await require('./workflow-upgrades.cjs')(owner,member,records);
    await require('./academic-search.cjs')(owner,member,records);
    await require('./lab-citations.cjs')(owner,member,records);
    await member.evaluate(async()=>{const {getAuth}=await import('https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js');sessionStorage.setItem('test-google-session',JSON.stringify(getAuth().currentUser));sessionStorage.setItem('test-offline-session','true');});
    await member.addInitScript(()=>Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>!sessionStorage.getItem('test-offline-session')}));
    await member.reload();await member.locator('#addLabEvent').waitFor();
    await member.locator('#syncText').getByText(/Offline.*cached lab data/).waitFor();
    await member.evaluate(()=>{sessionStorage.removeItem('test-offline-session');dispatchEvent(new Event('online'));});
    await member.locator('#addLabEvent').waitFor();
    console.log('PASS production route gate, denied unverified/non-Google sessions, administrator add/rename/remove, removed-account rejection and cached verified-session authorization');
    await member.locator('.compact-profile summary').click();
    await member.getByRole('button',{name:'Sign out of lab'}).click();
    await member.locator('#googleLabSignIn').waitFor();
    assert.equal(await member.getByText('Two-session test',{exact:true}).count(),0);
    await member.locator('#googleLabSignIn').click();
    await member.locator('#addLabEvent').waitFor();
    await member.locator('a[href="#privacy"]').click();
    member.once('dialog',d=>d.accept());
    await member.getByRole('button',{name:'Delete my lab account'}).click();
    await member.locator('#labSignInStatus').getByText(/was deleted/).waitFor();
    assert.equal(records.labMembers.member,undefined);
    assert.ok(records.labMembers.owner);
    assert.deepEqual(failures,[]);
    console.log('PASS simulated Google sign-in, roster rejection, admin/member navigation, cross-session shared event, mobile lab, archive, member deletion, Drive upload/update and sign-out');
  } finally { await Promise.all(clients.map(p=>p.context().close())); }
};
