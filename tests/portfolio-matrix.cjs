const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

function sample(){
  const labMembers=Object.fromEntries(['Aastha','Akhil','Ankush','Apoorva','Bhavya','Dr Harsimran','Kundan','Ranjeet'].map(name=>[name.replaceAll(' ','-'),{displayName:name}]));
  return{labMembers,labEvents:{},labUpdates:{},labReminders:{},labAnnouncements:{},labSettings:{admin:{uid:'Kundan'}}};
}
// Uses isolated provider adapters. Optional private fixtures are read-only snapshots;
// all writes below affect fresh memory copies, never Firebase or another member's browser.
module.exports=async function portfolioMatrix(browser,origin,fixturePath=process.env.PORTFOLIO_FIXTURE){
  const fixture=fixturePath?JSON.parse(fs.readFileSync(fixturePath,'utf8')):sample();
  const roster=Object.entries(fixture.labMembers).filter(([,m])=>!m.removed&&!m.bin);
  assert.equal(roster.length,8,'Test all eight current lab profiles');
  const sourceAdmin=fixture.labSettings.admin.uid;
  const errors=[];let combinations=0;
  for(const [uid,profile]of roster){
    const records=structuredClone(fixture),isAdmin=uid===sourceAdmin;
    records.labSettings={admin:{uid:'matrix-auth-'+sourceAdmin}};
    records.labGoogleAccess=Object.fromEntries(roster.map(([id],i)=>['matrix-'+i+'@example.test',{memberId:id}]));
    const email='matrix-'+roster.findIndex(([id])=>id===uid)+'@example.test';
    const identity={uid:'matrix-auth-'+uid,email,emailVerified:true,isAnonymous:false,providerData:[{providerId:'google.com'}]};
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:960},timezoneId:'Asia/Kolkata'});
    const page=await ctx.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>errors.push(profile.displayName+': '+e.message));
    const read=(c,id)=>id?records[c]?.[id]||null:Object.entries(records[c]||{});
    await page.exposeFunction('matrixRead',read);
    const notify=async c=>page.evaluate(c=>dispatchEvent(new Event(c)),c);
    await page.exposeFunction('matrixWrite',async(c,id,data)=>{
      const old=records[c]?.[id];
      if(old?.authorId&&old.authorId!==uid&&!isAdmin)throw Error('Owner/admin required');
      records[c]||={};id||='matrix-'+Object.keys(records[c]).length;
      records[c][id]={...old,...data};
      for(const[k,v]of Object.entries(data))if(v?.__remove)delete records[c][id][k];
      await notify(c);return{id};
    });
    const app='export const initializeApp=()=>({});';
    const auth=`const auth={currentUser:${JSON.stringify(identity)},authStateReady:async()=>{}};
      export const getAuth=()=>auth,onAuthStateChanged=(_,cb)=>{queueMicrotask(()=>cb(auth.currentUser));return()=>{}},GoogleAuthProvider=class{setCustomParameters(){}},
      signInWithPopup=async()=>({user:auth.currentUser}),signOut=async()=>{},getAdditionalUserInfo=()=>({isNewUser:false}),reauthenticateWithPopup=async()=>{},deleteUser=async()=>{};`;
    const firestore=`export const persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({}),initializeFirestore=()=>({}),deleteField=()=>({__remove:true}),collection=(_,path)=>({path}),doc=(_,path,id)=>({path,id});
      const snap=(id,v)=>({id,exists:()=>!!v,data:()=>v,metadata:{fromCache:false,hasPendingWrites:false}});
      export const getDoc=async r=>snap(r.id,await matrixRead(r.path,r.id)),getDocFromServer=getDoc;
      export function onSnapshot(r,options,listener){const cb=typeof options==='function'?options:listener;let active=true;const refresh=async()=>{const v=await matrixRead(r.path,r.id);if(active)cb(r.id?snap(r.id,v):{docs:v.map(([id,x])=>snap(id,x)),metadata:{fromCache:false,hasPendingWrites:false}})};addEventListener(r.path,refresh);refresh();return()=>{active=false;removeEventListener(r.path,refresh)}}
      export const setDoc=async(r,d)=>matrixWrite(r.path,r.id,d),updateDoc=setDoc,addDoc=async(r,d)=>matrixWrite(r.path,null,d),deleteDoc=async()=>{throw Error('No permanent deletion in matrix')};
      export const runTransaction=async(_,cb)=>{const changes=[];await cb({get:getDoc,update:(r,d)=>changes.push(()=>setDoc(r,d)),set:(r,d)=>changes.push(()=>setDoc(r,d))});for(const change of changes)await change()};`;
    await ctx.route(/^https:\/\//,r=>{
      const type=/\/firebase-(app|auth|firestore)\.js$/.exec(r.request().url())?.[1];
      return type?r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:{app,auth,firestore}[type]}):r.abort();
    });
    const selectProfile=async id=>{
      await page.evaluate(id=>location.hash='members/'+encodeURIComponent(id),id);
      await page.locator('#labMemberProfile[data-uid="'+id+'"]').waitFor();
    };
    const expand=async selector=>{const summary=page.locator(selector+' .portfolio-more:not([open])>summary');if(await summary.count())await summary.click();};
    const checkPreviews=async()=>{
      const sections=page.locator('.member-achievements,.member-profile-manuscripts,.member-status-card');
      for(const section of await sections.all()){
        const title=await section.locator('h3,h4').first().innerText(),n=Number(/\((\d+)\)/.exec(title)?.[1]||0);
        const toggle=section.locator(':scope>.portfolio-preview>.portfolio-more');
        assert.equal(await toggle.count(),n>3?1:0,profile.displayName+' '+title);
        if(n>3){
          if(await toggle.getAttribute('open')!==null)await toggle.locator('summary').click();
          assert.equal(await toggle.locator('summary').innerText(),'Show '+(n-3)+' more');
          assert.equal(await section.locator('.portfolio-visible>.lab-item,.portfolio-visible>.pipeline>.pipeline-row').count(),3,title+' preview length');
          assert.equal(await toggle.locator(':scope>.portfolio-extra>.lab-item:visible,:scope>.portfolio-extra>.pipeline>.pipeline-row:visible').count(),0);
        }
      }
    };
    try{
      await page.goto(origin+'/#members/'+encodeURIComponent(uid));
      await page.locator('#labMemberProfile[data-uid="'+uid+'"]').waitFor();
      await checkPreviews(); // First check the member's actual record shape, including empty portfolios.
      const now=Date.now()+1e8;
      for(let i=0;i<5;i++){
        records.labUpdates['matrix-activity-'+i]={title:'TEST ONLY '+profile.displayName+' activity '+i+' '+('Research title with extensive context and accessible wrapping. ').repeat(i===0?5:1),stage:'Research in Progress',authorId:uid,createdAt:now+i,updatedAt:now+i};
        records.labUpdates['matrix-paper-'+i]={kind:'manuscript',title:'TEST ONLY '+profile.displayName+' manuscript '+i+' '+('Extended manuscript title with multiple study areas and locations. ').repeat(i===0?5:1),workflowType:'Journal Paper',stage:'Journal Paper Draft Stage',eventTitle:'Test journal',authorId:uid,createdAt:now+i,updatedAt:now+i};
        records.labEvents['matrix-open-'+i]={title:'TEST ONLY shared opportunity '+i,authorId:uid,createdAt:now+i,date:'2027-06-30',type:'Conference'};
      }
      records.labEvents['matrix-achievement']={title:'TEST ONLY derived conference achievement',authorId:uid,type:'Conference',date:'2027-06-30',createdAt:now};
      records.labUpdates['matrix-progress']={kind:'event-progress',eventId:'matrix-achievement',eventVersion:now,status:'Conference Paper Accepted',authorId:uid,createdAt:now,updatedAt:now+6};
      await notify('labEvents');await notify('labUpdates');
      await page.locator('[data-research-event="matrix-achievement"]').waitFor();
      await checkPreviews();
      for(const width of [320,390,1024,1440])for(const theme of ['light','dark']){
        await page.setViewportSize({width,height:960});
        await page.evaluate(theme=>{if(document.body.classList.contains('dark')!==(theme==='dark'))document.getElementById('themeToggle').click()},theme);
        await checkPreviews();
        const summary=page.locator('.member-achievements .portfolio-more>summary');
        await summary.focus();await page.keyboard.press('Enter');
        await page.waitForFunction(()=>document.querySelector('.member-achievements .portfolio-more').open);
        await page.waitForFunction(()=>document.querySelector('.member-achievements .portfolio-more>summary').textContent==='Show less');
        await expand('.member-profile-manuscripts');
        const layout=await page.locator('#labMemberProfile').evaluate(root=>{
          const a=root.querySelector('.member-achievements').getBoundingClientRect(),b=root.querySelector('.member-profile-manuscripts').getBoundingClientRect();
          const rows=[...root.querySelectorAll('.member-work-columns :is(.lab-item,.pipeline-row):has(>.actions)')].filter(row=>row.getClientRects().length);
          return{fits:document.documentElement.scrollWidth<=innerWidth+1&&root.scrollWidth<=root.clientWidth+1,
            side:b.left>=a.right-1&&Math.abs(a.top-b.top)<2,stack:b.top>=a.bottom-1,
            rows:rows.map(row=>{const text=row.firstElementChild,actions=row.querySelector('.actions'),t=text.getBoundingClientRect(),a=actions.getBoundingClientRect();return{fits:text.scrollWidth<=text.clientWidth+1,noOverlap:a.left>=t.right-1||a.top>=t.bottom-1,buttons:[...actions.querySelectorAll('button')].every(b=>{const r=b.getBoundingClientRect();return r.width>=43&&r.height>=43}),left:a.left,section:row.closest('.member-achievements')?'achievements':'manuscripts'}})};
        });
        assert.ok(layout.fits,profile.displayName+' overflow '+width+' '+theme);
        assert.ok(width>=1200?layout.side:layout.stack,'Columns '+width+' '+theme);
        assert.ok(layout.rows.every(r=>r.fits&&r.noOverlap&&r.buttons),'Wrapping/touch targets '+profile.displayName+' '+width+' '+theme+' '+JSON.stringify(layout.rows));
        for(const section of ['achievements','manuscripts']){const xs=layout.rows.filter(r=>r.section===section).map(r=>r.left);assert.ok(!xs.length||Math.max(...xs)-Math.min(...xs)<2,'Action column '+profile.displayName+' '+section+' '+width+' '+theme+' '+xs.join(','));}
        // A snapshot must preserve both expanded sections, including the focused toggle.
        await summary.focus();await notify('labUpdates');
        await page.locator('.member-achievements .portfolio-more[open]').waitFor();
        assert.ok(await page.locator('.member-profile-manuscripts .portfolio-more').getAttribute('open')!==null);
        assert.equal(await page.locator('[data-portfolio-summary]:focus').count(),1);
        if(profile.displayName.startsWith('Apoorva')&&(width===390||width===1440))await page.locator('#labMemberProfile').screenshot({path:path.join(os.tmpdir(),'trog-matrix-'+width+'-'+theme+'.png')});
        await page.locator('.member-achievements .portfolio-more>summary').click();
        combinations++;
      }
      await page.setViewportSize({width:1440,height:960});
      for(const spec of [
        {id:'matrix-activity-0',selector:'.member-achievements .lab-item',title:'TEST ONLY '+profile.displayName+' activity 0',dialog:'Edit research update',field:'Entry title'},
        {id:'matrix-paper-0',selector:'.member-profile-manuscripts .pipeline-row',title:'TEST ONLY '+profile.displayName+' manuscript 0',dialog:'Edit manuscript',field:'Manuscript title'},
        {id:'matrix-achievement',selector:'.member-achievements .lab-item',title:'TEST ONLY derived conference achievement',dialog:'Edit event',field:'Event title'}
      ]){
        await expand('.member-achievements');await expand('.member-profile-manuscripts');
        const row=page.locator(spec.selector).filter({hasText:spec.title});
        await row.getByRole('button',{name:'Edit',exact:true}).click();
        const editor=page.getByRole('dialog',{name:spec.dialog,exact:true});
        await editor.getByLabel(spec.field,{exact:true}).fill(spec.title+' edited');
        await editor.getByRole('button',{name:spec.dialog==='Edit manuscript'?'Save manuscript':'Save changes',exact:true}).click();
        await editor.waitFor({state:'detached'});
        await row.getByRole('button',{name:'Move to Bin',exact:true}).click();
        await row.waitFor({state:'detached'});
        const collection=spec.id==='matrix-achievement'?'labEvents':'labUpdates';assert.ok(records[collection][spec.id].bin);
        await page.evaluate(()=>location.hash='bin');
        const deleted=page.locator('#sharedBin .lab-item').filter({hasText:spec.title+' edited'});
        await deleted.getByRole('button',{name:'Restore',exact:true}).click();await deleted.waitFor({state:'detached'});
        assert.equal(records[collection][spec.id].bin,undefined);
        await selectProfile(uid);
      }
      const otherId=roster.find(([id])=>id!==uid)[0];
      records.labUpdates['matrix-protected']={title:'TEST ONLY protected colleague activity',authorId:otherId,stage:'Research in Progress',updatedAt:now+100};
      await notify('labUpdates');await selectProfile(otherId);
      const protectedRow=page.locator('.member-achievements .lab-item').filter({hasText:'TEST ONLY protected colleague activity'});await protectedRow.waitFor();
      assert.equal(await protectedRow.getByRole('button',{name:'Edit',exact:true}).count(),isAdmin?1:0);
      assert.equal(await protectedRow.getByRole('button',{name:'Move to Bin',exact:true}).count(),isAdmin?1:0);
      records.labUpdates={};records.labEvents={};await notify('labEvents');await notify('labUpdates');await selectProfile(uid);
      for(const count of [0,1,2,3,4,3]){
        records.labUpdates=Object.fromEntries(Array.from({length:count},(_,i)=>['boundary-'+i,{title:'Preview boundary '+i,authorId:uid,stage:'Research in Progress',updatedAt:i+1}]));
        await notify('labUpdates');
        await page.locator('.member-achievements h3').getByText('Achievements & academic activity ('+count+')',{exact:true}).waitFor();
        await checkPreviews();
        if(count===4)await expand('.member-achievements');
      }
      console.log('PASS '+profile.displayName+': eight viewport/theme combinations, previews, refresh, hidden-entry edit/Bin/restore and permissions');
    }finally{await ctx.close()}
  }
  assert.deepEqual(errors,[]);console.log('PASS portfolio matrix: '+roster.length+' profiles, '+combinations+' viewport/theme cases; no production writes');
};
