const desktopQuery='(min-width:1100px) and (hover:hover) and (pointer:fine)';
const pageSize=10;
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
    source:doi?'https://doi.org/'+doi:'',
  };
}

export function createAcademicSearch({hasAccess,getMemberId,getSavedWork}) {
  const desktop=matchMedia(desktopQuery);
  const button=document.createElement('button');
  button.id='academicSearchToggle';button.type='button';button.className='secondary academic-search-toggle';
  button.setAttribute('aria-controls','academicSearchPanel');button.setAttribute('aria-expanded','false');
  button.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M8 7h4M8 10h4M8 13h2"/></svg><span>Research search</span>';
  document.querySelector('.top-actions').append(button);
  const panel=document.createElement('aside');
  panel.id='academicSearchPanel';panel.className='academic-search-panel';panel.hidden=true;
  panel.setAttribute('aria-labelledby','academicSearchTitle');
  panel.innerHTML='<div class="academic-search-head"><div><h2 id="academicSearchTitle">Research search</h2><p class="muted">Find and read alongside your workspace.</p></div><button type="button" class="icon" data-research-close aria-label="Close research search">×</button></div>'+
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
  let controller,epoch=0,owner=getMemberId(),shown=[],searchState=null;
  const cache=new Map();
  const say=message=>{status.textContent=message;};
  function stop() {
    epoch++;controller?.abort();controller=null;
    form.querySelector('[type=submit]').disabled=false;more.disabled=false;cancel.hidden=true;results.removeAttribute('aria-busy');
  }
  function close(focus=true) {
    const pending=Boolean(controller);
    stop();panel.hidden=true;
    if(document.body.classList.contains('research-search-open'))document.body.classList.remove('research-search-open');
    button.setAttribute('aria-expanded','false');
    if(pending)say('Search cancelled. Enter a topic to search again.');
    if(focus&&!button.hidden)button.focus();
  }
  function reset() {
    close(false);owner=getMemberId();cache.clear();shown=[];searchState=null;query.value='';
    results.replaceChildren();more.hidden=true;say('Enter a topic to start searching.');
  }
  function availability() {
    if(owner!==getMemberId()||(!hasAccess()&&(!panel.hidden||shown.length||query.value)))reset();
    button.hidden=!desktop.matches||!hasAccess();
    if(button.hidden&&!panel.hidden)close(false);
  }
  function open() {
    availability();if(button.hidden)return;
    panel.hidden=false;document.body.classList.add('research-search-open');button.setAttribute('aria-expanded','true');query.focus();
  }
  async function copy(value,control) {
    try{await navigator.clipboard.writeText(value);say('Copied.');}
    catch{say('Copy was blocked. You can select and copy the text below.');}
    control.focus();
  }
  function showArticle(index) {
    const record=shown[index];if(!record)return;
    more.hidden=true;
    results.innerHTML='<button type="button" class="secondary" data-research-back>Back to results</button>'+
      '<article class="academic-article"><span class="badge">'+escape(record.type)+'</span><h3 tabindex="-1">'+escape(record.title)+'</h3>'+
      '<p class="muted">'+escape([record.authors,record.year,record.venue].filter(Boolean).join(' · '))+'</p>'+
      '<h4>'+(record.saved?'Details':'Abstract')+'</h4><p class="academic-abstract">'+escape(record.abstract||(record.saved?'No further details recorded.':'An abstract is not available in this Crossref record.'))+'</p>'+
      (record.source?'<h4>Source link</h4><p class="academic-source">'+escape(record.source)+'</p><button type="button" class="secondary" data-copy-source>Copy source link</button>':'')+
      (record.doi?'<p class="muted academic-source">DOI · '+escape(record.doi)+'</p>':'')+
      '<div class="academic-article-actions"><button type="button" class="secondary" data-copy-citation>Copy '+(record.saved?'details':'reference')+'</button></div></article>';
    results.querySelector('[data-research-back]').onclick=()=>{draw();results.querySelector('[data-result-index="'+index+'"]')?.focus();};
    results.querySelector('[data-copy-source]')?.addEventListener('click',event=>copy(record.source,event.currentTarget));
    results.querySelector('[data-copy-citation]').onclick=event=>copy([record.authors,record.year?String(record.year):'',record.title,record.venue,record.source].filter(Boolean).join('. '),event.currentTarget);
    results.querySelector('h3').focus();
  }
  function draw() {
    results.innerHTML=shown.map((record,index)=>'<article class="academic-search-card"><small class="muted">'+escape([record.type,record.year].filter(Boolean).join(' · '))+'</small>'+
      '<h3><button type="button" class="research-title-button" data-result-index="'+index+'">'+escape(record.title)+'</button></h3>'+
      '<p class="muted">'+escape(record.authors||'Author not listed')+'</p><p>'+escape(record.venue)+'</p>'+
      '<button type="button" class="secondary" data-read-index="'+index+'">'+(record.saved?'View details':'Read abstract')+'</button></article>').join('')||'<p class="empty">No matching results. Try a more specific topic or another author.</p>';
    results.querySelectorAll('[data-result-index],[data-read-index]').forEach(control=>control.onclick=()=>showArticle(Number(control.dataset.resultIndex??control.dataset.readIndex)));
    more.hidden=searchState?.source!=='papers'||!searchState.more||!shown.length;
  }
  async function search(append=false) {
    const text=query.value.trim();
    if(!hasAccess()||!desktop.matches||text.length<2)return;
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
        const url=new URL('https://api.crossref.org/works');
        url.search=new URLSearchParams({'query.bibliographic':state.query,rows:String(pageSize),offset:String(offset),
          select:'DOI,title,author,published,container-title,publisher,type,abstract',
          ...(state.sort==='published'?{sort:'published',order:'desc'}:{})});
        const response=await fetch(url,{signal:active.signal,credentials:'omit'});
        if(!response.ok)throw Error(response.status===429?'Crossref is busy. Wait a moment and try again.':'The research search service is unavailable. Try again later.');
        const body=await response.json(),message=body?.message;
        if(!valid())return;
        if(!Array.isArray(message?.items))throw Error('Crossref returned an unreadable response. Try again.');
        data={time:Date.now(),records:message.items.map(articleRecord),more:offset+message.items.length<Number(message['total-results']||0)};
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
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}});
  form.onsubmit=event=>{event.preventDefault();search();};
  source.onchange=()=>{
    stop();form.querySelector('[data-paper-filter]').hidden=source.value==='saved';
    form.querySelector('[data-research-help]').textContent=source.value==='saved'?'Search the saved events and manuscripts available to your lab account.':'Papers and available abstracts from Crossref. Your search terms are sent to Crossref.';
    shown=[];searchState=null;results.replaceChildren();more.hidden=true;say('Enter a topic and press Search.');
  };
  sort.onchange=()=>{stop();more.hidden=true;say('Press Search to apply this order.');};
  query.oninput=()=>{if(query.value.trim()!==searchState?.query)more.hidden=true;};
  more.onclick=()=>search(true);
  cancel.onclick=()=>{stop();say('Search cancelled.');};
  desktop.addEventListener('change',availability);
  new MutationObserver(availability).observe(document.body,{attributes:true,attributeFilter:['class']});
  availability();
  return {reset};
}
