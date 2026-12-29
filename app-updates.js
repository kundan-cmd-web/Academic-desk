// Notify each open app independently. Never reload a member's work automatically.
export function watchAppUpdates({registration,currentRelease,hasAccess=()=>true}) {
  let pending='',dismissed='',lastCheck=0,checking=false;
  const releaseParts=value=>/^\d{2}\.\d{2}\.\d{2}-\d+$/.test(value)?value.split(/[.-]/).map(Number):null;
  const isNewer=release=>{
    const next=releaseParts(release),current=releaseParts(currentRelease);
    if(!next||!current)return false;
    for(let i=0;i<next.length;i++){if(next[i]!==current[i])return next[i]>current[i];}
    return false;
  };
  function showUpdate() {
    if(!pending||pending===dismissed||!hasAccess()||document.hidden||document.querySelector('.app-update-dialog,dialog[open],[aria-modal="true"]:not([hidden])'))return;
    const release=pending,previousFocus=document.activeElement;
    const dialog=document.createElement('dialog');dialog.className='app-update-dialog';
    dialog.setAttribute('aria-labelledby','appUpdateTitle');dialog.setAttribute('aria-describedby','appUpdateDescription');
    dialog.innerHTML='<div class="modal"><div class="modal-head"><h2 id="appUpdateTitle">An app update is ready</h2><button type="button" class="icon" aria-label="Remind me later" data-update-later>×</button></div>'+
      '<p id="appUpdateDescription">A newer TROG Desk release is ready on this device. Finish and save your work before refreshing.</p>'+
      '<p><strong>On a computer:</strong> press <kbd>Ctrl+F5</kbd> or <kbd>Ctrl+Shift+R</kbd>. On Mac, use <kbd>Cmd+Shift+R</kbd>.</p>'+
      '<p><strong>On a phone or tablet:</strong> tap <strong>Update now</strong> to refresh the app.</p>'+
      '<p class="muted" data-release></p><div class="modal-footer"><button type="button" class="secondary" data-update-later>Later</button><button type="button" class="primary" data-update-now>Update now</button></div></div>';
    dialog.querySelector('[data-release]').textContent='Ready: TROG Desk v'+release.split('-')[0]+' · Release '+release.split('-')[1];
    dialog.querySelectorAll('[data-update-later]').forEach(button=>button.onclick=()=>dialog.close());
    dialog.querySelector('[data-update-now]').onclick=()=>location.reload();
    dialog.addEventListener('close',()=>{
      dismissed=release;dialog.remove();if(previousFocus?.isConnected)previousFocus.focus();
    },{once:true});
    dialog.addEventListener('click',event=>{
      const box=dialog.getBoundingClientRect();
      if(event.target===dialog&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom))dialog.close();
    });
    document.body.append(dialog);dialog.showModal();
  }
  function inspectWorker() {
    const worker=navigator.serviceWorker.controller||registration.active;
    if(!worker)return;
    const channel=new MessageChannel();
    const timer=setTimeout(()=>channel.port1.close(),4000);
    channel.port1.onmessage=event=>{
      clearTimeout(timer);channel.port1.close();
      const release=event.data?.type==='APP_RELEASE'?event.data.release:'';
      if(isNewer(release)){pending=release;showUpdate();}
    };
    try{worker.postMessage({type:'GET_APP_RELEASE'},[channel.port2]);}
    catch{clearTimeout(timer);channel.port1.close();}
  }
  async function checkForUpdate(force=false) {
    showUpdate();
    if(checking||document.hidden||!navigator.onLine||(!force&&Date.now()-lastCheck<60000))return;
    checking=true;lastCheck=Date.now();
    try{await registration.update();inspectWorker();}catch{/* Offline or temporarily unavailable: keep working. */}
    finally{checking=false;}
  }
  navigator.serviceWorker.addEventListener('controllerchange',inspectWorker);
  registration.addEventListener('updatefound',()=>{
    const worker=registration.installing;
    worker?.addEventListener('statechange',()=>{if(worker.state==='activated')inspectWorker();});
  });
  new MutationObserver(showUpdate).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('close',()=>queueMicrotask(showUpdate),true);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkForUpdate();});
  window.addEventListener('focus',()=>checkForUpdate());
  window.addEventListener('online',()=>checkForUpdate(true));
  setInterval(checkForUpdate,15*60*1000);
  inspectWorker();
  checkForUpdate();
}
