import {findOpenAccessCopies} from './open-access-reader.js?v=26.12.26-2';
import {createCitationDownload} from './research-citations.js?v=26.12.30-1';

const desktopQuery='(min-width:1100px) and (hover:hover) and (pointer:fine)';
const pageSize=10;
const articleSearchIcon='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9l4 4v3M13 3v5h5M7 8h3M7 12h3M7 16h2"/><circle cx="16" cy="16" r="4"/><path d="m19 19 3 3"/></svg>';
const researchTypes={'journal-article':'Journal article','proceedings-article':'Conference paper','book-chapter':'Book chapter','posted-content':'Preprint'};
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function plainText(value) {
  return new DOMParser().parseFromString(String(value||''),'text/html').body.textContent.replace(/\s+/g,' ').trim();
}
function articleRecord(record) {
  const doi=typeof record.DOI==='string'?record.DOI:'';
  const authors=(record.author||[]).map(author=>[author.given,author.family].filter(Boolean).join(' ')||author.name).filter(Boolean);
  const year=record.published?.['date-parts']?.[0]?.[0]||'';
  return {
    title:plainText(record.title?.[0]||'Untitled work'),
    authors:authors.join(', '),year,
    venue:plainText(record['container-title']?.[0]||record.publisher),
    type:researchTypes[record.type]||'Research work',
    abstract:plainText(record.abstract),doi,
    citationAuthors:(record.author||[]).map(author=>({given:plainText(author.given),family:plainText(author.family),name:plainText(author.name)})),
    citationType:record.type,publisher:plainText(record.publisher),volume:record.volume||'',issue:record.issue||'',pages:record.page||'',
    source:doi?'https://doi.org/'+doi:'',
  };
}

export function createAcademicSearch({hasAccess,getMemberId,getSavedWork}) {
  const desktop=matchMedia(desktopQuery);
  const workspace=document.querySelector('.app-shell');
  const button=document.createElement('button');
  button.id='academicSearchToggle';button.type='button';button.className='secondary academic-search-toggle';
  button.setAttribute('aria-controls','academicSearchPanel');button.setAttribute('aria-expanded','false');
  button.innerHTML=articleSearchIcon+'<span>Search Article</span>';
  document.querySelector('.top-actions').append(button);
  const panel=document.createElement('aside');
  panel.id='academicSearchPanel';panel.className='academic-search-panel';panel.hidden=true;
  panel.setAttribute('aria-labelledby','academicSearchTitle');
  panel.innerHTML='<div class="academic-search-head"><div><h2 id="academicSearchTitle">'+articleSearchIcon+' Search Article</h2><p class="muted">Find and read alongside your workspace.</p></div><button type="button" class="icon" data-research-close aria-label="Close Search Article">×</button></div>'+
    '<form class="academic-search-form"><label for="researchQuery">Research topic, title, author or DOI</label><div class="academic-search-input"><input id="researchQuery" type="search" minlength="2" maxlength="300" required placeholder="e.g. urban flood resilience"><button type="submit" class="primary">Search</button></div>'+
    '<div class="academic-search-filters"><label>Search in<select name="source"><option value="papers">Research papers</option><option value="saved">Saved work</option></select></label>'+
    '<label data-paper-filter>Sort by<select name="sort"><option value="relevance">Relevance</option><option value="published">Newest first</option></select></label></div>'+
    '<p class="muted" data-research-help>Papers and available abstracts from Crossref. Your search terms are sent to Crossref.</p></form>'+
    '<div class="academic-search-feedback"><p role="status" aria-live="polite" data-research-status>Enter a topic to start searching.</p><button type="button" class="secondary" data-research-cancel hidden>Cancel search</button></div>'+
    '<div class="academic-search-results" data-research-results></div><button type="button" class="secondary" data-research-more hidden>Show more papers</button>';
  document.body.append(panel);
  const form=panel.querySelector('form'),query=form.querySelector('input'),source=form.elements.source,sort=form.elements.sort;
  const results=panel.querySelector('[data-research-results]'),status=panel.querySelector('[data-research-status]');
  const more=panel.querySelector('[data-research-more]'),cancel=panel.querySelector('[data-research-cancel]');
  let controller,epoch=0,owner=getMemberId(),shown=[],searchState=null,currentArticle=null;
  const cache=new Map();
  const openAccessCache=new Map();
  const say=message=>{status.textContent=message;};
  function layout() {
    const modal=!desktop.matches&&!panel.hidden;
    if(document.body.classList.contains('research-search-mobile-open')!==modal)document.body.classList.toggle('research-search-mobile-open',modal);
    if(workspace)workspace.inert=modal;
    if(modal){panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');}
    else{panel.removeAttribute('role');panel.removeAttribute('aria-modal');}
  }
  function stop() {
    epoch++;controller?.abort();controller=null;
    form.querySelector('[type=submit]').disabled=false;more.disabled=false;cancel.hidden=true;results.removeAttribute('aria-busy');
    panel.querySelectorAll('[data-open-access]').forEach(control=>control.disabled=false);
  }
  function closeReader() {
    results.querySelector('.academic-reader')?.remove();
    panel.classList.remove('academic-reader-wide');
  }
  function close(focus=true) {
    const pending=Boolean(controller);
    stop();panel.hidden=true;
    layout();
    if(document.body.classList.contains('research-search-open'))document.body.classList.remove('research-search-open');
    button.setAttribute('aria-expanded','false');
    if(results.querySelector('.academic-reader'))showArticle(currentArticle,false);
    if(pending)say('Request cancelled. Enter a topic to search again.');
    if(focus&&!button.hidden)button.focus();
  }
  function reset() {
    close(false);owner=getMemberId();cache.clear();openAccessCache.clear();shown=[];searchState=null;currentArticle=null;query.value='';
    results.replaceChildren();more.hidden=true;say('Enter a topic to start searching.');
  }
  function availability() {
    if(owner!==getMemberId()||(!hasAccess()&&(!panel.hidden||shown.length||query.value)))reset();
    button.hidden=!hasAccess();
    if(button.hidden&&!panel.hidden)close(false);
    layout();
  }
  function open() {
    availability();if(button.hidden)return;
    panel.hidden=false;document.body.classList.add('research-search-open');button.setAttribute('aria-expanded','true');layout();query.focus();
  }
  async function copy(value,control) {
    try{await navigator.clipboard.writeText(value);say('Copied.');}
    catch{say('Copy was blocked. You can select and copy the text below.');}
    control.focus();
  }
  function showArticle(index,focus=true) {
    const record=shown[index];if(!record)return;
    stop();closeReader();currentArticle=index;
    more.hidden=true;
    results.innerHTML='<button type="button" class="secondary" data-research-back>Back to results</button>'+
      '<article class="academic-article"><span class="badge">'+escape(record.type)+'</span><h3 tabindex="-1">'+escape(record.title)+'</h3>'+
      '<p class="muted">'+escape([record.authors,record.year,record.venue].filter(Boolean).join(' · '))+'</p>'+
      '<h4>'+(record.saved?'Details':'Abstract')+'</h4><p class="academic-abstract">'+escape(record.abstract||(record.saved?'No further details recorded.':'An abstract is not available in this Crossref record.'))+'</p>'+
      (record.source?'<h4>Source link</h4><p class="academic-source">'+escape(record.source)+'</p><button type="button" class="secondary" data-copy-source>Copy source link</button>':'')+
      (record.doi?'<p class="muted academic-source">DOI · '+escape(record.doi)+'</p>':'')+
      '<div class="academic-article-actions">'+(record.doi?'<button type="button" class="primary" data-open-access>Find open-access copy</button>':'')+
      '<button type="button" class="secondary" data-copy-citation>Copy '+(record.saved?'details':'reference')+'</button></div></article>';
    results.querySelector('[data-research-back]').onclick=()=>{draw();results.querySelector('[data-result-index="'+index+'"]')?.focus();};
    results.querySelector('[data-copy-source]')?.addEventListener('click',event=>copy(record.source,event.currentTarget));
    results.querySelector('[data-copy-citation]').onclick=event=>copy([record.authors,record.year?String(record.year):'',record.title,record.venue,record.source].filter(Boolean).join('. '),event.currentTarget);
    results.querySelector('[data-open-access]')?.addEventListener('click',()=>openPaper(index));
    results.querySelector('.academic-article').append(createCitationDownload(record,say));
    if(focus)results.querySelector('h3').focus();
  }
  function showReader(record,copies,index) {
    closeReader();
    results.innerHTML='<section class="academic-reader"><button type="button" class="secondary" data-reader-back>Back to paper details</button>'+
      '<h3 tabindex="-1">'+escape(record.title)+'</h3><span class="badge">Open access · OpenAlex</span>'+
      '<div class="academic-reader-controls"><label>Available copy<select aria-label="Available copy"></select></label>'+
      '<button type="button" class="secondary" data-reader-wide aria-pressed="false">Widen reader</button></div>'+
      '<p class="muted" data-copy-description></p><div data-reader-document></div>'+
      '<details class="academic-reader-help"><summary>Reader blank or blocked?</summary><p>This host may prevent embedded viewing. Choose another available copy, or copy its link.</p></details>'+
      '<button type="button" class="secondary" data-copy-reader-link>Copy this copy’s link</button></section>';
    const select=results.querySelector('select'),documentArea=results.querySelector('[data-reader-document]');
    results.querySelector('.academic-reader-controls').before(createCitationDownload(record,say));
    copies.forEach((entry,copyIndex)=>{
      const option=new Option((entry.format==='pdf'?'PDF':'Article')+' · '+entry.repository,String(copyIndex));
      option.title=entry.url;select.add(option);
    });
    const load=()=>{
      const entry=copies[Number(select.value)],frame=document.createElement('iframe');
      frame.className='academic-document-frame';
      frame.title=(entry.format==='pdf'?'Open-access PDF':'Open-access article')+' · '+record.title;
      frame.referrerPolicy='no-referrer';
      frame.setAttribute('allow','camera \'none\'; microphone \'none\'; geolocation \'none\'');
      // Chromium's native PDF reader cannot run in a sandboxed frame.
      // Article pages remain sandboxed and cannot open tabs or navigate TROG Desk.
      if(entry.format==='article')frame.setAttribute('sandbox','allow-scripts allow-same-origin');
      const link=new URL(entry.url);
      if(entry.format==='pdf'&&!link.hash)link.hash='view=FitH';
      frame.src=link.href;
      documentArea.replaceChildren(frame);
      results.querySelector('[data-copy-description]').textContent=[entry.repository,entry.version,entry.license].filter(Boolean).join(' · ');
      say('Open-access copy from '+entry.repository+'.');
    };
    select.onchange=load;load();
    results.querySelector('[data-reader-back]').onclick=()=>showArticle(index);
    results.querySelector('[data-reader-wide]').onclick=event=>{
      const wide=panel.classList.toggle('academic-reader-wide');
      event.currentTarget.setAttribute('aria-pressed',String(wide));
      event.currentTarget.textContent=wide?'Compact reader':'Widen reader';
    };
    results.querySelector('[data-copy-reader-link]').onclick=event=>copy(copies[Number(select.value)].url,event.currentTarget);
    results.querySelector('h3').focus();
  }
  async function openPaper(index) {
    const record=shown[index];if(!record?.doi)return;
    if(!navigator.onLine){say('Connect to the internet to find and read an open-access copy.');return;}
    stop();
    const requestEpoch=epoch,member=getMemberId();
    const valid=()=>epoch===requestEpoch&&hasAccess()&&getMemberId()===member;
    controller=new AbortController();
    const active=controller,timeout=setTimeout(()=>active.abort(),20000);
    cancel.hidden=false;results.setAttribute('aria-busy','true');
    results.querySelector('[data-open-access]')?.setAttribute('disabled','');
    say('Finding an open-access copy by DOI…');
    try{
      let data=openAccessCache.get(record.doi);
      if(!data||Date.now()-data.time>300000){
        const copies=await findOpenAccessCopies(record.doi,active.signal);
        if(!valid())return;
        data={copies,time:Date.now()};
        if(openAccessCache.size>=20)openAccessCache.delete(openAccessCache.keys().next().value);
        openAccessCache.set(record.doi,data);
      }
      if(!valid())return;
      if(!data.copies.length){say('An open-access copy is not listed for this DOI. The abstract is still available.');return;}
      showReader(record,data.copies,index);
    }catch(error){
      if(valid())say(active.signal.aborted?'Open-access lookup timed out. Try again.':error.message||'Could not find an open-access copy.');
    }finally{
      clearTimeout(timeout);
      if(valid()){controller=null;cancel.hidden=true;results.removeAttribute('aria-busy');panel.querySelectorAll('[data-open-access]').forEach(control=>control.disabled=false);}
    }
  }
  function draw() {
    closeReader();currentArticle=null;
    results.innerHTML=shown.map((record,index)=>'<article class="academic-search-card"><small class="muted">'+escape([record.type,record.year].filter(Boolean).join(' · '))+'</small>'+
      '<h3><button type="button" class="research-title-button" data-result-index="'+index+'">'+escape(record.title)+'</button></h3>'+
      '<p class="muted">'+escape(record.authors||'Author not listed')+'</p><p>'+escape(record.venue)+'</p>'+
      '<button type="button" class="secondary" data-read-index="'+index+'">'+(record.saved?'View details':'Read abstract')+'</button></article>').join('')||'<p class="empty">No matching results. Try a more specific topic or another author.</p>';
    results.querySelectorAll('[data-result-index],[data-read-index]').forEach(control=>control.onclick=()=>showArticle(Number(control.dataset.resultIndex??control.dataset.readIndex)));
    more.hidden=searchState?.source!=='papers'||!searchState.more||!shown.length;
  }
  async function search(append=false) {
    const text=query.value.trim();
    if(!hasAccess()||text.length<2)return;
    stop();
    const requestEpoch=epoch,member=getMemberId();
    const state=append?searchState:{query:text,source:source.value,sort:sort.value,offset:0,more:false};
    if(!state)return;
    const valid=()=>epoch===requestEpoch&&hasAccess()&&getMemberId()===member;
    if(state.source==='saved'){
      shown=getSavedWork().filter(record=>[record.title,record.authors,record.venue,record.abstract].some(value=>String(value||'').toLowerCase().includes(text.toLowerCase())));
      searchState=state;draw();say(shown.length+' saved results for “'+text+'”.');return;
    }
    if(!navigator.onLine){say('You are offline. Choose Saved work to search this device’s records.');return;}
    controller=new AbortController();
    const active=controller;
    let timedOut=false;
    const timeout=setTimeout(()=>{timedOut=true;active.abort();},20000);
    form.querySelector('[type=submit]').disabled=true;more.disabled=true;cancel.hidden=false;results.setAttribute('aria-busy','true');
    say('Searching Crossref for “'+state.query+'”…');
    try{
      const offset=append?state.offset+pageSize:0;
      const key=JSON.stringify([state.query,state.sort,offset]);
      let data=cache.get(key);
      if(!data||Date.now()-data.time>300000){
        const doi=state.query.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').replace(/^doi:\s*/i,'');
        const exactDoi=/^10\.\d{4,9}\/\S+$/i.test(doi);
        const url=new URL('https://api.crossref.org/works'+(exactDoi?'/'+encodeURIComponent(doi):''));
        if(!exactDoi)url.search=new URLSearchParams({'query.bibliographic':state.query,rows:String(pageSize),offset:String(offset),
          select:'DOI,title,author,published,container-title,publisher,type,abstract,volume,issue,page',
          ...(state.sort==='published'?{sort:'published',order:'desc'}:{})});
        const response=await fetch(url,{signal:active.signal,credentials:'omit'});
        if(!response.ok)throw Error(response.status===429?'Crossref is busy. Wait a moment and try again.':
          response.status===404?'Crossref has no record for this DOI. Try searching by title.':'Article search is unavailable. Try again later.');
        const body=await response.json(),message=body?.message;
        if(!valid())return;
        const items=exactDoi&&message?.DOI?[message]:message?.items;
        if(!Array.isArray(items))throw Error('Crossref returned an unreadable response. Try again.');
        data={time:Date.now(),records:items.map(articleRecord),more:!exactDoi&&offset+items.length<Number(message['total-results']||0)};
        if(cache.size>=12)cache.delete(cache.keys().next().value);
        cache.set(key,data);
      }
      if(!valid())return;
      const seen=new Set();
      shown=[...(append?shown:[]),...data.records].filter(record=>{
        const key=record.doi||record.title;if(seen.has(key))return false;seen.add(key);return true;
      });
      searchState={...state,offset,more:data.more};draw();
      say(shown.length+' results for “'+state.query+'” · Crossref.');
    }catch(error){
      if(!valid())return;
      say(timedOut?'Search timed out. Try again.':active.signal.aborted?'Search cancelled.':error.message||'Could not search. Check your connection.');
    }finally{
      clearTimeout(timeout);
      if(valid()){controller=null;form.querySelector('[type=submit]').disabled=false;more.disabled=false;cancel.hidden=true;results.removeAttribute('aria-busy');}
    }
  }
  button.onclick=()=>panel.hidden?open():close();
  panel.querySelector('[data-research-close]').onclick=()=>close();
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
    if(event.key==='Tab'&&!desktop.matches){
      const controls=[...panel.querySelectorAll('button,input,select,textarea,a[href],iframe,summary,[tabindex="0"]')].filter(control=>!control.disabled&&control.getClientRects().length);
      const first=controls[0],last=controls.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
  });
  form.onsubmit=event=>{event.preventDefault();search();};
  source.onchange=()=>{
    stop();form.querySelector('[data-paper-filter]').hidden=source.value==='saved';
    form.querySelector('[data-research-help]').textContent=source.value==='saved'?'Search the saved events and manuscripts available to your lab account.':'Papers and available abstracts from Crossref. Your search terms are sent to Crossref.';
    closeReader();currentArticle=null;shown=[];searchState=null;results.replaceChildren();more.hidden=true;say('Enter a topic and press Search.');
  };
  sort.onchange=()=>{stop();more.hidden=true;say('Press Search to apply this order.');};
  query.oninput=()=>{
    if(query.value.trim()!==searchState?.query)more.hidden=true;
    if(controller){stop();say('Search text changed. Press Search to use the new text.');}
  };
  more.onclick=()=>search(true);
  cancel.onclick=()=>{stop();say('Search cancelled.');};
  desktop.addEventListener('change',availability);
  new MutationObserver(availability).observe(document.body,{attributes:true,attributeFilter:['class']});
  availability();
  return {reset};
}
