// Refresh date-dependent views after midnight, including apps resumed after sleep.
export function watchDayRollover({onDayChange,isReady=()=>true,now=()=>new Date()}) {
  const dateKey=date=>[date.getFullYear(),date.getMonth(),date.getDate()].join('-');
  let displayedDay=dateKey(now());
  function check() {
    if(document.hidden||!isReady())return;
    const current=now(),key=dateKey(current);
    if(key===displayedDay)return;
    const focused=document.activeElement;
    const editing=focused?.matches('input,textarea,select,[contenteditable="true"]')&&focused.getClientRects().length;
    if(editing||document.querySelector('dialog[open],[aria-modal="true"]:not([hidden])'))return;
    onDayChange(current);
    displayedDay=key;
  }
  window.addEventListener('focus',check);
  document.addEventListener('visibilitychange',check);
  document.addEventListener('close',()=>queueMicrotask(check),true);
  document.addEventListener('focusout',()=>queueMicrotask(check));
  new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class']});
  setInterval(check,60000);
  return {check};
}
