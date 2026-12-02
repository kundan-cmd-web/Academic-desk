const assert = require('node:assert/strict');

// In-memory provider adapter for UI integration tests. No production project receives requests.
module.exports = async function checkSharedWorkspace(browser,origin) {
  const records = {labSettings:{admin:{uid:'owner'}},labMembers:{owner:{displayName:'Test owner'},member:{displayName:'Test member'}},labEvents:{},labAnnouncements:{},labReminders:{},labUpdates:{}};
  const clients = [];
  const failures = [];
  const lookup = (collection,id) => id ? records[collection][id] || null : Object.entries(records[collection]);
  const app = 'export const initializeApp=()=>({});';
  const auth = `const auth={currentUser:null,authStateReady:async()=>{}};
    export const getAuth=()=>auth, onAuthStateChanged=()=>{}, GoogleAuthProvider=class {};
    export async function signInWithPopup(){ auth.currentUser={uid:window.testUid};return {user:auth.currentUser}; }
    export const getAdditionalUserInfo=()=>({isNewUser:false}), reauthenticateWithPopup=async()=>{},deleteUser=async()=>{auth.currentUser=null;};
    export async function signOut(){auth.currentUser=null;}`;
  const firestore = `export const persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({}),initializeFirestore=()=>({});
    export const collection=(_,path)=>({path}),doc=(_,path,id)=>({path,id});
    const snap=(id,value)=>({id,exists:()=>!!value,data:()=>value,metadata:{fromCache:false}});
    export const getDoc=async r=>snap(r.id,await testRead(r.path,r.id)),getDocFromServer=getDoc;
    export function onSnapshot(ref,callback){
      let active=true;
      const refresh=async()=>{const values=await testRead(ref.path,ref.id);
        if(active)callback(ref.id?snap(ref.id,values):{docs:values.map(([id,v])=>snap(id,v)),metadata:{fromCache:false}});};
      window.addEventListener(ref.path,refresh);refresh();
      return ()=>{active=false;window.removeEventListener(ref.path,refresh)};
    }
    export const addDoc=async(ref,data)=>testCreate(ref.path,data),deleteDoc=async ref=>testRemove(ref.path,ref.id);`;
  try {
    for (const uid of ['owner','member','outside']) {
      const ctx = await browser.newContext({serviceWorkers:'block'});
      const page = await ctx.newPage(); clients.push(page);
      page.setDefaultTimeout(6000);
      page.on('pageerror',e=>failures.push(e.message));
      await page.addInitScript(uid=>window.testUid=uid,uid);
      await page.exposeFunction('testRead',lookup);
      await page.exposeFunction('testRemove',(collection,id)=>{delete records[collection][id]});
      await page.exposeFunction('testCreate',async(collection,data)=>{
        const id = String(Object.keys(records[collection]).length+1);
        records[collection][id]=data;
        await Promise.all(clients.map(p=>p.evaluate(path=>dispatchEvent(new Event(path)),collection)));
        return {id};
      });
      await ctx.route(/^https:\/\//,route=>{
        const type = /\/firebase-(app|auth|firestore)\.js$/.exec(route.request().url())?.[1];
        if(!type)return route.abort();
        return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:{app,auth,firestore}[type]});
      });
      await page.goto(origin+'/#lab');
      await page.locator('#googleLabSignIn').click();
      if(uid==='outside'){
        await page.locator('#labSignInStatus').getByText(/outside the lab roster/).waitFor();
        assert.equal(await page.locator('#addLabEvent').count(),0);
      } else {
        await page.locator('#addLabEvent').waitFor();
        assert.equal(await page.locator('#nav a[href="#settings"]').count(),uid==='owner'?1:0);
      }
    }
    const [owner,member]=clients;
    const inputs = ['Two-session test','2027-09-03'];
    const acceptPrompt=d=>d.accept(inputs.shift());
    member.on('dialog',acceptPrompt);
    await member.locator('#addLabEvent').click();
    for(const page of [member,owner]){
      await page.locator('#lab-common-calendar').getByText('Two-session test',{exact:true}).first().waitFor();
    }
    member.off('dialog',acceptPrompt);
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
    assert.equal(driveBackup.events.length,3);
    await owner.locator('#nav a[href="#lab"]').click();
    await owner.locator('#openLabArchive').click();
    assert.ok(await owner.locator('dialog[open]').count());
    await owner.keyboard.press('Escape');
    await owner.setViewportSize({width:320,height:680});
    assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await member.locator('.compact-profile summary').click();
    await member.getByRole('button',{name:'Sign out of lab'}).click();
    await member.locator('#googleLabSignIn').waitFor();
    assert.equal(await member.getByText('Two-session test',{exact:true}).count(),0);
    await member.locator('#googleLabSignIn').click();
    await member.locator('#addLabEvent').waitFor();
    await member.locator('a[href="#privacy"]').click();
    member.once('dialog',d=>d.accept());
    await member.getByRole('button',{name:'Delete my lab account'}).click();
    await member.locator('#privacyStatus').getByText(/was deleted/).waitFor();
    assert.equal(records.labMembers.member,undefined);
    assert.ok(records.labMembers.owner);
    assert.deepEqual(failures,[]);
    console.log('PASS simulated Google sign-in, roster rejection, admin/member navigation, cross-session shared event, mobile lab, archive, member deletion, Drive upload/update and sign-out');
  } finally { await Promise.all(clients.map(p=>p.context().close())); }
};
