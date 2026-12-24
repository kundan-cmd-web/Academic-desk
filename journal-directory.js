import {labFirebaseConfig} from './lab-config.js';
import {isJournalCfpNoticeUrl, requestGeminiJournalDraft, requestGeminiJournalCalls, requestGeminiJournalMetrics} from './image-event-scan.js?v=26.12.24-1';
import {metricChanges, metricIdentity, metricTitle, refreshFields, speedAvailability, speedEvidence, speedFields, speedText, speedValue, storedMetricEvidence, updateJournalMetrics} from './journal-metrics.js?v=26.12.24-1';
import {exportCsv} from './csv-export.js?v=26.12.24-1';

const fields = [
  ['name','Journal name'], ['publisher','Publisher'], ['indexing','Indexing'],
  ['quartile','Scopus quartile'], ['wosQuartile','WoS quartile'],
  ['impactFactor','IF'], ['citeScore','CiteScore'],
  ['apc','Article processing charge'], ['topics','Research areas'], ['note','Notes'],
];
const metrics = fields.slice(3,7);
const speedInputLabel = ([field,label])=>label+(field==='acceptancePercent'?' (%)':' (days)');
const legacySpeed = [['decisionTime','Decision / acceptance time'],['reviewTime','Review time'],
  ['publicationTime','Publication time'],['acceptanceRate','Acceptance rate']];
const decimalMetric = new Intl.NumberFormat('en',{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false});
const apcTab = 'apc-support';
const allTab = 'all-shortlisted';
const apcCatalog = 'https://window-sdlib.iitbhu.ac.in/onoslist';
const apcGuidelines = 'https://window-sdlib.iitbhu.ac.in/guidelines';
const geminiLimits = 'https://aistudio.google.com/usage?timeRange=last-28-days&tab=rate-limit';
const baseUrl = 'https://firestore.googleapis.com/v1/projects/' +
  encodeURIComponent(labFirebaseConfig.projectId) + '/databases/(default)/documents';
const interval = 24 * 60 * 60 * 1000;
const canonical = value => value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') || '';
const ahci = /\bA\s*&?\s*HCI\b|Arts\s*(?:&|and)\s*Humanities\s*Citation\s*Index/gi;
const indexes = value => String(value || '').split(/[,;|/]/).map(field => field.trim()).filter(Boolean);
const cleanIndexes = value => indexes(String(value||'').replace(ahci,'').replace(/\(\s*\)/g,'')).join(', ');
const wosEdition = /\b(SCI|SCIE|SSCI|ESCI)\b/gi;
const wosName = /^(?:WoS|Web of Science)(?: Core Collection)?$/i;
const isWosIndex = value => wosName.test(value) || /\b(?:SCI|SCIE|SSCI|ESCI)\b/i.test(value);
const wosEditions = ['SCI','SCIE','SSCI','ESCI'];
const journalColumns = [
  ['name','Journal Name'], ['publisher','Publisher'], ['scopus','Scopus'], ['@wos','WoS'],
  ...wosEditions.map(edition=>[edition,edition]),
  ['impactFactor','IF'], ['citeScore','CiteScore'], ['onos','ONOS'],
  ['quartile','Scopus Quartile'], ['wosQuartile','WoS Quartile'], ['speed','Speed / acceptance'],
];
const quartiles = ['Q1','Q2','Q3','Q4'];
const indexColumns = ['scopus','@wos',...wosEditions];
const descFirst = new Set([...indexColumns,'impactFactor','citeScore','onos']);
const hasIndex = (journal,index) => indexes(journal.indexing).some(label=>
  index==='@wos' ? isWosIndex(label) : label.toLowerCase()===index.toLowerCase());
const numericMetric = value => {
  const text = String(value ?? '').trim();
  return /^<?\d+(?:\.\d+)?$/.test(text) ? Number(text.replace('<','')) : null;
};
const quartileOrder = value => quartiles.includes(value) ? Number(value.slice(1)) : null;
function indexBadges(value) {
  const declared = indexes(value);
  const editions = [...new Set(declared.flatMap(name=>(name.match(wosEdition) || []).map(code=>code.toUpperCase())))];
  const badges = declared.filter(name=>!isWosIndex(name));
  if (declared.some(isWosIndex)) badges.unshift(editions.length ? 'Web of Science · '+editions.join(', ') : 'Web of Science');
  return badges;
}
function fieldValue(value,field) {
  if (field==='indexing') return cleanIndexes(value);
  if (!metrics.some(([key])=>key===field)) return value;
  if (/^N\/?A$/i.test(value||'')) return 'NA';
  if (['impactFactor','citeScore'].includes(field) && /^\d+(?:\.\d+)?$/.test(value||'')) return decimalMetric.format(Number(value));
  return value;
}
const storedDirectory = snapshot => JSON.parse(snapshot.fields?.contents?.stringValue || 'null');
const documentContents = snapshot => {
  const directory = storedDirectory(snapshot);
  return directory?.schemaVersion === 1 && Array.isArray(directory.journals)
    ? directory.journals.filter(journal => typeof journal?.name === 'string').map(journal => ({
      ...journal, indexing:cleanIndexes(journal.indexing),
    })) : [];
};
const wrap = stringValue => ({stringValue});
const titleKey = value => canonical(value.replace(/&/g,' and '));
const today = () => new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function noticeId(call) {
  const url = new URL(call.url);
  for (const key of [...url.searchParams.keys()]) if (/^(?:utm_.*|dgcid|via|gclid|fbclid)$/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return JSON.stringify([canonical(call.journal), url.hostname.replace(/^www\./,''), url.pathname.replace(/\/$/,''), url.search, canonical(call.title)]);
}
function noticeAliases(call) {
  const [,host,path,query] = JSON.parse(noticeId(call));
  const title = canonical(call.title.replace(/&/g,' and '));
  const aliases = [JSON.stringify([host,path,query,title])];
  // Publishers can link the same issue through both a short URL and its full page.
  aliases.push(JSON.stringify([canonical(call.journal),title,call.deadline || '']));
  return aliases;
}

function combinedShortlist(tabs) {
  const rows = new Map();
  const richness = item=>metrics.filter(([field])=>item[field] && item[field]!=='NA').length;
  for (const tab of tabs) for (const journal of tab.journals) {
    const key = metricIdentity(journal);
    const entry = rows.get(key);
    const record = !entry || richness(journal)>richness(entry.journal) ? journal : entry.journal;
    const fallback = record===journal ? entry?.journal : journal;
    const merged = {...record,sources:{...record.sources}};
    if (fallback?.speedReview && (!merged.speedReview || fallback.speedReview.checkedAt>merged.speedReview.checkedAt)) {
      merged.speedReview = fallback.speedReview;
    }
    for (const [field] of speedFields) {
      const candidate = fallback?.sources?.[field];
      const saved = merged.sources[field];
      if (!merged[field] || (candidate?.url && (!saved?.url || (candidate.checkedAt || '')>(saved.checkedAt || '')))) {
        if (fallback?.[field]!==undefined) {
          merged[field] = fallback[field];
          if (candidate) merged.sources[field] = candidate;
          else delete merged.sources[field];
        }
      }
    }
    rows.set(key,{journal:merged,labels:new Set([...(entry?.labels || []),tab.label]),review:entry?.review || journal.review});
  }
  return [...rows.values()].map(({journal,labels,review})=>({...journal,review,listLabels:[...labels]}));
}

function shortlistComparator(order,onOnos) {
  const priority = {
    name:journal=>journal.name,
    publisher:journal=>journal.publisher || null,
    quartile:journal=>quartileOrder(journal.quartile),
    wosQuartile:journal=>quartileOrder(journal.wosQuartile),
    impactFactor:journal=>numericMetric(journal.impactFactor),
    citeScore:journal=>numericMetric(journal.citeScore),
    scopus:journal=>Number(hasIndex(journal,'Scopus')),
    '@wos':journal=>Number(hasIndex(journal,'@wos')),
    onos:journal=>Number(onOnos(journal)),
    ...Object.fromEntries(wosEditions.map(edition=>[edition,journal=>Number(hasIndex(journal,edition))])),
  };
  return (a,b)=>{
    for (const [field,direction] of order) {
      const av = priority[field](a), bv = priority[field](b);
      const comparison = av===null || bv===null ? Number(av===null)-Number(bv===null) :
        (direction==='asc' ? 1 : -1)*(typeof av==='string' ? av.localeCompare(bv,undefined,{sensitivity:'base'}) : av-bv);
      if (comparison) return comparison;
    }
    return a.name.localeCompare(b.name);
  };
}

export function createJournalDirectory({view,isOpen,identity,getKey,esc,webLink}) {
  let session;
  const current = state => session === state && identity()?.user?.uid === state.user.uid;
  const link = value => webLink(typeof value === 'string' ? value : '');
  const $ = id => view.querySelector('#'+id);
  const storageKey = state => 'trog-journal-watch:' + state.user.uid;
  const notifyStatus = state => {
    if (!current(state)) return;
    if ($('cfpStatus')) $('cfpStatus').textContent = state.status || '';
    const wait = Math.max(0,Number(state.watch.quotaUntil || 0)-Date.now());
    const unavailable = state.checking || !navigator.onLine || state.loading || wait>0;
    if ($('cfpCheck')) $('cfpCheck').disabled = unavailable;
    if ($('cfpPause')) $('cfpPause').hidden = !state.checking;
    const retry = $('cfpRetry');
    if (retry) {
      const count = state.retryTargets?.length || 0;
      retry.hidden = count===0;
      retry.disabled = unavailable;
      if (count) retry.textContent = `Resume pending checks (${count})`;
    }
    if ($('cfpWait')) {
      $('cfpWait').textContent = wait ? `Gemini asked you to retry in about ${Math.ceil(wait/1000)} seconds.` : '';
    }
    if ($('cfpProgress')) {
      const run = state.watch.progress;
      $('cfpProgress').hidden = !run;
      if (run) {
        $('cfpMeter').max = Math.max(1,run.total);
        $('cfpMeter').value = run.processed;
        $('cfpCounts').textContent = `${run.processed} of ${run.total} sites attempted · ${run.checked} confirmed · ${run.processed-run.checked} unconfirmed · ${run.total-run.processed} pending.`;
        $('cfpUsage').textContent = `${run.requests} Gemini API ${run.requests===1?'request':'requests'} sent in this check${run.tokens ? ` · ${run.tokens.toLocaleString()} tokens reported` : ''}.`;
      }
    }
    if ($('cfpRead')) {
      const unread = activeCalls(state).filter(call => !call.read).length;
      $('cfpRead').textContent = unread ? `Journal calls (${unread} new)` : 'Journal calls';
    }
    const remaining = state.retryTargets || [];
    const details = $('cfpUnconfirmed');
    if (details) {
      details.hidden = !remaining.length || state.checking;
      if (!details.hidden) $('cfpUnconfirmedRows').innerHTML = remaining.map(target=>{
        const reason = state.watch.cfpQueue?.reasons?.[target.id] || 'No verification details recorded yet';
        return `<li>${esc(target.name)} · ${esc(reason)}</li>`;
      }).join('');
    }
  };
  const refresh = state => {if (current(state) && isOpen()) render(state);};
  function syncQuotaTimer(state) {
    clearInterval(state.quotaTimer);
    if (Date.now() >= (state.watch.quotaUntil || 0)) return;
    state.quotaTimer = setInterval(()=>{
      notifyStatus(state);
      if (Date.now()>=state.watch.quotaUntil) {
        clearInterval(state.quotaTimer);
        automaticCheck(state);
      }
    },1000);
  }
  function showQueuedChecks(state) {
    const eligible = targets(state);
    const currentTargets = new Map(eligible.map(target=>[target.id,target]));
    let queue = state.watch.cfpQueue;
    if (!queue) {
      const legacy = state.watch.pendingIds;
      const recent = Object.values(state.watch.attempted).some(time=>Date.now()-time<interval);
      // Old releases only stored timestamps for attempted sites. Exclude them when recovering.
      const ids = Array.isArray(legacy) ? legacy : recent ?
        eligible.filter(target=>target.url && Date.now()-(state.watch.attempted[target.id] || 0)>=interval).map(target=>target.id) : [];
      if (!ids.length) return;
      queue = state.watch.cfpQueue = {ids:[...new Set(ids)],confirmed:[],attempted:[],requests:0,tokens:0};
      state.status = 'Recovered the pending journal queue.';
      showCfpTotals(state,queue);
      saveWatch(state);
    }
    const confirmed = new Set(queue.confirmed);
    const attempted = new Set(queue.attempted);
    const customTarget = currentTargets.get(queue.ids[0]);
    if (customTarget && queue.exactUrl) customTarget.url = link(queue.exactUrl) || customTarget.url;
    const outstanding = queue.ids.filter(id=>!confirmed.has(id) && currentTargets.get(id)?.url);
    state.retryTargets = [...outstanding.filter(id=>!attempted.has(id)),...outstanding.filter(id=>attempted.has(id))]
      .map(id=>currentTargets.get(id));
  }
  function showCfpTotals(state,queue) {
    const {ids,attempted,confirmed,requests,tokens} = queue;
    state.watch.progress = {total:ids.length,processed:attempted.length,checked:confirmed.length,requests,tokens};
  }
  function saveWatch(state) {
    try {localStorage.setItem(storageKey(state),JSON.stringify(state.watch));} catch {}
  }
  function activeCalls(state,ids) {
    const entries = ids ? [...ids].map(id => state.watch.calls[id]) : Object.values(state.watch.calls);
    return entries.filter(call => isJournalCfpNoticeUrl(call.url) && (!call.deadline || call.deadline >= today()))
      .sort((a,b) => (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.title.localeCompare(b.title));
  }
  function clear() {
    session?.controller.abort();
    session?.metricsController?.abort();
    clearInterval(session?.quotaTimer);
    clearInterval(session?.timer);
    session = undefined;
    for (const dialog of document.querySelectorAll('dialog[data-journal]')) dialog.remove();
  }
  function start() {
    const person = identity();
    if (!person?.profileId || !person.user?.getIdToken) return;
    if (session?.user.uid !== person.user.uid || session.profileId !== person.profileId) {
      clear();
      session = {...person, controller:new AbortController(), tabs:[], selected:'', filters:{}, status:''};
      try {session.watch = JSON.parse(localStorage.getItem(storageKey(session)) || 'null');} catch {}
      session.watch ||= {};
      session.watch.calls ||= {};
      session.watch.urls ||= {};
      session.watch.attempted ||= {};
      session.status = session.watch.cfpStatus || '';
      const state = session;
      session.timer = setInterval(() => automaticCheck(state),60_000);
      syncQuotaTimer(state);
    }
    if (navigator.onLine && (isOpen() || session.watch.auto)) load(session);
    return session;
  }
  async function request(state,path='',options={}) {
    const token = await state.user.getIdToken();
    const response = await fetch(baseUrl+path,{...options,cache:'no-store',signal:state.controller.signal,
      headers:{Authorization:'Bearer '+token,...(options.body?{'Content-Type':'application/json'}:{})}});
    return response;
  }
  async function load(state,force=false) {
    if (!current(state) || state.loading || (!force && state.loaded) || !navigator.onLine) return;
    state.loading = true;
    state.failed = false;
    try {
      const privateRequest = request(state,'/privateJournalLists/'+encodeURIComponent(state.profileId));
      const sharedRequest = (async () => {
        const documents = [];
        let pageToken = '';
        do {
          const query = new URLSearchParams({pageSize:'100'});
          if (pageToken) query.set('pageToken',pageToken);
          const response = await request(state,'/sharedJournalLists?'+query);
          if (!response.ok) throw Error('Shared journal lists could not load.');
          const page = await response.json();
          documents.push(...(page.documents || []));
          pageToken = page.nextPageToken;
        } while (pageToken);
        return documents;
      })();
      const [personal,shared] = await Promise.allSettled([privateRequest,sharedRequest]);
      if (!current(state)) return;
      const tabs = [];
      const metricDocuments = [];
      let apc;
      if (shared.status === 'fulfilled') {
        const additions = [];
        for (const snapshot of shared.value) {
          const id = snapshot.name.split('/').pop();
          const journals = documentContents(snapshot);
          if (snapshot.fields?.kind?.stringValue === 'workbook') {
            tabs.push({id,label:snapshot.fields.label?.stringValue || 'Lab list',journals});
            metricDocuments.push({snapshot,label:snapshot.fields.label?.stringValue || 'Lab list'});
          } else if(snapshot.fields?.kind?.stringValue === 'addition') {
            additions.push(...journals);
            metricDocuments.push({snapshot,label:'Lab additions'});
          }
          else if (id===apcTab && snapshot.fields?.kind?.stringValue==='apc-support') {
            const listed = journals.filter(row=>typeof row.publisher==='string'&&row.publisher);
          const identifier = value=>String(value || '').replace('-','').toUpperCase();
          const issns = listed.flatMap(row=>[row.issn,row.eissn].map(identifier).filter(Boolean).map(id=>[id,row]));
          apc={id,label:'IIT (BHU) APC support',journals:listed,byTitle:new Map(listed.map(row=>[titleKey(row.name),row])),byIssn:new Map(issns)};
          }
        }
        tabs.sort((a,b) => a.label.localeCompare(b.label));
        tabs.push({id:'additions',label:'Lab additions',journals:additions});
      }
      if (personal.status === 'fulfilled' && personal.value.ok) {
        const snapshot = await personal.value.json();
        if (snapshot.fields?.ownerUid?.stringValue === state.user.uid) {
          tabs.push({id:'private',label:'My private list',journals:documentContents(snapshot),snapshot});
          metricDocuments.push({snapshot,label:'My private list',personal:true});
        }
      }
      if (!current(state)) return;
      state.tabs = tabs;
      state.metricDocuments = metricDocuments;
      state.apc = apc;
      state.loaded = true;
      if (!state.checking) showQueuedChecks(state);
      state.failed = shared.status === 'rejected' || personal.status === 'rejected' ||
        ![200,403,404].includes(personal.value?.status);
      if (!tabs.some(tab => tab.id === state.selected) && state.selected!==apc?.id) {
        state.selected = allTab;
      }
    } catch {
      state.failed = true;
    } finally {
      state.loading = false;
      refresh(state);
      if (state.loaded) automaticCheck(state);
    }
  }
  function dialog(title, body, trigger) {
    const element = document.createElement('dialog');
    element.dataset.journal = '';
    element.setAttribute('aria-label',title);
    element.innerHTML = `<div class="modal"><div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="icon" aria-label="Close">×</button></div>${body}</div>`;
    element.querySelector('button').onclick = () => element.close();
    element.onclick = ({target}) => {if (target === element) element.close();};
    element.addEventListener('close',() => {element.remove();trigger?.focus();},{once:true});
    document.body.append(element);
    element.showModal();
    return element;
  }
  const external = (url,label) => link(url) ? `<a href="${esc(link(url))}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : '';
  function onosRecord(state,journal) {
    const title = state.apc?.byTitle.get(titleKey(journal.name));
    if (title || !state.apc) return title;
    const recorded = String(journal.sources?.impactFactor?.note || '').match(/\bISSN (\d{4}-\d{3}[\dX])/i)?.[1];
    const match = [journal.issn,journal.eissn,recorded].filter(Boolean)
      .map(value=>state.apc.byIssn.get(String(value).replace('-','').toUpperCase())).find(Boolean);
    return match;
  }
  function detail(state,journal,trigger) {
    const id = canonical(journal.name);
    const site = state.watch.urls[id] || journal.url || journal.homepage || '';
    const eligible = onosRecord(state,journal);
    const element = dialog(journal.name,`${eligible?`<p>${external(apcCatalog,'Listed for IIT (BHU) APC support')} · October 2026</p>`:''}
      <dl class="journal-detail-grid">${fields.slice(1).map(([field,label]) => {
      const refreshedIndexing = field==='indexing' && (journal.sources?.scopusIndexing || journal.sources?.wosIndexing);
      const source = refreshedIndexing ? undefined : journal.sources?.[field];
      const provenance = [source?.year,source?.category].filter(Boolean).join(' · ');
      const value = field==='indexing' ? indexBadges(journal[field]).join(' / ') : fieldValue(journal[field],field);
      return `<div><dt>${label}</dt><dd>${esc(value || 'Not recorded')}${provenance ? ' · '+esc(provenance) : ''} ${external(source?.url,'Source')}
      ${field==='indexing'?refreshFields.filter(([key])=>key.endsWith('Indexing') && journal.sources?.[key]).map(([key,indexLabel])=>{
        const info=journal.sources[key];
        return `<small>${esc(indexLabel)}${info.status?' · '+esc(info.status):''} · ${esc(info.year)} · ${external(info.url,'Source')}</small>`;
      }).join(''):''}
      ${source?.note?`<small>${esc(source.note)} ${external(source.publisherUrl,'Journal information')}</small>`:''}</dd></div>`;
    }).join('')}</dl><section class="journal-speed-detail"><h3>Speed / acceptance</h3>
      <dl class="journal-detail-grid">${speedFields.map(([field,label])=>{
        const evidence = speedEvidence(journal,field);
        const context = [evidence?.statistic,evidence?.period || evidence?.year,evidence?.checkedAt && 'Checked '+evidence.checkedAt].filter(Boolean).join(' · ');
        const availability = speedAvailability(journal,field);
        const review = journal.speedReview;
        return `<div><dt>${label}</dt><dd>${speedText(field,evidence?.value) || availability}
          ${!evidence && review?.url ? `<small>${review.checkedAt?'Checked '+esc(review.checkedAt)+' · ':''}${external(review.url,availability==='Not reported'?'Publisher source':'Page checked')}</small>` : ''}
          ${context?`<small>${esc(context)}</small>`:''} ${external(evidence?.url,'Publisher source') || (evidence?.value?' <small>Source not recorded</small>':'')}</dd></div>`;
      }).join('')}</dl><p class="muted">Not reported means the publisher did not give a figure on the metrics page reviewed. Could not verify means there was insufficient publisher evidence.</p>
      ${journal.speedReview?.notes?.length ? `<div class="journal-speed-notes"><h4>Additional timing evidence</h4><ul>${journal.speedReview.notes.map(note=>
        `<li><strong>${esc(note.kind)}</strong> · ${esc(note.text)} <small>${esc(note.period)} · ${external(note.url, 'Source')}</small></li>`).join('')}</ul></div>` : ''}
      <button class="secondary" type="button" data-check-journal-metrics ${!navigator.onLine||state.failed?'disabled':''}>Refresh this journal’s metrics</button>
      ${legacySpeed.some(([field])=>journal[field])?`<details><summary>Previously recorded figures</summary><ul>
        ${legacySpeed.filter(([field])=>journal[field]).map(([field,label])=>`<li>${label} · ${esc(journal[field])}</li>`).join('')}</ul></details>`:''}</section>
      ${journal.review ? `<p class="journal-review">${esc(journal.review)}</p>` : ''}
      ${site ? `<p>${external(site,'Open journal website')}</p>` : ''}
      <form class="journal-site-form"><label>Official website for CFP checks<input name="website" type="url" value="${esc(site)}"></label>
      <div class="row-actions"><button class="secondary" type="submit" value="save">Save checking link</button>
      <button class="primary" type="submit" value="check" ${state.checking || !navigator.onLine ? 'disabled' : ''}>Check this journal</button></div>
      <p role="status"></p></form>`,trigger);
    element.querySelector('[data-check-journal-metrics]').onclick = () => {
      element.close();
      metricsDialog(state,trigger,journal);
    };
    element.querySelector('form').onsubmit = event => {
      event.preventDefault();
      if (!current(state)) return;
      const value = event.currentTarget.website.value.trim();
      if (value && !link(value)) {element.querySelector('[role=status]').textContent = 'Use an HTTP or HTTPS address.';return;}
      if (event.submitter?.value === 'check') {
        if (!value) {element.querySelector('[role=status]').textContent = 'Enter the official journal or CFP page.';return;}
        if (Date.now()<(state.watch.quotaUntil || 0)) {
          element.querySelector('[role=status]').textContent = 'Gemini is still waiting for its retry window.';
          return;
        }
        if (state.checking || !navigator.onLine) return;
        element.close();
        check(state,true,[{id,name:journal.name,url:link(value)}],link(value)!==link(site));
        return;
      }
      if (value) state.watch.urls[id] = link(value);
      else delete state.watch.urls[id];
      delete state.watch.attempted[id];
      saveWatch(state);
      element.querySelector('[role=status]').textContent = 'Checking link saved on this device.';
    };
  }
  async function saveJournal(state,journal,destination) {
    if (!current(state) || !navigator.onLine) throw Error('Connect to the internet and sign in to save.');
    const same = row => canonical(row.name) === canonical(journal.name);
    const personal = state.tabs.find(tab => tab.id === 'private');
    if (destination === 'private') {
      if (!personal) throw Error('The private list could not be opened.');
      if (personal.journals.some(same)) throw Error('This journal is already in your private list.');
      const contents = JSON.stringify({schemaVersion:1,sheet:'Journal List',journals:[...personal.journals,journal]});
      const query = new URLSearchParams({'updateMask.fieldPaths':'contents','currentDocument.updateTime':personal.snapshot.updateTime});
      const response = await request(state,'/privateJournalLists/'+encodeURIComponent(state.profileId)+'?'+query,
        {method:'PATCH',body:JSON.stringify({fields:{contents:wrap(contents)}})});
      if (!response.ok) {
        if ([400,409,412].includes(response.status)) {
          await load(state,true);
          throw Error('Your list changed. Review and try saving again.');
        }
        throw Error('Could not save your private journal.');
      }
      personal.snapshot = await response.json();
      personal.journals.push(journal);
      const metricsDocument = state.metricDocuments?.find(document=>document.personal);
      if (metricsDocument) metricsDocument.snapshot = personal.snapshot;
    } else {
      if (state.tabs.some(tab => tab.id !== 'private' && tab.journals.some(same))) throw Error('This journal is already on a shared list.');
      const sha = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(journal.name)));
      const id = 'addition-'+Array.from(new Uint8Array(sha),byte=>byte.toString(16).padStart(2,'0')).join('');
      const contents = JSON.stringify({schemaVersion:1,journals:[journal]});
      const response = await request(state,'/sharedJournalLists?documentId='+id,{method:'POST',body:JSON.stringify({fields:{
        kind:wrap('addition'),authorId:wrap(state.profileId),contents:wrap(contents),
      }})});
      if (response.status === 409) throw Error('This journal has already been added to the lab list.');
      if (!response.ok) throw Error('Could not save this journal to the lab list.');
      await load(state,true);
    }
    if (!current(state)) return;
    state.selected = destination;
    state.filters = {};
    state.status = destination === 'private' ? 'Saved to your private list.' : 'Saved to Lab additions.';
    refresh(state);
  }
  function metricTargets(state) {
    const targets = new Map();
    for (const document of state.metricDocuments || []) {
      const {journals} = storedDirectory(document.snapshot) || {};
      for (const [index,journal] of (journals || []).entries()) {
        if (typeof journal?.name!=='string' || !metricTitle(journal.name)) continue;
        const key = metricIdentity(journal);
        const target = targets.get(key) || {name:journal.name,website:'',sources:[],records:[]};
        target.website ||= link(journal.url) || link(journal.homepage) ||
          link(Object.values(journal.sources || {}).find(source=>source?.publisherUrl)?.publisherUrl);
        const evidence = [...refreshFields.map(([field])=>field),'indexing'];
        for (const field of evidence) {
          const source = journal.sources?.[field];
          if (source?.url) target.sources.push(source);
        }
        target.records.push({document,index,journal});
        targets.set(key,target);
      }
    }
    return [...targets.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  async function saveMetricChanges(state,selected) {
    const documents = new Map();
    for (const {record,change} of selected) {
      const {document,index} = record;
      if (!document.personal && !identity()?.admin) continue;
      const contents = documents.get(document) || storedDirectory(document.snapshot);
      contents.journals[index] = updateJournalMetrics(contents.journals[index],{[change.field]:change.proposed});
      documents.set(document,contents);
    }
    if (!current(state) || !navigator.onLine) throw Error('Connect to the internet to save your reviewed updates.');
    if (!documents.size) return false;
    const writes = Array.from(documents,([document,contents])=>({
      update:{name:document.snapshot.name,fields:{contents:wrap(JSON.stringify(contents))}},
      updateMask:{fieldPaths:['contents']},
      currentDocument:{updateTime:document.snapshot.updateTime},
    }));
    const response = await request(state,':commit',{method:'POST',body:JSON.stringify({writes})});
    if ([409,412].includes(response.status)) {
      await load(state,true);
      throw Error('A journal list changed while you were reviewing it. Close this window and start a new check.');
    }
    if (!response.ok) throw Error('Your updates could not be saved. Check your connection and permissions, then try again.');
    return true;
  }
  function metricsDialog(state,trigger,journal) {
    const targets = metricTargets(state).filter(target=>!journal || target.records.some(record=>
      metricIdentity(record.journal)===metricIdentity(journal)));
    const admin = Boolean(identity()?.admin);
    const element = dialog(journal ? 'Refresh metrics for '+journal.name : 'Refresh journal metrics',`<div class="journal-refresh">
      <p class="muted">Check ${targets.length} shortlisted journals for IF, CiteScore, quartiles, indexing and publisher-reported speed and acceptance. Journal titles and public source links are sent to Gemini using your key.</p>
      <p class="muted">The app limits requests across tabs in this browser. Large checks can pause while the request window clears.</p>
      ${admin?'':'<p class="muted">You can review shared results. An administrator can save changes to shared lists.</p>'}
      <p role="status" class="muted" data-metrics-status></p>
      <progress hidden max="${Math.max(1,targets.length)}" value="0" aria-label="Journals checked"></progress>
      <div data-metrics-results></div>
      <div class="modal-footer">
        <button class="secondary" type="button" data-metrics-close>Close</button>
        <button class="secondary" type="button" data-metrics-stop hidden>Stop check</button>
        <button class="primary" type="button" data-metrics-run ${!targets.length?'disabled':''}>Check ${targets.length} journals</button>
        <button class="primary" type="button" data-metrics-save hidden disabled>Save selected updates</button>
      </div></div>`,trigger);
    const control = name=>element.querySelector('[data-metrics-'+name+']');
    const progress = element.querySelector('progress');
    const findings = new Map();
    const dialogEvents = new AbortController();
    let proposed = [];
    let activeCheck;
    let saving = false;
    function syncButtons() {
      const unavailable = !navigator.onLine || Boolean(activeCheck) || saving;
      control('run').disabled = unavailable || !targets.length;
      control('save').disabled = unavailable || !control('results').querySelector('[data-metric-update]:checked');
    }
    const signal = AbortSignal.any([dialogEvents.signal,state.controller.signal]);
    window.addEventListener('online',syncButtons,{signal});
    window.addEventListener('offline',syncButtons,{signal});
    const stop = ()=>activeCheck?.abort();
    control('close').onclick = ()=>element.close();
    control('stop').onclick = stop;
    element.addEventListener('close',()=>{
      dialogEvents.abort();
      stop();
      $('journalMetrics')?.focus();
    },{once:true});
    function drawResults(message='') {
      if (!current(state) || !element.open) return;
      const report = new Map(targets.map(target=>[target,refreshFields.map(([field,label])=>{
        const live = findings.get(target)?.[field];
        const saved = target.records.map(({journal})=>storedMetricEvidence(journal,field)).filter(entry=>entry?.url)
          .sort((a,b)=>Number(b.year||0)-Number(a.year||0) || (b.checkedAt||'').localeCompare(a.checkedAt||''))[0];
        const recent = live && (!saved || Number(live.year||0)>=Number(saved.year||0));
        return {label,live:recent?live:null,saved,older:live&&!recent?live:null};
      })]));
      const incomplete = targets.filter(target=>report.get(target).some(item=>!item.live));
      const unchecked = targets.filter(target=>!findings.has(target) || !Object.keys(findings.get(target)).length);
      const unverified = unchecked.filter(target=>findings.has(target)).length;
      proposed = [];
      const rows = targets.map(target=>{
        const entries = target.records.flatMap(record=>metricChanges(record.journal,findings.get(target))
          .map(change=>({record,change})));
        if (!entries.length) return '';
        return `<details class="journal-refresh-entry"><summary>${esc(target.name)} · ${entries.length} proposed ${entries.length===1?'update':'updates'}</summary>
          <ul>${entries.map(entry=>{
            const {record,change} = entry;
            const allowed = record.document.personal || admin;
            const id = proposed.push(entry)-1;
            return `<li><label><input type="checkbox" data-metric-update="${id}" ${!allowed?'disabled':change.recommended?'checked':''}>
              <span>${esc(record.document.label)} · ${esc(change.label)}<br><strong>${esc(change.proposed.value)}</strong>
              ${change.current && change.current!==change.proposed.value?`<small>Current: ${esc(change.current)}${change.previousYear?' ('+esc(change.previousYear)+')':''}</small>`:''}</span></label>
              <small>${esc(change.proposed.year)}${change.proposed.category?' · '+esc(change.proposed.category):''} · ${external(change.proposed.url,'Source')}</small></li>`;
          }).join('')}</ul></details>`;
      }).join('');
      control('status').textContent = `${findings.size} of ${targets.length} journals attempted. ${targets.length-unchecked.length} returned source evidence. ${proposed.length} proposed ${proposed.length===1?'update':'updates'}.${unverified?' '+unverified+' returned no verifiable fields.':''}${message?' '+message:''}`;
      const coverage = refreshFields.map(([,label],index)=>{
        const live = targets.filter(target=>report.get(target)[index].live).length;
        const saved = targets.filter(target=>!report.get(target)[index].live && report.get(target)[index].saved).length;
        return `<li><strong>${esc(label)}</strong><small>${live} live · ${saved} saved source records · ${targets.length-live-saved} without evidence</small></li>`;
      }).join('');
      const cite = (entry,kind) => `${[entry.value,entry.year,entry.category,entry.statistic,entry.period,
        entry.checkedAt && 'Checked '+entry.checkedAt,kind].filter(Boolean).map(esc).join(' · ')} · ${external(entry.url,'Source')}`;
      const reports = targets.map(target=>`<li><details><summary>${esc(target.name)}</summary>
        <ul>${report.get(target).map(({label,live,saved,older})=>`<li><strong>${esc(label)}</strong>
          <small>${live?cite(live,'Live'):saved?cite(saved,'Saved'):'No verified source'}</small>
          ${older?`<small>${cite(older,'Older live result')}</small>`:''}</li>`).join('')}</ul></details></li>`).join('');
      control('results').innerHTML = rows + `<details class="journal-refresh-entry"><summary>Evidence by field</summary><ul>${coverage}</ul></details>
        <details class="journal-refresh-entry"><summary>All journal sources and reporting years</summary><ul>${reports}</ul></details>` + (incomplete.length ? `<details class="journal-refresh-entry">
        <summary>${incomplete.length} journals with missing evidence or checks</summary>
        <ul>${incomplete.map(target=>`<li><strong>${esc(target.name)}</strong>
          <small>${esc(findings.has(target)?report.get(target).filter(item=>!item.live).map(item=>item.label).join(', '):'Not checked')}</small></li>`).join('')}</ul></details>` : '');
      const save = control('save');
      save.hidden = !proposed.some(({record})=>record.document.personal || admin);
      control('results').onchange = syncButtons;
      const run = control('run');
      run.hidden = !unchecked.length;
      run.textContent = 'Retry unconfirmed journals ('+unchecked.length+')';
      syncButtons();
    }
    control('run').onclick = async ()=>{
      if (!current(state) || !navigator.onLine || state.metricsController || saving) return;
      if (state.checking) {
        control('status').textContent = 'A calls-for-papers check is running. Pause it or wait for it to finish before refreshing metrics.';
        return;
      }
      const controller = new AbortController();
      activeCheck = controller;
      state.metricsController = controller;
      syncButtons();
      control('save').hidden = true;
      control('stop').hidden = false;
      let message = '';
      const pending = targets.filter(target=>!Object.keys(findings.get(target) || {}).length);
      let processed = targets.length-pending.length;
      const checkBatch = async batch=>{
        controller.signal.throwIfAborted();
        try {
          const results = await requestGeminiJournalMetrics(batch,key,controller.signal);
          for (const [i,target] of batch.entries()) findings.set(target,results[i]);
        } catch(error) {
          if (controller.signal.aborted || !navigator.onLine || [400,401,403,429].includes(error.status)) throw error;
          if (batch.length>1) {
            for (const target of batch) await checkBatch([target]);
            return;
          }
          findings.set(batch[0],{});
        }
        processed += batch.length;
        progress.value = processed;
        control('status').textContent = `Checking journals · ${processed} of ${targets.length} processed…`;
      };
      let key;
      try {
        key = await getKey(true);
        if (!key) {
          message = 'Add your Gemini key from Calendar to check journal metrics.';
          return;
        }
        progress.hidden = false;
        progress.value = processed;
        control('status').textContent = `Checking journals · ${processed} of ${targets.length} processed…`;
        for (let start=0;start<pending.length;start+=3) await checkBatch(pending.slice(start,start+3));
      } catch(error) {
        message = controller.signal.aborted ? 'Check stopped. You can review the results already found.' :
          !navigator.onLine ? 'Connection lost. Reconnect to retry unfinished checks.' : error.message;
      } finally {
        if (state.metricsController===controller) state.metricsController = null;
        activeCheck = null;
        progress.hidden = true;
        control('stop').hidden = true;
        drawResults(message);
      }
    };
    control('save').onclick = async ()=>{
      const selected = [...control('results').querySelectorAll('[data-metric-update]:checked')]
        .map(input=>proposed[Number(input.dataset.metricUpdate)]);
      saving = true;
      syncButtons();
      control('status').textContent = 'Saving selected updates…';
      try {
        if (await saveMetricChanges(state,selected)) {
          state.metricsStatus = 'Selected journal metrics saved.';
          element.close();
          await load(state,true);
          $('journalMetrics')?.focus();
        }
      } catch(error) {
        control('status').textContent = error.message;
      } finally {
        saving = false;
        syncButtons();
      }
    };
  }
  function importer(state,trigger) {
    const privateOption = state.tabs.some(tab=>tab.id==='private');
    const savePrivate = privateOption && [allTab,'private'].includes(state.selected);
    const element = dialog('Add journal from website',`<div class="journal-import">
      <form id="journalReadWebsite"><label>Official journal website<input name="url" type="url" required placeholder="https://"></label>
      <label>Additional public metrics page (optional)<input name="extra" type="url" placeholder="https://"></label>
      <button class="primary" type="submit">Read website</button></form>
      <p class="muted" role="status">Review the suggested details before saving. You can also enter them yourself.</p>
      <form id="journalReview"><div class="journal-detail-grid">${fields.map(([key,label]) =>
        `<div><label>${label}<input name="${key}" maxlength="${key==='topics'?1200:300}" ${key==='name'?'required':''}></label><small data-source="${key}"></small></div>`).join('')}</div>
      <details class="journal-speed-detail"><summary>Speed / acceptance</summary><div class="journal-detail-grid">
        ${speedFields.map(([key,label])=>`<div><label>${speedInputLabel([key,label])}<input name="${key}" type="number" min="0" ${key==='acceptancePercent'?'max="100"':''} step="any"></label><small data-source="${key}"></small></div>`).join('')}
      </div></details>
      <div class="modal-footer"><label>Save to <select name="destination">
      ${privateOption?`<option value="private" ${savePrivate?'selected':''}>My private list</option>`:''}
      <option value="additions" ${!savePrivate?'selected':''}>Lab additions (visible to lab members)</option></select></label>
      <button class="primary" type="submit">Save journal</button></div></form></div>`,trigger);
    const read = element.querySelector('#journalReadWebsite');
    const review = element.querySelector('#journalReview');
    const status = element.querySelector('[role=status]');
    const controller = new AbortController();
    const signal = AbortSignal.any([state.controller.signal,controller.signal]);
    element.addEventListener('close',()=>controller.abort(),{once:true});
    let draft = {};
    read.onsubmit = async event => {
      event.preventDefault();
      const submit = read.querySelector('button');
      submit.disabled = true;
      review.querySelector('button').disabled = true;
      status.textContent = 'Reading journal website…';
      try {
        const key = await getKey(true);
        if (!key) throw Error('A Gemini key is required to read websites. You can enter the fields below.');
        draft = await requestGeminiJournalDraft(read.url.value,key,read.extra.value,signal);
        for (const [field] of [...fields,...speedFields]) {
          const value = fieldValue(draft[field],field);
          if (value) review.elements[field].value = value;
          const source = draft.sources?.[field];
          const year = source?.year ? ` · ${esc(source.year)}` : '';
          element.querySelector(`[data-source="${field}"]`).innerHTML = value ? external(source?.url,'Source')+year : '';
        }
        status.textContent = 'Review the extracted fields. Check any missing or uncertain values before saving.';
      } catch(error) {
        if (!signal.aborted) status.textContent = error.message;
      } finally {
        submit.disabled = false;
        review.querySelector('button').disabled = false;
      }
    };
    review.onsubmit = async event => {
      event.preventDefault();
      const submit = review.querySelector('button');
      submit.disabled = true;
      try {
        const journal = Object.fromEntries(fields.map(([key])=>[key,fieldValue(review.elements[key].value.trim(),key)]).filter(([,value])=>value));
        for (const [field] of speedFields) {
          const value = speedValue(field,review.elements[field].value);
          if (value!=='') journal[field] = value;
        }
        if (!canonical(journal.name || '')) throw Error('Enter a journal name.');
        const website = read.url.value.trim();
        if (website && !link(website)) throw Error('Use an HTTP or HTTPS journal website.');
        if (website) journal.url = link(website);
        if (journal.url === link(draft.url)) journal.sources = Object.fromEntries(Object.entries(draft.sources || {})
          .filter(([field])=>journal[field] && journal[field] === fieldValue(draft[field],field)));
        await saveJournal(state,journal,review.destination.value);
        element.close();
      } catch(error) {
        if (!signal.aborted) status.textContent = error.message;
      } finally {submit.disabled = false;}
    };
  }
  function targets(state) {
    const matches = new Map();
    for (const tab of state.tabs) for (const journal of tab.journals) {
      const id = canonical(journal.name);
      const url = link(state.watch.urls[id] || journal.url || journal.homepage);
      if (id && (!matches.has(id) || (url && !matches.get(id).url))) matches.set(id,{id,name:journal.name,url});
    }
    return [...matches.values()];
  }
  function callsDialog(state,trigger,newIds) {
    const calls = activeCalls(state,newIds);
    const element = dialog(newIds?'New journal calls for papers':'Journal calls for papers',
      calls.length ? `<ul class="journal-calls">${calls.map(call=>`<li><strong>${external(call.url,call.title)}</strong>
      <p>${esc(call.journal)} · ${call.deadline ? 'Due '+esc(call.deadline) : 'Open · date unspecified'}</p></li>`).join('')}</ul>
      <div class="row-actions"><button class="secondary" type="button" data-cfp-export>Export CSV</button>
      <button class="secondary" type="button" data-cfp-read>Mark these as read</button></div>` :
      '<p class="muted">No active calls have been found. Check the journal websites to look for open calls.</p>',trigger);
    const mark = element.querySelector('[data-cfp-read]');
    const exporter = element.querySelector('[data-cfp-export]');
    if (exporter) exporter.onclick = ()=>exportCsv('journal-calls',['Journal','Call','Deadline','Official link'],
      calls.map(call=>[call.journal,call.title,call.deadline,link(call.url)]));
    if (mark) mark.onclick = () => {
      if (!current(state)) return;
      calls.forEach(call=>{call.read=true;});
      saveWatch(state);
      notifyStatus(state);
      element.close();
    };
  }
  async function automaticCheck(state) {
    if (!current(state) || !state.watch.auto || !navigator.onLine || document.hidden) return;
    if (!state.loaded) {await load(state);return;}
    if (state.watch.paused || Date.now() < Math.max(state.watch.retryAfter || 0,state.watch.quotaUntil || 0)) return;
    if (state.retryTargets?.length && (state.watch.retryAfter ||
        state.retryTargets.some(target=>!state.watch.cfpQueue.attempted.includes(target.id)))) {
      await check(state,false,state.retryTargets);
      return;
    }
    if (state.retryTargets?.length && Date.now()-(state.watch.cfpQueue.finishedAt || Date.now())<interval) return;
    await check(state,false);
  }
  async function check(state,manual,selection,exactPage=false) {
    if (!current(state) || state.loading || state.checking || !navigator.onLine || Date.now()<(state.watch.quotaUntil || 0)) return;
    if (state.metricsController) {
      if (manual) {
        state.status = 'A journal metrics refresh is running. Stop it or wait for it to finish before checking for calls.';
        notifyStatus(state);
      }
      return;
    }
    const resuming = Boolean(selection && selection===state.retryTargets);
    const keepQueue = !selection || resuming || !state.retryTargets?.length;
    const all = selection || targets(state);
    const pending = all.filter(target=>target.url && (resuming || manual || Date.now()-(state.watch.attempted[target.id] || 0)>=interval));
    if (!pending.length && !manual) return;
    const queue = resuming ? state.watch.cfpQueue : {
      ids:pending.map(target=>target.id),confirmed:[],attempted:[],requests:0,tokens:0,
      ...(exactPage ? {exactUrl:pending[0]?.url} : {}),
    };
    if (resuming) exactPage = Boolean(queue.exactUrl);
    const confirmedTargets = new Set(queue.confirmed);
    const attemptedTargets = new Set(queue.attempted);
    if (keepQueue) state.watch.cfpQueue = queue;
    showCfpTotals(state,queue);
    const controller = new AbortController();
    const signal = AbortSignal.any([state.controller.signal,controller.signal]);
    state.cfpController = controller;
    state.checking = true;
    state.status = 'Preparing the CFP check…';
    notifyStatus(state);
    const newIds = new Set();
    const seen = new Map();
    for (const [id,call] of Object.entries(state.watch.calls)) {
      for (const alias of noticeAliases(call)) seen.set(alias,id);
    }
    const missing = all.filter(target=>!target.url).length;
    const summary = () => `${newIds.size} new ${newIds.size===1?'call':'calls'}.` +
      (missing ? ` ${missing} ${missing===1?'journal needs':'journals need'} an official link.` : '');
    function keepPending() {
      queue.attempted = [...attemptedTargets];
      queue.confirmed = [...confirmedTargets];
      if (queue.attempted.length===queue.ids.length) queue.finishedAt ||= Date.now();
      showCfpTotals(state,queue);
      if (keepQueue) {
        showQueuedChecks(state);
        state.watch.pendingIds = state.retryTargets.map(target=>target.id);
      }
      saveWatch(state);
    }
    function record(batch,results,complete) {
      for (const [index,result] of results.entries()) {
        const target = batch[index];
        if (result.checked) {
          confirmedTargets.add(target.id);
          if (queue.reasons) delete queue.reasons[target.id];
        } else if (complete || result.reason) {
          (queue.reasons ||= {})[target.id] = result.reason || 'Publisher evidence could not be verified';
        }
        if (complete || result.checked) {
          attemptedTargets.add(target.id);
          if (keepQueue) state.watch.attempted[target.id] = Date.now();
        }
        for (const call of result.calls) {
          const aliases = noticeAliases(call);
          const id = aliases.map(alias=>seen.get(alias)).find(Boolean) || noticeId(call);
          const previous = state.watch.calls[id];
          if (!previous) newIds.add(id);
          state.watch.calls[id] = {...call,read:Boolean(previous?.read)};
          for (const alias of aliases) seen.set(alias,id);
        }
      }
      keepPending();
    }
    try {
      if (!pending.length) {state.status = summary();return;}
      const key = await getKey(manual);
      if (!key) {state.status = 'Add a Gemini key to check journal websites.';return;}
      if (keepQueue) state.watch.paused = false;
      keepPending();
      const onUsage = ({requests=0,tokens=0}) => {
        queue.requests += requests;
        queue.tokens += tokens;
        keepPending();
        notifyStatus(state);
      };
      for (let start=0; start<pending.length; start+=4) {
        if (!current(state)) return;
        signal.throwIfAborted();
        state.status = resuming ? `Rechecking saved queue · ${Math.min(start+4,pending.length)} of ${pending.length} in progress…` : 'Checking journal websites…';
        notifyStatus(state);
        const batch = pending.slice(start,start+4);
        try {
          const results = await requestGeminiJournalCalls(batch,key,today(),signal,exactPage,onUsage,resuming);
          if (!current(state)) return;
          record(batch,results,true);
        } catch(error) {
          if (current(state) && error.partialCalls) record(batch,error.partialCalls,false);
          throw error;
        }
        notifyStatus(state);
      }
      state.status = summary();
      state.watch.retryAfter = 0;
    } catch(error) {
      if (!current(state)) return;
      if (error.status===429 && error.retryAfter>0) state.watch.quotaUntil = Date.now()+error.retryAfter;
      if (keepQueue) state.watch.paused = controller.signal.aborted;
      if (!controller.signal.aborted) state.watch.retryAfter = Date.now()+(error.retryAfter || 60*60*1000);
      state.status = `${controller.signal.aborted ? 'Check paused.' : error.message} ${summary()}`;
    } finally {
      state.checking = false;
      state.cfpController = null;
      if (keepQueue) state.watch.cfpStatus = state.status;
      if (current(state)) keepPending();
      if (current(state)) syncQuotaTimer(state);
      notifyStatus(state);
      if (current(state) && activeCalls(state,newIds).length && !document.querySelector('dialog[open]')) {
        callsDialog(state,$('cfpRead'),newIds);
      }
    }
  }
  function renderApc(state) {
    const catalog = state.apc.journals;
    const publishers = [...new Set(catalog.map(row=>row.publisher))].sort((a,b)=>a.localeCompare(b));
    const filter = state.apcFilter ||= {query:'',publisher:'',page:0};
    const size = 25;
    $('apcDirectory').innerHTML = `<p class="muted">October 2026 ONOS list. Funding is subject to author eligibility and available funds.
      ${external(apcGuidelines,'Eligibility and how to apply')} · ${external(apcCatalog,'Official IIT (BHU) list')}</p>
      <div class="journal-filters apc-filters"><label>Search APC titles<input type="search" id="apcSearch" value="${esc(filter.query)}" placeholder="Title, subject, publisher or ISSN"></label>
      <label>Provider<select id="apcPublisher"><option value="">All providers</option>${publishers.map(name=>`<option ${name===filter.publisher?'selected':''}>${esc(name)}</option>`).join('')}</select></label></div>
      <p class="muted" id="apcCount" role="status"></p><ul class="journal-results apc-results" id="apcRows"></ul>
      <div class="row-actions apc-pages"><button type="button" class="secondary" id="apcExport">Export CSV</button><button type="button" class="secondary" id="apcPrev">Previous</button>
      <button type="button" class="secondary" id="apcNext">Next</button></div>`;
    const draw = () => {
      const terms = titleKey(filter.query).split(' ').filter(Boolean);
      const compact = filter.query.trim().replace(/[\s-]/g,'').toUpperCase();
      const rows = catalog.filter(row=>{
        if (filter.publisher && row.publisher!==filter.publisher) return false;
        const searchable = titleKey([row.name,row.publisher,row.topics,row.issn,row.eissn].filter(Boolean).join(' '));
        return terms.every(term=>searchable.includes(term)) || (/^\d{4,7}[\dX]?$/.test(compact) &&
          [row.issn,row.eissn].some(id=>id?.replace('-','').toUpperCase().includes(compact)));
      });
      const start = filter.page*size;
      $('apcCount').textContent = rows.length ? `Showing ${start+1}–${Math.min(start+size,rows.length)} of ${rows.length} titles` : 'No matching titles';
      $('apcRows').innerHTML = rows.slice(start,start+size).map(row=>`<li class="journal-result apc-result"><div>
        <strong>${esc(row.name)}</strong><p class="muted">${esc(row.publisher)}</p>${row.topics?`<p>${esc(row.topics)}</p>`:''}</div>
        <dl>${[['issn','Print ISSN'],['eissn','Online ISSN']].filter(([key])=>row[key]).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(row[key])}</dd></div>`).join('')}</dl></li>`).join('');
      $('apcPrev').disabled = filter.page===0;
      $('apcNext').disabled = start+size>=rows.length;
      $('apcExport').disabled = !rows.length;
      $('apcExport').onclick = ()=>exportCsv('onos-apc-directory',['Journal Name','Publisher','Print ISSN','Online ISSN','Research areas'],
        rows.map(row=>[row.name,row.publisher,row.issn,row.eissn,row.topics]));
    };
    const changeFilter = () => {
      filter.query = $('apcSearch').value;
      filter.publisher = $('apcPublisher').value;
      filter.page = 0;
      draw();
    };
    $('apcSearch').oninput = $('apcPublisher').onchange = changeFilter;
    $('apcPrev').onclick = () => {filter.page--;draw();};
    $('apcNext').onclick = () => {filter.page++;draw();};
    draw();
  }
  function render(state=start()) {
    if (!state || !current(state)) return;
    const isApc = state.selected===apcTab && state.apc;
    const shortlist = {id:allTab,label:'All shortlisted journals',journals:combinedShortlist(state.tabs)};
    const lists = state.loaded ? [shortlist,...state.tabs] : state.tabs;
    const tabs = state.apc ? [...lists,state.apc] : lists;
    const tab = lists.find(tab=>tab.id===state.selected);
    const journals = tab?.journals || [];
    const onOnos = journal=>Boolean(onosRecord(state,journal));
    const options = (values,selected) => values.map(value=>`<option ${value===selected?'selected':''}>${esc(value)}</option>`).join('');
    const names = [...new Set(journals.flatMap(journal=>indexes(journal.indexing)))].sort();
    const otherNames = names.filter(name=>!isWosIndex(name) && name.toLowerCase()!=='scopus');
    view.innerHTML = `<section class="panel journal-directory" aria-labelledby="journalListTitle">
      <header class="section-head"><div><h2 id="journalListTitle">Journal List</h2>
      <p class="muted">Journal shortlists and calls for papers</p></div>
      ${isApc?'':`<div class="row-actions journal-header-actions">${tab?`<label class="shortlist-search"><span class="sr-only">Search Journal, publisher or research area</span>
      <input id="journalSearch" type="search" value="${esc(state.filters.query||'')}" placeholder="Search Journal, publisher or research area"></label>`:''}
      <button type="button" class="secondary" id="journalMetrics" aria-haspopup="dialog" ${!navigator.onLine||!state.loaded||state.failed?'disabled':''}>Refresh journal metrics</button>
      ${tab?'<button type="button" class="secondary" id="journalExport">Export CSV</button>':''}
      <button type="button" class="primary" id="journalAdd" ${!navigator.onLine||!state.loaded?'disabled':''}>Add from website</button></div>`}</header>
      <p class="muted journal-metrics-status" role="status">${esc(state.metricsStatus || '')}</p>
      ${isApc?'':`<div class="journal-watch"><div class="row-actions"><button class="secondary" type="button" id="cfpCheck">Check for calls</button>
      <button class="secondary" type="button" id="cfpPause" hidden>Pause CFP check</button>
      <button class="secondary" type="button" id="cfpRetry" hidden>Resume pending checks</button>
      <button class="secondary" type="button" id="cfpRead">Journal calls</button></div>
      <label class="cfp-auto"><input type="checkbox" id="cfpAuto" aria-describedby="cfpAutoHelp" ${state.watch.auto?'checked':''}> Automatically check for calls for papers</label>
      <p class="muted" id="cfpAutoHelp">When enabled, TROG Desk checks for new calls about once a day while it’s open and online. Alerts appear here on this device. Journal metrics refresh separately.</p>
      <div id="cfpProgress" class="cfp-progress" hidden><label for="cfpMeter">CFP check progress</label>
      <progress id="cfpMeter" max="1" value="0" aria-describedby="cfpCounts"></progress>
      <p class="muted" id="cfpCounts"></p><p class="muted" id="cfpUsage"></p></div>
      <p class="muted" id="cfpWait"></p><p class="muted" role="status" id="cfpStatus"></p>
      <details id="cfpUnconfirmed" hidden><summary>Why journals are still pending</summary><ul id="cfpUnconfirmedRows"></ul></details>
      <p class="muted">See your project’s actual limits and usage in ${external(geminiLimits,'Google AI Studio')}.</p></div>`}
      ${state.loading&&!state.loaded?'<p role="status">Loading journal lists…</p>':''}
      ${!navigator.onLine&&!state.loaded?'<p>Connect to the internet to open Journal List.</p>':''}
      ${state.failed?'<p>Some lists could not load. <button class="secondary" type="button" id="journalRetry">Retry</button></p>':''}
      <div class="row-actions journal-tabs" role="group" aria-label="Journal lists">${tabs.map(tab=>
        `<button type="button" class="secondary" data-journal-tab="${esc(tab.id)}" aria-pressed="${tab.id===state.selected}">${esc(tab.label)} (${tab.journals.length})</button>`).join('')}</div>
      ${isApc?'<div id="apcDirectory"></div>':''}
      ${tab?`<div class="shortlist-filters">
      <label>Indexing<select id="journalIndex"><option value="">All indexes</option>
      ${options(['Scopus'],state.filters.index)}
      <optgroup label="Web of Science (WoS)"><option value="@wos" ${state.filters.index==='@wos'?'selected':''}>All Web of Science entries</option>
      ${options(wosEditions,state.filters.index)}</optgroup>
      ${options(otherNames,state.filters.index)}</select></label>
      ${state.apc?`<label>ONOS<select id="journalOnos"><option value="">All shortlist titles</option><option value="listed" ${state.filters.onos==='listed'?'selected':''}>ONOS-listed</option><option value="other" ${state.filters.onos==='other'?'selected':''}>Outside the ONOS list</option></select></label>`:''}
      ${[['scopus','Scopus'],['wos','WoS']].map(([group,label])=>`<fieldset class="journal-quartiles">
        <legend>${label}</legend><div>${quartiles.map(value=>`<label><input type="checkbox" data-journal-quartile="${group}" value="${value}" ${state.filters[group+'Quartiles']?.includes(value)?'checked':''}>${value}</label>`).join('')}</div>
      </fieldset>`).join('')}</div>
      <div class="journal-list-overview"><p class="muted" id="journalOrderContext" aria-live="polite"></p>
      <div class="row-actions"><label class="journal-sort-mode"><input type="checkbox" id="journalCombineSort" ${state.filters.combine?'checked':''}> Combine sorts</label>
      <button class="secondary" type="button" id="journalResetSort" hidden>Reset sort</button><p class="muted" id="journalCount" role="status"></p></div></div>
      <div class="journal-table-wrap"><table class="table journal-table" role="table" aria-label="Shortlisted journals"><thead role="rowgroup">
      <tr role="row">${journalColumns.map(([field,label])=>`<th role="columnheader" scope="col" data-column="${field}">
      ${field==='speed'?label:`<button type="button" class="event-column-sort" data-journal-sort="${field}">${label} <span aria-hidden="true">↕</span></button>`}</th>`).join('')}</tr>
      </thead><tbody id="journalResults" role="rowgroup"></tbody></table></div>`:''}</section>`;
    notifyStatus(state);
    $('journalRetry')?.addEventListener('click',()=>load(state,true));
    for (const button of view.querySelectorAll('[data-journal-tab]')) button.onclick = () => {
      const id = button.dataset.journalTab;
      state.selected=id;
      state.filters={};
      render(state);
      [...view.querySelectorAll('[data-journal-tab]')].find(button=>button.dataset.journalTab===id)?.focus();
    };
    if (isApc) {renderApc(state);return;}
    $('journalAdd').onclick = () => importer(state,$('journalAdd'));
    $('journalMetrics').onclick = () => metricsDialog(state,$('journalMetrics'));
    $('cfpCheck').onclick = () => check(state,true);
    $('cfpPause').onclick = () => state.cfpController?.abort();
    $('cfpRetry').onclick = () => check(state,true,state.retryTargets);
    $('cfpRead').onclick = () => callsDialog(state,$('cfpRead'));
    $('cfpAuto').onchange = event => {
      state.watch.auto = event.target.checked;
      if (state.watch.auto) state.watch.paused = false;
      saveWatch(state);
      if (state.watch.auto) automaticCheck(state);
    };
    if (!tab) return;
    const draw = () => {
      const query = $('journalSearch').value, terms = titleKey(query).split(' ').filter(Boolean);
      const index = $('journalIndex').value;
      const selected = group=>[...view.querySelectorAll(`[data-journal-quartile="${group}"]:checked`)].map(input=>input.value);
      const scopusQuartiles = selected('scopus'), wosQuartiles = selected('wos');
      const order = state.filters.order || [['name','asc']];
      const combine = $('journalCombineSort').checked;
      const onos = $('journalOnos')?.value || '';
      state.filters = {query,index,scopusQuartiles,wosQuartiles,order,combine,onos};
      const orderLabel = ([field,direction])=> ['name','publisher'].includes(field) ? (direction==='asc'?'A–Z':'Z–A') :
        ['quartile','wosQuartile'].includes(field) ? (direction==='asc'?'Q1 first':'Q4 first') :
        ['impactFactor','citeScore'].includes(field) ? (direction==='asc'?'lowest first':'highest first') :
        direction==='asc'?'unlisted first':'listed first';
      const sortLabel = field => field==='name' ? 'Journal name' : journalColumns.find(([key])=>key===field)[1];
      $('journalOrderContext').textContent = order.map((criterion,i)=>(order.length>1 ? (i+1)+'. ' : '')+
        sortLabel(criterion[0])+' · '+orderLabel(criterion)).join('  /  ') || 'Select column headers in priority order.';
      $('journalResetSort').hidden = order.length===1 && order[0][0]==='name' && order[0][1]==='asc';
      for (const button of view.querySelectorAll('[data-journal-sort]')) {
        const rank = order.findIndex(([field])=>field===button.dataset.journalSort);
        const direction = order[rank]?.[1];
        const header = button.closest('th');
        const label = sortLabel(button.dataset.journalSort);
        button.dataset.sorted = String(rank>=0);
        header.setAttribute('aria-sort',rank===0 ? direction==='asc'?'ascending':'descending' : 'none');
        button.setAttribute('aria-label',rank<0 ? 'Sort by '+label : label+', '+orderLabel(order[rank])+(order.length>1?', priority '+(rank+1):'')+'. Reverse sort');
        button.querySelector('span').textContent = rank<0 ? '↕' : (order.length>1 ? (rank+1)+' ' : '')+(direction==='asc'?'↑':'↓');
      }
      const matches = journals.filter(journal => (!index||hasIndex(journal,index)) &&
        (!scopusQuartiles.length||scopusQuartiles.includes(journal.quartile)) &&
        (!wosQuartiles.length||wosQuartiles.includes(journal.wosQuartile)) &&
        (!onos||onOnos(journal)===(onos==='listed')) &&
        terms.every(term=>titleKey([journal.name,journal.publisher,journal.topics].filter(Boolean).join(' ')).includes(term)))
        .sort(shortlistComparator(order,onOnos));
      $('journalCount').textContent = `${matches.length} of ${journals.length} journals`;
      $('journalResults').innerHTML = matches.map((journal,i)=>`<tr role="row"><td role="cell" class="journal-name">
        <button type="button" class="research-title-button" data-journal-row="${i}">${esc(journal.name)}</button>
        ${onOnos(journal)?'<span class="journal-onos" title="Listed for IIT (BHU) APC support">ONOS</span>':''}
        ${journal.listLabels?`<p class="muted journal-list-labels">${esc(journal.listLabels.join(' · '))}</p>`:''}
        ${journal.review?'<p><span class="journal-review">Indexing needs review</span></p>':''}</td>
        ${journalColumns.slice(1).map(([column,label])=>`<td role="cell" data-label="${label}">${indexColumns.includes(column) ?
          (hasIndex(journal,column)?'<span class="journal-index-mark" aria-label="Listed" role="img">✓</span>':'<span aria-label="Unlisted" role="img">–</span>') :
          column==='onos' ? (onOnos(journal)?'<span class="journal-onos">ONOS APC list</span>':'–') :
          column==='speed' ? speedSummary(journal) :
          esc(fieldValue(journal[column],column) || '–')}</td>`).join('')}</tr>`).join('') ||
        `<tr role="row"><td colspan="${journalColumns.length}" class="empty">No journals match this view.</td></tr>`;
      for (const button of view.querySelectorAll('[data-journal-row]')) button.onclick = ()=>detail(state,matches[Number(button.dataset.journalRow)],button);
      $('journalExport').disabled = !matches.length;
      $('journalExport').onclick = ()=>exportCsv('journal-shortlist',[
        ...journalColumns.filter(([key])=>key!=='speed').map(([, label])=>label),
        ...metrics.flatMap(([,label])=>[label+' source',label+' reporting year']),
        ...speedFields.flatMap(([,label])=>[label,label+' source',label+' reporting year',label+' reporting period',label+' checked',label+' statistic',label+' availability']),
        'Additional timing evidence','Website','Indexing note',
      ],matches.map(journal=>[
        ...journalColumns.filter(([key])=>key!=='speed').map(([key])=>indexColumns.includes(key) ? (hasIndex(journal,key)?'Listed':'') :
          key==='onos' ? (onOnos(journal)?'Listed':'') : fieldValue(journal[key],key)),
        ...metrics.flatMap(([field])=>[link(journal.sources?.[field]?.url),journal.sources?.[field]?.year]),
        ...speedFields.flatMap(([field])=>{const info=speedEvidence(journal,field);return [speedText(field,info?.value),
          info?.url || (!info ? journal.speedReview?.url : ''),info?.year,info?.period,info?.checkedAt || (!info ? journal.speedReview?.checkedAt : ''),
          info?.statistic,info?.url?'Publisher figure':info?'Source not recorded':speedAvailability(journal,field)];}),
        (journal.speedReview?.notes || []).map(note=>[note.kind,note.text,note.period,link(note.url)].join(' · ')).join('\n'),
        link(journal.url || journal.homepage),journal.review,
      ]));
    };
    function speedSummary(journal) {
      const data = [speedFields[0],speedFields.at(-1),...speedFields.slice(1,-1)].map(([field,label])=>{
        const info = speedEvidence(journal,field);
        return {label,value:speedText(field,info?.value)};
      }).filter(item=>item.value);
      if (!data.length) {
        const label = speedFields.every(([field])=>speedAvailability(journal,field)==='Not reported') ? 'Not reported' : 'Could not verify';
        return '<span class="muted">'+label+'</span>';
      }
      const items = values=>values.map(({label,value})=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
      return `<dl class="speed-readout">${items(data.slice(0,2))}</dl>${data.length>2?`<details class="speed-more">
        <summary>${data.length-2} more metrics</summary><dl class="speed-readout">${items(data.slice(2))}</dl></details>`:''}`;
    }
    $('journalSearch').oninput = draw;
    for (const control of view.querySelectorAll('#journalIndex,#journalOnos,[data-journal-quartile]')) control.onchange = draw;
    $('journalCombineSort').onchange = () => {
      state.filters.order = $('journalCombineSort').checked && !$('journalResetSort').hidden ? state.filters.order :
        $('journalCombineSort').checked ? [] : [state.filters.order[0] || ['name','asc']];
      draw();
    };
    $('journalResetSort').onclick = () => {
      state.filters.order = [['name','asc']];
      $('journalCombineSort').checked = false;
      draw();
      view.querySelector('[data-journal-sort="name"]').focus();
    };
    for (const button of view.querySelectorAll('[data-journal-sort]')) button.onclick = () => {
      const field = button.dataset.journalSort;
      const order = state.filters.combine ? [...state.filters.order] : [];
      const direction = state.filters.order.find(([key])=>key===field)?.[1];
      const next = direction ? (direction==='asc'?'desc':'asc') : (descFirst.has(field)?'desc':'asc');
      const rank = order.findIndex(([key])=>key===field);
      if (rank<0) order.push([field,next]);
      else order[rank] = [field,next];
      state.filters.order = order;
      draw();
    };
    draw();
  }
  window.addEventListener('online',() => {const state = start();if (state) {refresh(state);automaticCheck(state);}});
  window.addEventListener('offline',() => {if (session) refresh(session);});
  return {start,render,clear};
}
