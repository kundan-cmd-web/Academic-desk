import {createJournalDirectory} from './journal-directory.js?v=26.12.19-1';
import {decisionParts, gmailDecisionHeaders, gmailDecisionMessages, gmailDecisionRequest, gmailDecisionRule, gmailDecisionScope, matchGmailDecision} from './gmail-decisions.mjs?v=26.12.19-3';
import {exportCsv} from './csv-export.js?v=26.12.19-1';
import { all, put, remove, saveMergedEvent, isBinned, changePersonalBin, applyPersonalBackup, erasePersonalRecords, validDate } from './db.js?v=26.12.02-7';
import { eventSourceUrl, requestGeminiEventDraft, requestGeminiLinkDraft, verifiedScanAdmin } from './image-event-scan.js?v=26.12.19-1';
import { combineEventDetails, mergeDeadlineRows, deadlineKey, mergePersonalEvents, omitMergedCopies } from './event-merge.js?v=26.12.16-8';
import { moveDate, openDeadline, submissionDeadline, hasUpcomingDeadline, matchesMemberStage, resolveReminder, syncSummary, sharedCopyFingerprint } from './workflow-tools.js?v=26.12.16-9';
const $=s=>document.querySelector(s),view=$('#view'),today=new Date();today.setHours(0,0,0,0);let events=[],submissions=[],route='lab',month=new Date(today.getFullYear(),today.getMonth(),1),search='',googleClientId=localStorage.getItem('academic-desk-google-client-id')||'',googleTokenClient,deadlineTypeFilter='',deadlineQuickFilter='all',autoDriveSync=localStorage.getItem('academic-desk-auto-drive-sync')==='true',syncTimer;
const APP_VERSION='TROG Desk v26.12.19';
function workspaceHeading(icon,text) {
  return '<span class="workspace-heading"><span class="workspace-heading-icon" aria-hidden="true">'+dashboardCategoryIcon(icon)+'</span><span>'+esc(text)+'</span></span>';
}
function workspaceViewKey(screen) {
  return 'trog-view:'+screen+':'+(currentMemberId()||'local');
}
function readWorkspaceView(screen) {
  try { return JSON.parse(localStorage.getItem(workspaceViewKey(screen))||'{}')||{}; }
  catch { return {}; }
}
function saveWorkspaceView(screen,settings) {
  try { localStorage.setItem(workspaceViewKey(screen),JSON.stringify(settings));return true; }
  catch { return false; }
}
const itemCount=(count,singular,plural=singular+'s')=>count+' '+(count===1?singular:plural);
function workflowMetric({key,label,icon,tone='',count}, attribute) {
  return `<button type="button" class="workflow-metric" ${attribute}="${key}" aria-pressed="false" data-tone="${tone}">
    ${workspaceHeading(icon,label)}<span class="workflow-metric-value"><strong>${count}</strong><span class="workflow-metric-state" aria-hidden="true"></span></span></button>`;
}
function setWorkflowSelection(button,selected) {
  button.setAttribute('aria-pressed',String(selected));
  const mark=button.querySelector('.workflow-metric-state');
  if(mark)mark.textContent=selected?'Selected':'';
}
function recordActionIcon(action) {
  const path=action==='edit' ? '<path d="m16 3 5 5-12 12-6 1 1-6L16 3Z M14 5l5 5"/>'
    : '<path d="M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7"/>';
  return '<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
}

// Installation stays available before sign-in and on every route.
let installPrompt;
let installationConfirmed = false;
const installButton = document.getElementById('installApp');
const standaloneMode = window.matchMedia('(display-mode: standalone)');
function refreshInstallButton() {
  installButton.hidden = installationConfirmed || standaloneMode.matches || navigator.standalone === true;
}
function showInstallHelp(message = '') {
  document.getElementById('installHelp')?.close();
  const dialog = document.createElement('dialog');
  dialog.id = 'installHelp';
  dialog.setAttribute('aria-labelledby','installHelpTitle');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  const instructions = ios
    ? '<p>Open TROG Desk in <strong>Safari</strong>, then:</p><ol><li>Tap <strong>Share</strong> in the browser toolbar.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li></ol>'
    : android
      ? '<p>Open TROG Desk in <strong>Chrome</strong>, then:</p><ol><li>Open the browser’s <strong>three-dot menu</strong>.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Tap <strong>Install</strong> or <strong>Add</strong>.</li></ol>'
      : '<p>In <strong>Chrome or Edge</strong>, use the install icon in the address bar or find <strong>Install TROG Desk</strong> in the browser menu. In Safari on Mac, choose <strong>File → Add to Dock</strong> if available.</p>';
  dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="installHelpTitle">Install TROG Desk</h2><button type="button" class="icon" aria-label="Close installation instructions">×</button></div>' +
    (message ? '<p role="status">'+esc(message)+'</p>' : '') + instructions +
    '<p class="muted">If you opened this link inside another app, open it in your phone’s browser first. Installation options depend on your browser.</p>' +
    '<p class="muted">Open online once to cache the app. Shared updates need an internet connection; cached records remain available offline.</p></div>';
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close',()=>{dialog.remove();if(!installButton.hidden)installButton.focus();},{once:true});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  document.body.append(dialog);dialog.showModal();
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installPrompt=event;refreshInstallButton();
});
window.addEventListener('appinstalled',()=>{
  installPrompt=null;installationConfirmed=true;refreshInstallButton();
  document.getElementById('installHelp')?.close();
});
standaloneMode.addEventListener?.('change',refreshInstallButton);
installButton.onclick=async()=>{
  if (!installPrompt) {showInstallHelp();return;}
  const prompt=installPrompt;
  installPrompt=null;installButton.disabled=true;
  try {
    const result=await prompt.prompt();
    const choice=await (prompt.userChoice || Promise.resolve(result));
    if(choice?.outcome==='dismissed')showInstallHelp('Installation was cancelled. You can install later using the browser menu.');
  } catch {showInstallHelp('The browser could not open its installation prompt. Try the steps below.');}
  finally {installButton.disabled=false;refreshInstallButton();}
};
refreshInstallButton();
const NAV=[['lab','Lab Workspace Dashboard'],['members','Lab members'],['events','All events'],['journal-list','Journal List'],['deadlines','Personal deadlines'],['calendar','Calendar'],['submissions','My submissions'],['notifications','Personal reminders'],['bin','Bin'],['backup','Data backup & sync'],['settings','Settings']];
const EVENT_CATEGORIES = [
  ['conferences', 'Conferences'],
  ['journals', 'Articles'],
  ['funding', 'Grants & funding'],
  ['others', 'Others'],
];
const eventListRoutes = new Set(['events', ...EVENT_CATEGORIES.map(([key]) => key), 'cfp']);

function eventCategory(event) {
  const type = String(event.type || '').trim();
  if (fundingTypes.includes(type)) return 'funding';
  const article = /\b(?:journals?|special[ -]issues?|calls?[ -]for[ -](?:papers?|manuscripts?)|cfp|articles?)\b/i;
  if (article.test(type)) return 'journals';
  if (/^(?:conference|other|unknown|unspecified)?$/i.test(type)) {
    const journalDeadline = (event.deadlines || []).some(deadline => /journal submission|special[ -]issue deadline/i.test(deadline.type));
    const articleTitle = article.test(event.title || '');
    if (journalDeadline || articleTitle || (!/^conference$/i.test(type) && article.test(event.publication || ''))) return 'journals';
    if (/^conference$/i.test(type) || /\bconference\b/i.test(event.title || '')) return 'conferences';
  }
  return 'others';
}
const fundingTypes = ['Research Grant','Call for Proposals (CFP)','Request for Proposals (RFP)','Funding Opportunity','Call for Applications (CFA)','Fellowship','Scholarship'];
const eventTypeChoices = [
  ['Conference','Conference'], ['Workshop','Workshop'], ['Seminar','Seminar / webinar / symposium'],
  ['Article','Article / call for papers'], ['Research Grant','Grant / funding call'],
  ['Fellowship','Fellowship / scholarship'], ['Other','Other'],
];
function eventTypeGroup(value) {
  if (['Seminar','Symposium','Webinar','Meeting','Presentation'].includes(value)) return 'Seminar';
  if (/article|journal|special issue|call for papers/i.test(value)) return 'Article';
  if (['Fellowship','Scholarship'].includes(value)) return 'Fellowship';
  if (fundingTypes.includes(value)) return 'Research Grant';
  return eventTypeChoices.some(([key]) => key === value) ? value : 'Other';
}
function populateEventTypes(select, current = '') {
  const group = current ? eventTypeGroup(current) : '';
  select.replaceChildren(...eventTypeChoices.map(([value,label]) => {
    const stored = value === group ? current : value;
    return new Option(label,stored,value === group,value === group);
  }));
  select.value = current || 'Conference';
}
const workStages = {
  'Journal Paper':['Draft Stage','Submitted','Under Review','Revision Required','Revision Submitted','Accepted','Rejected','Published'],
  'Book Chapter':['Draft Stage','Submitted','Under Review','Revision Required','Revision Submitted','Accepted','Rejected','Published'],
  'Conference Paper':['Submitted','Under Review','Accepted','Rejected','Presented','Published'],
  'Poster':['Submitted','Presented','Rejected'],
  'Proposal':['Submitted','Accepted','Rejected'],
  'Planning':['Targeting','Pending','Want to discuss','Needs review','Drafting'],
  'Academic activity':['Research in Progress','Paper Drafting','Award','Grant awarded','Presentation delivered','Completed'],
};
function workStatus(type, stage) {
  return ['Planning','Academic activity'].includes(type) ? stage : type + ' ' + stage;
}
const categorizedStatuses = Object.entries(workStages).flatMap(([type,stages])=>stages.map(stage=>workStatus(type,stage)));
function inferWorkType(status, eventType = '') {
  const explicit = Object.keys(workStages).find(type=>status?.startsWith(type + ' '));
  if (explicit) return explicit;
  if (workStages.Planning.includes(status)) return 'Planning';
  if (workStages['Academic activity'].includes(status)) return 'Academic activity';
  if (/journal|article|special issue|call for papers/i.test(eventType)) return 'Journal Paper';
  if (fundingTypes.includes(eventType)) return 'Proposal';
  if (/poster/i.test(status || eventType)) return 'Poster';
  return 'Conference Paper';
}
function configureWorkStages(stageSelect, status = '', savedType = '', eventType = '', includeActivity = false, allowPlanning = true) {
  const form = stageSelect.form;
  let typeSelect = form.elements.namedItem('workflowType');
  if (!typeSelect) {
    const label = document.createElement('label');
    label.textContent = 'Work type';
    typeSelect = document.createElement('select');
    typeSelect.name = 'workflowType';
    typeSelect.setAttribute('aria-label','Work type');
    label.append(typeSelect);
    stageSelect.closest('label').before(label);
  }
  const available = Object.keys(workStages).filter(type=>(includeActivity || type!=='Academic activity') && (allowPlanning || type!=='Planning'));
  let type = available.includes(savedType) ? savedType : inferWorkType(status,eventType);
  if (!available.includes(type)) type=allowPlanning ? 'Planning' : 'Conference Paper';
  typeSelect.replaceChildren(...available.map(value=>new Option(value==='Planning'?'Planning / discussion':value,value)));
  typeSelect.value=type;
  const fill = current => {
    stageSelect.replaceChildren(new Option('Choose stage',''));
    for (const stage of workStages[typeSelect.value]) stageSelect.add(new Option(stage,workStatus(typeSelect.value,stage)));
    if (current && ![...stageSelect.options].some(option=>option.value===current)) {
      stageSelect.add(new Option('Current · ' + submissionLabel(current),current));
    }
    stageSelect.value=current;
  };
  fill(status);
  typeSelect.onchange=()=>fill('');
}
const submissionStatuses = ['Abstract','Full Paper','Proposal','Poster','Application','Revised Paper','Camera-ready Paper'].flatMap(type =>
  ['Submitted','Under Review','Revision Required','Accepted','Rejected','Withdrawn'].map(action => type + ' ' + action));
function submissionLabel(status) {
  const legacy = {'Submitted':'Submitted (type unspecified)','Accepted':'Accepted (type unspecified)',
    'Rejected':'Rejected (type unspecified)','Withdrawn':'Withdrawn (type unspecified)',
    'Under review':'Under Review (type unspecified)','Under Review':'Under Review (type unspecified)',
    'Revision required':'Revision Required (type unspecified)','Revision Required':'Revision Required (type unspecified)',
    'Applied':'Application Submitted','Camera-Ready Submitted':'Camera-ready Paper Submitted'};
  return legacy[status] || String(status || '').replace(/ accepted$/, ' Accepted');
}
const types=['Abstract submission','Full paper submission','Extended abstract','Registration','Camera-ready submission','Revised paper submission','Payment deadline','Conference date','Journal submission','Special issue deadline','Proposal submission','Grant application','Funding application','Fellowship application','Scholarship application'];const stages=['Interested','Research in Progress','Abstract Prepared','Paper Drafting','Submitted','Under Review','Revision Required','Accepted','Camera-Ready Submitted','Completed','Rejected','Withdrawn'];
const id=()=>crypto.randomUUID(),dateIso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,days=v=>{let [y,m,d]=String(v||'').split('-').map(Number),now=new Date();return Math.round((Date.UTC(y,m-1,d)-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000)},esc=s=>String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));const dateFormatter = new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'});
const fmt = value => validDate(value) ? dateFormatter.format(new Date(value + 'T00:00:00')) : 'Not set';
function recordedTime(value) {
  if (typeof value === 'string' && value.trim()) value = /^\d+$/.test(value.trim()) ? Number(value) : Date.parse(value);
  const timestamp = value?.toMillis?.() ?? value;
  return Number.isFinite(timestamp) && timestamp > 0 && Number.isFinite(new Date(timestamp).getTime()) ? timestamp : 0;
}

function recordedDate(value) {
  const time = recordedTime(value);
  return time ? dateFormatter.format(time) : 'Date unavailable';
}

function sharedEventDates(event, details = false) {
  const added=event.sourcePersonalId ? event.sourceCreatedAt : event.createdAt;
  return [
    ['Added',recordedTime(added)?recordedDate(added):details?'Original date not recorded':''],
    ['Shared with lab',recordedTime(event.createdAt)?recordedDate(event.createdAt):details?'Sharing date not recorded':''],
  ].filter(([,value])=>value);
}

function webLink(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
function demo(){let plus=n=>{let d=new Date(today);d.setDate(d.getDate()+n);return dateIso(d)};return[{id:id(),demo:true,title:'DEMO: International AI & Society Conference',type:'Conference',priority:'High',organizer:'Example Academic Network',publication:'Demo proceedings',country:'India',city:'New Delhi',mode:'Hybrid',scope:'International',startDate:plus(32),endDate:plus(34),tags:'Artificial Intelligence, Social Sciences',notes:'Demo record. Verify all information before acting.',deadlines:[{id:id(),type:'Abstract submission',date:plus(5),status:'Pending'},{id:id(),type:'Full paper submission',date:plus(15),status:'Pending'}],createdAt:Date.now(),updatedAt:Date.now()},{id:id(),demo:true,title:'DEMO: Inclusive Education Special Issue',type:'Journal Special Issue',priority:'Medium',organizer:'Example Journal',publication:'Journal of Example Studies',country:'Online',mode:'Online',scope:'International',startDate:'',tags:'Education, Accessibility',notes:'Demo record. No indexing claim is verified.',deadlines:[{id:id(),type:'Journal submission',date:plus(10),status:'Pending'}],createdAt:Date.now(),updatedAt:Date.now()},{id:id(),demo:true,title:'DEMO: Regional Research Methods Workshop',type:'Workshop',priority:'Low',organizer:'Example University',country:'India',city:'Varanasi',mode:'Offline',scope:'National',startDate:plus(21),endDate:plus(21),tags:'Research Methods',notes:'Demo record.',deadlines:[{id:id(),type:'Registration',date:plus(8),status:'Pending'}],createdAt:Date.now(),updatedAt:Date.now()}]}
function workspaceRoute() {
  return location.hash.startsWith('#members/') ? 'members' : location.hash.slice(1) || 'lab';
}
async function init() {
  route = workspaceRoute();
  let priorDeletions;
  try { priorDeletions = JSON.parse(localStorage.getItem('academic-desk-deleted-submissions') || '[]'); } catch {}
  if (Array.isArray(priorDeletions) && priorDeletions.length) {
    await applyPersonalBackup({bin:{submissions:priorDeletions.filter(id => typeof id === 'string' && id)
      .map(id => ({id, purged:true, binUpdatedAt:1}))}});
  }
  await reloadPersonalRecords();
  if (!events.length && !personalBin.events.length && !localStorage.getItem('academic-desk-demo-seeded') && !localStorage.getItem('academic-desk-demo-dismissed')) {
    events = demo();
    for (const event of events) await put('events', event);
  }
  localStorage.setItem('academic-desk-demo-seeded', 'true');
  document.title = APP_VERSION;
  renderNav();
  bind();
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js').catch(() => { $('#syncText').textContent = 'Offline launch is unavailable in this browser session.'; });
  updateConnection();
  scheduleCloudSync();
}
function renderNav() {
  const activeRoute = route === 'cfp' ? 'journals' : route;
  const expanded = eventListRoutes.has(activeRoute);
  const link = ([key, label]) => {
    const current = key === activeRoute;
    return `<a href="#${key}" data-route="${key}" class="nav-link${current ? ' active' : ''}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
  };
  $('#nav').innerHTML = NAV.filter(([key]) => (!['backup', 'settings'].includes(key) || labAdmin) &&
    (key !== 'notifications' || events.length > 0))
    .map(entry => entry[0] === 'events'
      ? `<details class="event-nav-group" ${expanded ? 'open' : ''}><summary>${link(entry)}</summary><div class="event-nav-categories" role="group" aria-label="Event categories">${EVENT_CATEGORIES.map(link).join('')}</div></details>`
      : link(entry)).join('');
}
function deadlines(){return events.flatMap(e=>(e.deadlines||[]).map(d=>({...d,event:e}))).sort((a,b)=>a.date.localeCompare(b.date))}function countType(t){return events.filter(e=>e.type===t).length}function urgency(d){let x=days(d);return x<0?'past':x<=3?'red':x<=7?'orange':x<=15?'yellow':''}function active(e){return(e.deadlines||[]).some(d=>d.status!=='Completed')}
function render() {
  renderNav();
  const activeRoute = route === 'cfp' ? 'journals' : route;
  $('#pageTitle').textContent = activeRoute === 'members' ? "Lab Members' Academic Portfolio" : [...NAV, ...EVENT_CATEGORIES].find(([key]) => key === activeRoute)?.[1] || 'TROG Desk';
  const pages = {
    dashboard, members:labMemberDirectory, events: eventList,
    conferences: () => eventList(event => eventCategory(event) === 'conferences'),
    journals: () => eventList(event => eventCategory(event) === 'journals'),
    funding: () => eventList(event => eventCategory(event) === 'funding'),
    others: () => eventList(event => eventCategory(event) === 'others'),
    deadlines: deadlineList, calendar, submissions: submissionList, notifications, reports, bin: renderBin, backup, settings,
    'journal-list': renderJournalDirectory,
  };
  if (activeRoute === 'privacy') { $('#pageTitle').textContent = 'Privacy & data'; privacyPage(); return; }
  if (['backup','settings'].includes(activeRoute) && !labAdmin) {
    view.innerHTML = '<section class="panel"><h2>Administrator access</h2><p>Sign in with the lab administrator account to open this page.</p><a href="#lab">Open Lab Workspace Dashboard</a></section>';
    return;
  }
  if (!Object.hasOwn(pages, activeRoute)) { location.replace('#lab'); return; }
  pages[activeRoute]();
}
function dashboard(){let ds=deadlines(),up=ds.filter(d=>d.status!=='Completed'&&days(d.date)>=0),monthEvents=events.filter(e=>e.startDate&&new Date(e.startDate+'T00:00:00').getMonth()===today.getMonth());let cards=[[events.length,'Total upcoming events','events'],[countType('Conference'),'Conferences','events:Conference'],[up.filter(d=>d.type.includes('paper')||d.type.includes('Journal')).length,'Paper submissions','deadlines:paper'],[up.filter(d=>d.type==='Abstract submission').length,'Abstract deadlines','deadlines:Abstract submission'],[countType('Journal Special Issue'),'Special issues','events:Journal Special Issue'],[up.filter(d=>days(d.date)<=7).length,'Within 7 days','deadlines:week'],[ds.filter(d=>days(d.date)<0&&d.status!=='Completed').length,'Overdue','deadlines:overdue'],[events.filter(e=>!active(e)).length,'Completed events','events:completed']];view.innerHTML=`<div class="toolbar dashboard-tools"><button class="secondary" id="dashboardImportIcs">Import calendar (.ics)</button><button class="secondary" id="dashboardRestore">Restore JSON backup</button><button class="primary" id="dashboardAdd">+ Add event</button></div><div class="cards">${cards.map(([v,l,f])=>`<button class="card stat dashboard-card" data-dashboard-filter="${f}" style="text-align:left"><span>${l}</span><strong>${v}</strong><small>${l==='Conferences'?monthEvents.length+' this month':'Click to view'}</small></button>`).join('')}</div><div class="grid"><section class="panel"><div class="section-head"><div><h2>Upcoming deadline timeline</h2><p class="muted">Click a deadline to open its event details.</p></div><button class="secondary" data-go="deadlines">Open tracker</button></div>${deadlineItems(up.slice(0,7))}</section><section class="panel"><div class="section-head"><h2>Submission progress</h2><button class="secondary" data-go="submissions">My submissions</button></div>${stages.slice(0,6).map(s=>{let v=submissions.filter(x=>x.stage===s).length;return `<div class="bar" title="${s}: ${v}"><i style="width:${Math.min(100,v*25)}%"></i></div>`}).join('')}</section></div>`;$('#dashboardImportIcs').onclick=importIcs;$('#dashboardRestore').onclick=()=>$('#importDialog').showModal();$('#dashboardAdd').onclick=()=>openEvent()}
function memberSharedEvents() {
  const uid = currentMemberId();
  if (!uid) return [];
  return labState.events.filter(event => event.authorId === uid ||
    sharedEventProgress(event).some(progress => progress.authorId === uid));
}
function memberDeadlines() {
  const shared = memberSharedEvents();
  const personal = events.filter(event => !shared.some(record => record.sourcePersonalId === event.id && record.authorId === currentMemberId()));
  return [...personal,...shared].flatMap(event => (event.deadlines?.length ? event.deadlines :
    (validDate(event.startDate || event.date) ? [{type:'Conference date',date:event.startDate || event.date,status:'Pending'}] : [])).map(row =>
    ({...row,event,shared:shared.includes(event)}))).sort((a,b)=>a.date.localeCompare(b.date));
}
function deadlineItems(ds){return ds.length?`<div class="list">${ds.map(d=>{let dt=new Date(d.date+'T00:00:00');return `<button class="item ${d.shared ? 'member-deadline-open' : 'deadline-open'}" data-event-id="${esc(d.event.id)}" style="text-align:left;background:transparent;width:100%"><div class="date-box">${dt.getDate()}<small>${dt.toLocaleString(undefined,{month:'short'}).toUpperCase()}</small></div><div><b>${esc(d.event.title)}</b><div class="muted">${esc(d.type)} · ${esc(d.event.type)}</div></div><span class="deadline ${urgency(d.date)}">${deadlineLabel(d)}</span></button>`}).join('')}</div>`:'<p class="empty">No matching deadlines.</p>'}
const eventCollator = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
let eventListOrder = 'eventDate-asc';

function eventListRows(match) {
  const query = search.trim().toLowerCase();
  const [field, direction] = eventListOrder.split('-');
  const rows = [...events.map(event => ({event, shared:false})), ...labState.events.map(event => ({event, shared:true}))]
    .filter(({event}) => match(event))
    .map(({event, shared}) => {
      const deadline = (event.deadlines || []).filter(row => validDate(row.date) && days(row.date) >= 0 && !['Completed','Archived'].includes(row.status))
        .sort((a,b) => a.date.localeCompare(b.date))[0];
      const eventDate = event.startDate || (shared && !event.sourcePersonalId ? event.date : '');
      const type = event.type || ({journals:'Article',conferences:'Conference',others:'Other'})[eventCategory(event)];
      const location = event.city || event.country || attendanceLabel(event.mode) || '';
      return {event, shared, title:event.title, eventDate, type, location, deadline, deadlineDate:deadline?.date, actions:shared ? '1' : '0'};
    })
    .filter(row => !query || [row.title,row.type,row.location,row.event.country,row.event.publication,row.event.organizer,
      row.event.tags,row.event.authorName,row.eventDate,row.deadlineDate].join(' ').toLowerCase().includes(query));
  return rows.sort((a,b) => {
    const left = a[field], right = b[field];
    if (!left !== !right) return left ? -1 : 1;
    const comparison = eventCollator.compare(left || '', right || '');
    return (direction === 'desc' ? -comparison : comparison) || eventCollator.compare(a.title,b.title);
  });
}
let refreshEventList;
const eventTableMobile = matchMedia('(max-width:1100px)');
eventTableMobile.addEventListener('change',() => { if (eventListRoutes.has(route)) refreshEventList?.(); });
const attendanceLabel = value => value === 'Offline' ? 'In person' : value;
function exportEvents(rows) {
  exportCsv('events',['Event','Type','Location','Start date','End date','Next deadline','Deadline type','Visibility','Organizer','Website'],
    rows.map(({event,type,location,eventDate,deadline,shared})=>[event.title,type,location,eventDate,event.endDate,
      deadline?.date,deadline?.type,shared?'Shared with lab':'Personal',event.organizer,webLink(event.website)]));
}
function exportDeadlines(rows) {
  exportCsv('deadlines',['Event','Deadline type','Date','Status','Visibility'],
    rows.map(row=>[row.event.title,row.type,row.date,row.status,row.shared?'Shared with lab':'Personal']));
}
function eventList(fn=()=>true){view.innerHTML=`<div class="collection-overview"><p id="eventCount" class="workspace-count" role="status" aria-atomic="true"></p><p id="eventOrderContext" class="muted"></p><button type="button" class="secondary" id="exportEvents">Export CSV</button></div><section class="panel table-wrap event-collection"><table class="table event-table" role="table" aria-label="Personal and shared lab events"><thead role="rowgroup"><tr role="row"><th role="columnheader" aria-sort="none"><button type="button" class="event-column-sort" data-sort-column="title">Event <span aria-hidden="true">↕</span></button></th><th role="columnheader" aria-sort="none"><button type="button" class="event-column-sort" data-sort-column="type">Type <span aria-hidden="true">↕</span></button></th><th role="columnheader" aria-sort="none"><button type="button" class="event-column-sort" data-sort-column="location">Location <span aria-hidden="true">↕</span></button></th><th role="columnheader" aria-sort="none"><button type="button" class="event-column-sort" data-sort-column="deadlineDate">Next deadline <span aria-hidden="true">↕</span></button></th><th role="columnheader" aria-sort="none"><button type="button" class="event-column-sort" data-sort-column="actions">Actions <span aria-hidden="true">↕</span></button></th></tr></thead><tbody id="eventRows" role="rowgroup"></tbody></table></section><div class="toolbar" id="eventPages" role="group" aria-label="Event list pages" hidden><button class="secondary" id="previousEvents">Previous page</button><button class="secondary" id="nextEvents">Next page</button></div>`;
  view.querySelectorAll('[data-sort-column]').forEach(button => button.onclick = () => {
    const field = button.dataset.sortColumn;
    eventListOrder = field + (eventListOrder === field + '-asc' ? '-desc' : '-asc');
    page = 0; draw();
  });
  const pageSize = 50;
  let page = 0;
  const draw = () => {
    const [activeField,direction] = eventListOrder.split('-');
    const sortNames={eventDate:'Event date',title:'Event title',type:'Type',location:'Location',deadlineDate:'Next deadline',actions:'Actions'};
    const sortDirection=['eventDate','deadlineDate'].includes(activeField)?(direction==='asc'?'earliest first':'latest first'):activeField==='actions'?(direction==='asc'?'personal first':'shared first'):(direction==='asc'?'A–Z':'Z–A');
    $('#eventOrderContext').textContent='Sorted by '+sortNames[activeField]+' · '+sortDirection+(search?' · Search applied':'');
    view.querySelectorAll('[data-sort-column]').forEach(button => {
      const selected = button.dataset.sortColumn === activeField;
      button.tabIndex = 0;
      button.closest('th').setAttribute('aria-sort',selected ? direction === 'asc' ? 'ascending' : 'descending' : 'none');
      button.querySelector('span').textContent = selected ? direction === 'asc' ? '↑' : '↓' : '↕';
      button.title = button.dataset.sortColumn === 'actions' ? 'Sort personal and shared actions' : 'Sort by ' + button.textContent.replace(/[↕↑↓]/g,'').trim();
    });
    const list = eventListRows(fn);
    const exporter = $('#exportEvents');
    exporter.disabled = !list.length;
    exporter.onclick = () => exportEvents(list);
    const pages = Math.ceil(list.length / pageSize);
    page = Math.min(page, Math.max(0, pages - 1));
    const start = page * pageSize;
    $('#eventPages').hidden = pages <= 1;
    $('#previousEvents').disabled = page === 0;
    $('#nextEvents').disabled = page + 1 >= pages;
    $('#eventCount').textContent = pages > 1
      ? `Showing ${start + 1}–${Math.min(start + pageSize, list.length)} of ${list.length} events`
      : list.length === 1 ? '1 event' : list.length + ' events';
    $('#eventRows').innerHTML = list.slice(start, start + pageSize).map(({event, shared, type, location, deadline, eventDate}) => {
      const key = esc(event.id);
      const eventDateLabel = eventDate && !Number.isNaN(new Date(eventDate + 'T00:00:00').getTime()) ? fmt(eventDate) : esc(eventDate);
      return `<tr role="row"><td role="cell"><button class="text-button ${shared ? 'shared-event-open' : 'event-open'}" data-id="${key}"><b>${esc(event.title)}</b></button>${event.demo ? '<span class="badge">DEMO</span>' : ''}${shared ? '<span class="badge">Shared with lab</span>' : ''}
        <div class="muted">${esc(event.organizer || event.publication || 'No organizer')}</div>${eventDateLabel ? `<div class="muted">Event date · ${eventDateLabel}</div>` : ''}</td>
        <td role="cell" data-label="Type"><span class="event-type-label">${esc(type)}</span></td>
        <td role="cell" data-label="Location">${esc(location || 'Not set')}</td>
        <td role="cell" data-label="Next deadline">${deadline ? `<span class="deadline ${urgency(deadline.date)}">${fmt(deadline.date)}</span><div class="muted">${esc(deadline.type)}</div>` : '<span class="muted">Not set</span>'}</td>
        <td role="cell">${shared ? '<span class="muted">Lab workspace</span>' : `<div class="actions"><button class="small edit record-action-icon" aria-label="Edit" title="Edit" data-id="${key}">${recordActionIcon('edit')}</button><button class="small duplicate" data-id="${key}">Duplicate</button><button class="small danger delete record-action-icon" aria-label="Move to Bin" title="Move to Bin" data-id="${key}">${recordActionIcon('bin')}</button></div>`}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty">No events match this view.</td></tr>';
    $('#eventRows').querySelectorAll('.shared-event-open').forEach(button => button.onclick = () => {
      const record = labState.events.find(event => event.id === button.dataset.id);
      if (record) showSharedDetails(record);
    });
  };
  const query = $('#globalSearch');
  query.value = search;
  $('#previousEvents').onclick = () => { page--; draw(); };
  $('#nextEvents').onclick = () => { page++; draw(); };
  const resetPage = () => { page = 0; draw(); };
  refreshEventList = (reset = false) => preserveUiFocus(view,reset ? resetPage : draw);
  draw();
}
function openPersonalEventMerge() {
  const candidates = new Map(events.map(event => [event.id, event]));
  if (candidates.size < 2) return;
  const options = [...events].sort((a, b) => a.title.localeCompare(b.title)).map(event =>
    '<option value="' + esc(event.id) + '">' + esc(event.title) +
    (event.startDate ? ' · ' + esc(fmt(event.startDate)) : '') + '</option>'
  ).join('');
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'eventMergeTitle');
  dialog.innerHTML = '<form class="modal">' +
    '<div class="modal-head"><div><h2 id="eventMergeTitle">Merge personal events</h2>' +
    '<p class="muted">Choose the event to keep and the duplicate to merge into it. This affects your personal events.</p></div></div>' +
    '<div class="form-grid">' +
    '<label>Keep this event<select name="keep" required><option value="">Select an event</option>' + options + '</select></label>' +
    '<label>Merge this duplicate<select name="duplicate" required><option value="">Select a duplicate</option>' + options + '</select></label>' +
    '</div><p class="muted" role="status"></p>' +
    '<div class="modal-footer"><button type="button" class="secondary">Cancel</button>' +
    '<button type="submit" class="primary" disabled>Merge events</button></div></form>';
  const form = dialog.querySelector('form');
  const keepField = form.elements.namedItem('keep');
  const duplicateField = form.elements.namedItem('duplicate');
  const status = dialog.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  const cancel = form.querySelector('[type="button"]');
  const selected = () => [candidates.get(keepField.value), candidates.get(duplicateField.value)];
  cancel.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  dialog.addEventListener('cancel', event => { if (cancel.disabled) event.preventDefault(); });
  form.onchange = () => {
    const [keep, duplicate] = selected();
    submit.disabled = !keep || !duplicate || keep.id === duplicate.id;
    if (keep && duplicate && keep.id === duplicate.id) status.textContent = 'Choose two different events.';
    else if (!submit.disabled) {
      const result = mergePersonalEvents(keep, duplicate, Date.now());
      const count = result.deadlines.length;
      status.textContent = 'Keep “' + keep.title + '” with ' + count + ' distinct deadline' +
        (count === 1 ? '' : 's') + '. Differing details go in Notes. The duplicate will be removed.';
    } else status.textContent = '';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const [keep, duplicate] = selected();
    submit.disabled = cancel.disabled = keepField.disabled = duplicateField.disabled = true;
    try {
      const result = mergePersonalEvents(keep, duplicate, Date.now());
      for (const row of result.deadlines) row.id ||= id();
      await saveMergedEvent(result, keep, duplicate);
      events = omitMergedCopies(events.filter(entry => entry.id !== duplicate.id)
        .map(entry => entry.id === keep.id ? result : entry));
      dialog.close();
      scheduleCloudSync();
      render();
      detail(result);
    } catch (error) {
      status.textContent = error.message || 'Could not merge the events. Please try again.';
    } finally {
      submit.disabled = cancel.disabled = keepField.disabled = duplicateField.disabled = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}
function deadlineList(){let ds=memberDeadlines(),filter=deadlineQuickFilter;const draw=()=>{let x=ds.filter(d=>{if(deadlineTypeFilter&&deadlineTypeFilter==='paper'&&!(/paper|Journal/i.test(d.type)))return false;if(deadlineTypeFilter&&deadlineTypeFilter!=='paper'&&d.type!==deadlineTypeFilter)return false;if(filter==='all')return d.status!=='Completed';if(filter==='today')return days(d.date)===0;if(filter==='week')return days(d.date)>=0&&days(d.date)<=7;if(filter==='month')return days(d.date)>=0&&new Date(d.date+'T00:00:00').getMonth()===today.getMonth();if(filter==='overdue')return days(d.date)<0&&d.status!=='Completed';return d.status==='Completed'});$('#deadlineResults').innerHTML=deadlineItems(x)};view.innerHTML=`<div class="toolbar">${[['all','All pending deadlines'],['today','Today'],['week','This week'],['month','This month'],['overdue','Deadline passed'],['completed','Marked complete']].map(([v,n])=>`<button class="filter-btn" data-filter="${v}">${n}</button>`).join('')}${deadlineTypeFilter?`<button class="secondary" id="clearDeadlineType">Clear type: ${esc(deadlineTypeFilter)}</button>`:''}</div><section class="panel"><div class="section-head"><div><h2>Personal deadline tracker</h2><p class="muted">Purple for past deadlines, red for today through 3 days ahead, orange ≤7, yellow ≤15, green later.</p></div></div><div id="deadlineResults"></div></section>`;document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;deadlineQuickFilter=filter;draw()});let clear=$('#clearDeadlineType');if(clear)clear.onclick=()=>{deadlineTypeFilter='';draw()};draw()}
function submissionList(){view.innerHTML=`<div class="toolbar"><button class="primary" id="addSubmission">+ Add submission</button></div><section class="panel"><div class="section-head"><div><h2>Manuscript tracker</h2><p class="muted">Track your drafts, submissions, and review stages.</p></div></div><div class="pipeline">${submissions.map(s=>`<div class="pipeline-row"><div><b>${esc(s.title)}</b><div class="muted">${esc(s.eventTitle||'Standalone submission')} · updated ${fmt(s.updated)}</div></div><div class="actions"><select class="stage-select" data-id="${esc(s.id)}" aria-label="Manuscript stage for ${esc(s.title)}">${uniqueStatusOptions([...stages,...submissionStatuses],s.stage).map(option=>option.outerHTML).join('')}</select><button class="small danger submission-delete" data-id="${esc(s.id)}">Delete</button></div></div>`).join('')||'<p class="empty">No submissions tracked yet.</p>'}</div></section>`;$('#addSubmission').onclick=async()=>{let title=prompt('Manuscript title');if(!title?.trim())return;title=title.trim();let eventTitle=prompt('Related conference or journal (optional)')||'';let s={id:id(),title,eventTitle,stage:'Interested',updated:dateIso(new Date()),updatedAt:Date.now()};await put('submissions',s);submissions.push(s);scheduleCloudSync();render()};document.querySelectorAll('.stage-select').forEach(x=>x.onchange=async()=>{let s=submissions.find(q=>q.id===x.dataset.id);s.stage=x.value;s.updated=dateIso(new Date());s.updatedAt=Date.now();await put('submissions',s);scheduleCloudSync();render()});document.querySelectorAll('.submission-delete').forEach(x=>x.onclick=async()=>{if(confirm('Delete this submission?')){await remove('submissions',x.dataset.id);submissions=submissions.filter(q=>q.id!==x.dataset.id);scheduleCloudSync();render()}})}
function notifications(){let ds=deadlines().filter(d=>!['Archived','Completed'].includes(d.status)&&days(d.date)>=0&&days(d.date)<=30);view.innerHTML=`<section class="panel"><div class="section-head"><div><h2>Personal event reminders</h2><p class="muted">Browser notifications use your personal dates and require permission and an open app.</p></div><button class="primary" id="permission">Enable browser notifications</button></div>${deadlineItems(ds)}</section>`;bindReminderPermission()}
function reports(){let ds=memberDeadlines().filter(d=>!['Completed','Archived'].includes(d.status)&&days(d.date)>=0&&days(d.date)<=7);view.innerHTML=`<section class="panel"><div class="section-head"><div><h2>Weekly tracked deadline report</h2></div><button class="primary" id="printReport">Print report</button></div>${deadlineItems(ds)}</section>`;$('#printReport').onclick=()=>window.print()}
function backupOnline(){view.innerHTML=`<div class="grid"><section class="panel"><h2>Personal backups</h2><p class="muted" style="margin:8px 0 16px">Save a copy of your personal events, manuscripts, and Bin. Restore only backups you trust.</p><div class="actions"><button id="exportJson" class="primary">Export JSON backup</button><button id="openImport" class="secondary">Restore JSON backup</button><button id="clearDemo" class="secondary">Remove demo records</button></div></section><section class="panel"><h2>Google Drive sync</h2><p id="syncInfo" class="muted" style="margin:8px 0 16px">${googleClientId?'Configured. Your backup stays in Drive’s private app-data folder.':'Add a Google OAuth client ID in Settings to enable sync.'}</p><div class="actions"><button id="syncNow" class="primary">Sync with Google Drive</button><button id="restoreDrive" class="secondary">Replace from Google Drive</button></div><p class="muted" style="margin-top:12px">Works only while online. Your local database remains usable offline.</p></section></div>`;$('#exportJson').onclick=exportJson;$('#openImport').onclick=()=>$('#importDialog').showModal();$('#clearDemo').onclick=async()=>{if(confirm('Remove only demo records?')){for(const e of events.filter(e=>e.demo)){await remove('events',e.id)}events=events.filter(e=>!e.demo);render()}};$('#syncNow').onclick=()=>googleSync('upload');$('#restoreDrive').onclick=()=>googleSync('restore')}
function settingsOnline(){view.innerHTML=`<section class="panel"><h2>App settings</h2><p class="muted" style="margin:8px 0 16px">This PWA stores data in IndexedDB on this browser. Install it from your browser’s app menu for desktop-style use and offline access after its first load.</p><div class="actions"><button class="secondary" id="dark">Toggle theme</button><button class="secondary" id="resetSearch">Clear search</button></div></section><section class="panel" style="margin-top:18px"><h2>Google Drive connection</h2><p class="muted" style="margin:8px 0 14px">Use the same OAuth client ID and Google account on every device. Automatic sync combines records by their latest update time whenever you save while online. A sign-in may still be required on each device.</p><label>Google OAuth client ID<input id="googleClientId" value="${esc(googleClientId)}" placeholder="1234567890-abc.apps.googleusercontent.com"></label><label style="display:flex;grid-template-columns:auto 1fr;align-items:center;gap:8px;margin-top:14px"><input id="autoDriveSync" type="checkbox" ${autoDriveSync?'checked':''} style="width:auto">Automatically sync changes when online</label><div class="actions" style="margin-top:12px"><button id="saveGoogleClient" class="primary">Save Google configuration</button><button id="connectDrive" class="secondary">Connect and sync now</button><button id="clearGoogleClient" class="secondary">Disconnect</button></div></section>`;$('#dark').onclick=toggleTheme;$('#resetSearch').onclick=()=>{search='';$('#globalSearch').value='';render()};$('#saveGoogleClient').onclick=()=>{let v=$('#googleClientId').value.trim();if(!v.endsWith('.apps.googleusercontent.com'))return alert('Enter a valid Google OAuth web client ID.');googleClientId=v;autoDriveSync=$('#autoDriveSync').checked;localStorage.setItem('academic-desk-google-client-id',v);localStorage.setItem('academic-desk-auto-drive-sync',String(autoDriveSync));alert('Google Drive configuration saved.');render()};$('#connectDrive').onclick=()=>googleSync('sync');$('#clearGoogleClient').onclick=()=>{googleClientId='';driveSession=null;autoDriveSync=false;localStorage.removeItem('academic-desk-google-client-id');localStorage.removeItem('academic-desk-auto-drive-sync');render()}}
function deadlineRow(d={type:'Abstract submission',date:'',status:'Pending'}){return `<div class="deadline-row" data-deadline-id="${esc(d.id||'')}"><select name="deadlineType" aria-label="Deadline type">${types.map(x=>`<option ${x===d.type?'selected':''}>${x}</option>`).join('')}</select><input name="deadlineDate" aria-label="Deadline date" type="date" value="${esc(d.date||'')}"><select name="deadlineStatus" aria-label="Deadline status">${['Pending','Completed','Archived'].map(value=>'<option value="'+value+'"'+(d.status===value?' selected':'')+'>'+deadlineStatusLabel(value)+'</option>').join('')}</select><button type="button" class="small danger remove-deadline">Remove</button></div>`}
const eventDrafts = new Map();
function eventDraftKey(data) { return 'trog-event-draft:' + (data.id || 'new'); }
function rememberEventDraft() {
  const form = $('#eventForm');
  if (!$('#eventDialog').open) return;
  const draft = Object.fromEntries(new FormData(form));
  draft.deadlines = readEventDeadlineRows(form);
  draft.updatedAt = Number(form.dataset.version) || undefined;
  const key = eventDraftKey(draft);
  eventDrafts.set(key,draft);
  try { sessionStorage.setItem(key,JSON.stringify(draft)); } catch {}
}
function forgetEventDraft(data) {
  const key = eventDraftKey(data);
  eventDrafts.delete(key);
  try { sessionStorage.removeItem(key); } catch {}
}
function openEvent(data={}, recover = true) {
  const original = data;
  let draft = eventDrafts.get(eventDraftKey(data));
  try { draft ||= JSON.parse(sessionStorage.getItem(eventDraftKey(data)) || 'null'); } catch {}
  // A changed stored record must win over an older unsaved draft.
  if (recover && draft && (!data.id || draft.updatedAt === data.updatedAt)) data = draft;
  else draft = null;
  const form = $('#eventForm');
  form.reset();
  populateEventTypes(form.elements.type,data.type || 'Conference');
  form.dataset.version = data.id ? String(data.updatedAt || 0) : '';
  $('#eventSaveStatus').textContent = draft ? 'Recovered your unsaved draft. Review it before saving.' : '';
  $('#deadlineFields').innerHTML = (data.deadlines || []).map(deadlineRow).join('');
  for (const [key,value] of Object.entries(data)) {
    const field = form.elements.namedItem(key);
    if (field && key !== 'deadlines') field.value = value || '';
  }
  $('#eventDialogTitle').textContent = data.id ? 'Edit personal event' : 'Add personal event';
  form.querySelector('[data-discard-draft]')?.remove();
  const discard = document.createElement('button');
  discard.type = 'button'; discard.className = 'secondary'; discard.dataset.discardDraft = '';
  discard.textContent = 'Discard draft';
  discard.onclick = () => { forgetEventDraft(original); $('#eventDialog').close(); openEvent(original,false); };
  form.querySelector('.modal-footer').prepend(discard);
  $('#eventDialog').showModal();
  setupEventSourceSupplement();
}
document.addEventListener('input',event => { if (event.target.closest('#eventForm')) rememberEventDraft(); });
document.addEventListener('change',event => { if (event.target.closest('#eventForm')) rememberEventDraft(); });
document.addEventListener('click',event => {
  if (event.target.closest('#addDeadline,.remove-deadline')) queueMicrotask(rememberEventDraft);
});

async function saveEvent() {
  const form = $('#eventForm');
  const button = $('#savePersonalEvent');
  const status = $('#eventSaveStatus');
  if (button.disabled || !form.reportValidity()) return;
  const value = Object.fromEntries(new FormData(form));
  value.title = value.title.trim();
  if (!value.title) {
    status.textContent = 'Enter an event title.';
    form.elements.title.focus();
    return;
  }
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    status.textContent = 'The end date must be on or after the start date.';
    form.elements.endDate.focus();
    return;
  }
  for (const field of ['website','registrationUrl','cfpUrl']) {
    if (value[field] && !webLink(value[field])) {
      status.textContent = 'Use an HTTP or HTTPS link without embedded credentials.';
      form.elements[field].focus();
      return;
    }
  }
  const old = events.find(event => event.id === value.id);
  value.deadlines = readEventDeadlineRows(form).filter(row => row.date)
    .map(row => ({...row, id: row.id || id()}));
  if (new Set(value.deadlines.map(deadlineKey)).size !== value.deadlines.length) {
    status.textContent = 'This deadline type and date appear twice. Remove the repeated date before saving.';
    return;
  }
  delete value.deadlineType;
  delete value.deadlineDate;
  delete value.deadlineStatus;
  value.id ||= id();
  value.demo = false;
  if (!old || old.createdAt) value.createdAt = old ? old.createdAt : Date.now();
  if (old?.binUpdatedAt) value.binUpdatedAt = old.binUpdatedAt;
  if (old?.mergedFrom) value.mergedFrom = old.mergedFrom;
  value.updatedAt = Date.now();
  button.disabled = true;
  status.textContent = 'Saving event…';
  try {
    await put('events', value, form.dataset.version === '' ? undefined : Number(form.dataset.version));
  } catch (error) {
    console.error('Could not save event', error);
    status.textContent = error.message || 'Could not save the event. Your changes are still here.';
    return;
  } finally {
    button.disabled = false;
  }
  forgetEventDraft(old || {});
  events = old ? events.map(event => event.id === value.id ? value : event) : [...events, value];
  scheduleCloudSync();
  $('#eventDialog').close();
  render();
}
function detail(event){let d=(event.deadlines||[]).sort((a,b)=>a.date.localeCompare(b.date));$('#detailContent').innerHTML=`<div class="modal-head"><div><h2>${esc(event.title)}</h2><p class="muted">${esc(event.type)}${event.demo?' · DEMO RECORD':''}</p></div><button type="button" class="icon" aria-label="Close event details" data-close="detailDialog">×</button></div><div class="detail-grid">${[['Added',recordedDate(event.createdAt)],['Organizer',event.organizer],['Journal / conference',event.publication],['Location',[event.city,event.country,attendanceLabel(event.mode)].filter(Boolean).join(', ')],['Scope',event.scope],['Dates',event.startDate?fmt(event.startDate)+(event.endDate?' – '+fmt(event.endDate):''):'Not set'],['Indexing',event.indexing],['Tags',event.tags],['Fee',event.fee]].map(([k,v])=>`<div><b>${k}</b>${esc(v||'Not set')}</div>`).join('')}</div><h3>Important dates</h3>${deadlineItems(d.map(x=>({...x,event})).filter(Boolean))}<p style="margin-top:14px">${esc(event.notes||'No notes')}</p><div class="modal-footer"><button class="secondary detail-edit" data-id="${esc(event.id)}">Edit event</button><button class="secondary mark-complete" data-id="${esc(event.id)}">Mark all deadlines complete</button><button class="secondary danger delete" data-id="${esc(event.id)}">Move to Bin</button>${webLink(event.website)?`<a class="primary" href="${esc(webLink(event.website))}" target="_blank" rel="noopener">Official website</a>`:''}</div>`;$('#detailDialog').showModal()}
const personalBin = {events:[], submissions:[]};
async function snapshot() {
  const [eventRecords, submissionRecords] = await Promise.all([all('events'), all('submissions')]);
  return {
    version:2, exportedAt:new Date().toISOString(),
    events:omitMergedCopies(eventRecords).filter(record => !isBinned(record) &&
      !(record.demo && localStorage.getItem('academic-desk-demo-dismissed'))),
    submissions:submissionRecords.filter(record => !isBinned(record)),
    bin:{events:eventRecords.filter(isBinned), submissions:submissionRecords.filter(isBinned)},
  };
}

async function reloadPersonalRecords() {
  const data = await snapshot();
  events = data.events;
  submissions = data.submissions;
  personalBin.events = data.bin.events;
  personalBin.submissions = data.bin.submissions;
}

async function loadPersonalBackup(data, replace = false) {
  if (!['events', 'submissions'].every(key => Array.isArray(data?.[key]) &&
      (data.bin?.[key] === undefined || Array.isArray(data.bin[key])))) {
    throw Error('The backup is not a valid TROG Desk backup.');
  }
  await applyPersonalBackup(data, {replace, excludeDemo:Boolean(localStorage.getItem('academic-desk-demo-dismissed'))});
  await reloadPersonalRecords();
}

async function updatePersonalBin(name, recordId, action, button, expectedBinUpdate) {
  button.disabled = true;
  try {
    await changePersonalBin(name, recordId, action, expectedBinUpdate);
    await reloadPersonalRecords();
    scheduleCloudSync();
    if (action === 'move') $('#detailDialog').close();
    render();
  } catch (error) {
    alert(error.message || 'Could not update the Bin.');
  } finally {
    button.disabled = false;
  }
}

function loadGoogleScript(){return new Promise((resolve,reject)=>{if(window.google?.accounts?.oauth2)return resolve();let script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=resolve;script.onerror=()=>reject(Error('Could not load Google sign-in. Check your connection.'));document.head.append(script)})}
let driveSession;
async function googleToken(silent = false) {
  if (!googleClientId) throw Error('Add your Google OAuth client ID in Settings first.');
  if (driveSession?.client === googleClientId && driveSession.until > Date.now()) return driveSession.token;
  if (silent) throw Error('Open Data backup & sync and choose Sync with Google Drive to reconnect.');
  await loadGoogleScript();
  return new Promise((resolve,reject) => {
    googleTokenClient = google.accounts.oauth2.initTokenClient({
      client_id:googleClientId, scope:'https://www.googleapis.com/auth/drive.appdata',
      error_callback:() => reject(Error('Google sign-in closed or was blocked. Try sync again.')),
      callback:response => {
        if (response.error || !response.access_token) return reject(Error('Google Drive authorization was declined or expired.'));
        driveSession = {client:googleClientId,token:response.access_token,until:Date.now() + Math.max(0,Number(response.expires_in || 0)-60)*1000};
        resolve(driveSession.token);
      }
    });
    googleTokenClient.requestAccessToken({prompt:''});
  });
}
async function googleFailure(response,action){if(response.status===401)driveSession=null;let detail='';try{let body=await response.json();detail=body?.error?.message||''}catch{}throw Error(`${action} failed (${response.status})${detail?`: ${detail}`:''}`)}
async function driveFile(token){let r=await fetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q='+encodeURIComponent("trashed = false and name='academic-desk-sync.json'")+'&fields=files(id,name,modifiedTime)',{headers:{Authorization:'Bearer '+token}});if(!r.ok)await googleFailure(r,'Google Drive search');return(await r.json()).files?.[0]}
function googleSync(mode) { return mergedGoogleSync(mode); }
async function exportJson() {
  const blob = new Blob([JSON.stringify(await snapshot(), null, 2)], {type:'application/json'});
  download(blob,'academic-desk-backup.json');
}
function icsText(value) {
  return String(value || '').replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&');
}
function exportIcs() {
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//TROG Desk//Calendar//EN'];
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const add = (uid, date, title, details) => {
    lines.push('BEGIN:VEVENT','UID:' + uid,'DTSTAMP:' + stamp,'DTSTART;VALUE=DATE:' + date.replaceAll('-',''),
      'SUMMARY:' + icsText(title), ...details, 'END:VEVENT');
  };
  for (const event of events) {
    const uid = encodeURIComponent(event.id) + '@academic-desk';
    if (validDate(event.startDate)) {
      const end = validDate(event.endDate) ? event.endDate : event.startDate;
      const exclusive = dateIso(calendarDateAt(new Date(end + 'T00:00:00'),1));
      add(uid,event.startDate,event.title,['DTEND;VALUE=DATE:' + exclusive.replaceAll('-',''),'DESCRIPTION:' + icsText(event.notes)]);
    }
    for (const [index, row] of (event.deadlines || []).entries()) {
      if (!validDate(row.date)) continue;
      add(encodeURIComponent(row.id || index) + '.' + uid,row.date,event.title + ' · ' + row.type,[
        'RELATED-TO:' + uid,'X-ACADEMIC-DESK-TITLE:' + icsText(event.title),'X-ACADEMIC-DESK-DEADLINE:' + icsText(row.type),
        'X-ACADEMIC-DESK-STATUS:' + icsText(row.status),
      ]);
    }
  }
  lines.push('END:VCALENDAR');
  const encoder = new TextEncoder();
  const folded = lines.map(line => {
    let size = 0, result = '';
    for (const character of line) {
      const bytes = encoder.encode(character).length;
      if (size + bytes > 75) { result += '\r\n '; size = 1; }
      result += character; size += bytes;
    }
    return result;
  });
  download(new Blob([folded.join('\r\n') + '\r\n'],{type:'text/calendar'}),'academic-events.ics');
}
function zonedCalendarDay(wallTime, zone) {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
      hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'});
  } catch { throw Error('Unsupported calendar time zone: ' + zone + '. Export the event in UTC and try again.'); }
  const offsetAt = instant => {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(p => [p.type,p.value]));
    return Date.parse(parts.year.padStart(4,'0') + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute + ':' + parts.second + 'Z') - instant;
  };
  const margin = 36 * 3600000;
  const before = offsetAt(wallTime - margin), after = offsetAt(wallTime + margin);
  // A repeated hour uses its first occurrence. A skipped hour uses the preceding offset.
  let instant = wallTime - before;
  if (before !== after && offsetAt(instant) !== before) {
    const alternative = wallTime - after;
    if (offsetAt(alternative) === after) instant = alternative;
  }
  return dateIso(new Date(instant));
}
function readIcsDate(value, zone) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value || '');
  if (!match) return '';
  const date = match[1] + '-' + match[2] + '-' + match[3];
  if (!validDate(date)) return '';
  if (!match[4]) return date;
  if (+match[4] > 23 || +match[5] > 59 || +match[6] > 59) return '';
  if (zone && !match[7]) return zonedCalendarDay(Date.parse(date + 'T' + match[4] + ':' + match[5] + ':' + match[6] + 'Z'),zone);
  const time = new Date(date + 'T' + match[4] + ':' + match[5] + ':' + match[6] + (match[7] || ''));
  return Number.isFinite(time.getTime()) ? (match[7] ? dateIso(time) : date) : '';
}
function parseCalendar(text) {
  const rows = [];
  let record, depth = 0;
  const unescape = value => value.replace(/\\([nN,;\\])/g,(_,c) => c.toLowerCase() === 'n' ? '\n' : c);
  for (const line of text.replace(/^\uFEFF/,'').replace(/\r?\n[ \t]/g,'').split(/\r?\n/)) {
    if (line.toUpperCase() === 'BEGIN:VEVENT') { record = Object.create(null); depth = 0; continue; }
    if (!record) continue;
    if (line.toUpperCase() === 'END:VEVENT') { rows.push(record); record = null; continue; }
    if (/^BEGIN:/i.test(line)) { depth++; continue; }
    if (/^END:/i.test(line)) { depth--; continue; }
    const colon = line.indexOf(':');
    if (!depth && colon > 0) {
      const header = line.slice(0,colon);
      const field = header.split(';')[0].toUpperCase();
      record[field] = unescape(line.slice(colon+1));
      if (field === 'DTSTART' || field === 'DTEND') record[field + 'Zone'] = header.match(/;TZID=(?:"([^"]+)"|([^;]+))/i)?.slice(1).find(Boolean);
    }
  }
  if (!rows.length || record) throw Error('No complete calendar events were found.');
  const groups = new Map();
  let recurring = 0;
  for (const [index,row] of rows.entries()) {
    const start = readIcsDate(row.DTSTART,row.DTSTARTZone);
    const end = row.DTEND ? readIcsDate(row.DTEND,row.DTENDZone) : start;
    if (!row.SUMMARY?.trim() || !start || !end || end < start) throw Error('Calendar entry ' + (index + 1) + ' has a missing title or invalid date.');
    const kind = row['X-ACADEMIC-DESK-DEADLINE'];
    const parent = kind && row['RELATED-TO'];
    const key = parent || (row.UID && row['RECURRENCE-ID'] ? row.UID + ':' + row['RECURRENCE-ID'] : row.UID) || String(index);
    const event = groups.get(key) || {id:id(),title:'',type:'Other',priority:'Medium',startDate:'',endDate:'',deadlines:[],createdAt:Date.now(),updatedAt:Date.now()};
    if (parent) {
      event.title ||= row['X-ACADEMIC-DESK-TITLE'] || row.SUMMARY;
      event.deadlines.push({id:id(),type:kind,date:start,status:['Completed','Archived'].includes(row['X-ACADEMIC-DESK-STATUS']) ? row['X-ACADEMIC-DESK-STATUS'] : 'Pending'});
    } else {
      event.title = row.SUMMARY;
      event.startDate = start;
      event.endDate = /^\d{8}$/.test(row.DTEND || '') && end > start ? dateIso(calendarDateAt(new Date(end + 'T00:00:00'),-1)) : end;
      event.notes = row.DESCRIPTION || '';
    }
    groups.set(key,event);
    if (row.RRULE) recurring++;
  }
  return {records:[...groups.values()],recurring};
}
function importIcs() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.ics,text/calendar';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw Error('This calendar exceeds 10 MiB. Export a shorter date range and import each file separately.');
      const {records,recurring} = parseCalendar(await file.text());
      if (recurring && !confirm('This file contains recurring events. Import only their listed dates?')) return;
      const signature = event => JSON.stringify([event.title,event.startDate || '',...(event.startDate ? [] : (event.deadlines || []).map(d => [d.type,d.date]))]);
      const known = new Set(events.map(signature));
      const incoming = records.filter(event => {
        const key = signature(event);
        if (known.has(key)) return false;
        known.add(key); return true;
      });
      await loadPersonalBackup({events:incoming,submissions:[]});
      if (incoming.length) scheduleCloudSync();
      render();
      alert('Imported ' + incoming.length + ' events. Skipped ' + (records.length-incoming.length) + ' duplicates.');
    } catch (error) { alert(error.message || 'Could not import this calendar.'); }
  };
  input.click();
}
function download(blob,name){let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),200)}
async function restore() {
  const file = $('#backupFile').files[0];
  if (!file) return $('#importMessage').textContent = 'Select a backup file first.';
  try {
    await loadPersonalBackup(JSON.parse(await file.text()));
    $('#importDialog').close();
    scheduleCloudSync();
    render();
  } catch (error) {
    $('#importMessage').textContent = error.message || 'Could not restore this backup.';
  }
}
function toggleTheme() {
  const theme = document.body.classList.toggle('dark') ? 'dark' : 'light';
  document.documentElement.style.colorScheme = theme;
  localStorage.setItem('academic-desk-theme', theme);
}
function updateConnectionOnline(){let on=navigator.onLine;$('#connection').textContent=on?'Online · local data saved':'Offline · local data saved';$('#connection').className='connection '+(on?'online':'offline');$('#syncText').textContent=on?'Online. Cloud sync needs a configured server.':'Offline mode. All core tools stay available.'}
// Require both ends of a pointer gesture to be on the backdrop.
let backdropDialog;
function outsideDialog(event, dialog) {
  const box = dialog.getBoundingClientRect();
  return event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
    event.clientY < box.top || event.clientY > box.bottom);
}
document.addEventListener('pointerdown', event => {
  backdropDialog = event.target instanceof HTMLDialogElement && outsideDialog(event,event.target) ? event.target : null;
}, true);
document.addEventListener('click', event => {
  const dialog = backdropDialog;
  backdropDialog = null;
  if (!dialog?.open || !outsideDialog(event,dialog)) return;
  // Respect the same cancellation guards used during saving and scanning.
  if (dialog.dispatchEvent(new Event('cancel',{cancelable:true}))) dialog.close();
}, true);

function bind(){
  $('#skipContent').onclick = () => $('#pageTitle').focus();
  window.addEventListener('hashchange',()=>{route=workspaceRoute();render()});window.addEventListener('online',()=>{updateConnection();scheduleCloudSync()});window.addEventListener('offline',updateConnection);$('#quickAdd').onclick=()=>openEvent();$('#themeToggle').onclick=toggleTheme;$('#menuButton').onclick=()=>$('.sidebar').classList.toggle('open');$('#globalSearch').oninput = event => {
    search = event.target.value;
    if (eventListRoutes.has(route)) {
      refreshEventList?.(true);
    }
  };
  $('#globalSearch').title = 'Search events. Press Enter to open results.';
  $('#globalSearch').onkeydown = event => { if (event.key === 'Enter' && !eventListRoutes.has(route)) location.hash = 'events'; };
  document.addEventListener('click',async e=>{if(route==='calendar'&&!e.target.closest('.calendar-tools'))view.querySelectorAll('.calendar-tools[open]').forEach(menu=>menu.open=false);let c=e.target.closest('[data-close]');if(c)$('#'+c.dataset.close).close();let go=e.target.closest('[data-go]');if(go){route=go.dataset.go;location.hash=route}let dash=e.target.closest('[data-dashboard-filter]');if(dash){let [target,value]=dash.dataset.dashboardFilter.split(':');route=target;if(target==='deadlines'){deadlineTypeFilter=value==='week'||value==='overdue'?'':value;deadlineQuickFilter=value==='week'?'week':value==='overdue'?'overdue':'all'}else{search=value==='completed'?'':value||''}location.hash=route;render()}let edit=e.target.closest('.edit,.detail-edit');if(edit){let x=events.find(q=>q.id===edit.dataset.id);if(x){$('#detailDialog').close();openEvent(x)}}let dup=e.target.closest('.duplicate');if(dup){let x=events.find(q=>q.id===dup.dataset.id);if(x){let copy=structuredClone(x);copy.id='';copy.title+=' (copy)';openEvent(copy)}}let del=e.target.closest('.delete');if(del)await updatePersonalBin('events',del.dataset.id,'move',del);let op=e.target.closest('.event-open,.deadline-open,.calendar-open');if(op){let eventId=op.dataset.id||op.dataset.eventId;let x=events.find(q=>q.id===eventId);if(x)detail(x)}let complete=e.target.closest('.mark-complete');if(complete){let x=events.find(q=>q.id===complete.dataset.id);x.deadlines.forEach(d=>d.status='Completed');x.updatedAt=Date.now();await put('events',x);scheduleCloudSync();$('#detailDialog').close();render()}let rm=e.target.closest('.remove-deadline');if(rm)rm.parentElement.remove()});$('#addDeadline').onclick=()=>$('#deadlineFields').insertAdjacentHTML('beforeend',deadlineRow());$('#eventForm').addEventListener('submit',e=>{e.preventDefault();saveEvent()});$('#restoreBackup').onclick=restore;const system=matchMedia('(prefers-color-scheme: dark)');const applyTheme=()=>{const dark=localStorage.getItem('academic-desk-theme')==='dark'||(!localStorage.getItem('academic-desk-theme')&&system.matches);document.body.classList.toggle('dark',dark);document.documentElement.style.colorScheme=dark?'dark':'light'};applyTheme();system.addEventListener('change',applyTheme)}
// Hybrid operation: IndexedDB handles offline use; Drive sync is optional when online.
let driveSyncQueue = Promise.resolve();
function scheduleCloudSync() {
  publishLocalManuscripts();
  if (!labAdmin || !autoDriveSync || !googleClientId || !navigator.onLine) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => mergedGoogleSync('sync', true), 1200);
}
function mergedGoogleSync(mode = 'sync', silent = false) {
  driveSyncQueue = driveSyncQueue.then(() => syncPersonalBackup(mode, silent));
  return driveSyncQueue;
}
async function syncPersonalBackup(mode, silent) {
  if (!labAdmin || (silent && !autoDriveSync)) return;
  if (!navigator.onLine) {
    personalBackupState='Offline';refreshSyncIndicators();
    if (!silent) alert('Google Drive sync needs an internet connection.');
    return;
  }
  try {
    personalBackupState='Syncing';refreshSyncIndicators();
    const token = await googleToken(silent);
    const file = await driveFile(token);
    const headers = {Authorization:'Bearer ' + token};
    let remoteVersion;
    if (mode === 'restore' && !file) {
      personalBackupState='No backup found';
      if (!silent) alert('No TROG Desk backup was found in this Google account.');
      return;
    }
    if (file) {
      const response = await fetch('https://www.googleapis.com/drive/v3/files/' + file.id + '?alt=media', {headers});
      if (!response.ok) await googleFailure(response, 'Google Drive download');
      remoteVersion = response.headers.get('ETag');
      const remote = await response.json();
      if (mode === 'restore' && !confirm('Replace local events and submissions with the Drive backup? Items in the Bin are kept.')) {personalBackupState='Restore cancelled';return;}
      await loadPersonalBackup(remote, mode === 'restore');
    }
    if (mode !== 'restore') {
      const metadata = {name:'academic-desk-sync.json', mimeType:'application/json'};
      if (!file) metadata.parents = ['appDataFolder'];
      const boundary = 'academic-desk-' + id();
      const body = ['--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata),
        '--' + boundary, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(await snapshot()),
        '--' + boundary + '--'].join('\r\n');
      const url = 'https://www.googleapis.com/upload/drive/v3/files' + (file ? '/' + file.id : '') + '?uploadType=multipart';
      const response = await fetch(url,{method:file ? 'PATCH' : 'POST',headers:{...headers,...(remoteVersion ? {'If-Match':remoteVersion} : {}),'Content-Type':'multipart/related; boundary=' + boundary},body});
      if (response.status === 412) throw Error('Another device updated the Drive backup. Sync again to merge its changes.');
      if (!response.ok) await googleFailure(response,'Google Drive upload');
      localStorage.setItem('academic-desk-last-google-sync',new Date().toISOString());
    }
    personalBackupState='Synced';
    if (!silent) alert(mode === 'restore' ? 'Restored from Google Drive.' : 'Devices synchronized with Google Drive.');
    render();
  } catch (error) {
    personalBackupState='Reconnect Drive';
    if (!silent) alert(error.message || 'Google Drive sync did not finish.');
  } finally {
    refreshSyncIndicators();
  }
}
function backup(){return backupOnline()}
function settings(){settingsOnline();let connect=$('#connectDrive');if(connect)connect.onclick=()=>mergedGoogleSync('sync')}
function updateConnection(){let online=navigator.onLine;$('#connection').innerHTML='<span class="trog-connection-mark">'+trogMarkup(online?'ready':'offline')+'</span><span>'+(online?'Online':'Offline · local workspace')+'</span>';$('#connection').className='connection '+(online?'online':'offline');refreshSyncIndicators();}
let baseSubmissionList = submissionList;
submissionList = () => {
  baseSubmissionList();
  document.querySelectorAll('.submission-delete').forEach(button => {
    button.classList.add('record-action-icon');button.setAttribute('aria-label','Move to Bin');button.title='Move to Bin';button.innerHTML=recordActionIcon('bin');
    button.onclick = () => updatePersonalBin('submissions', button.dataset.id, 'move', button);
  });
  document.querySelectorAll('.stage-select').forEach(select=>{let edit=document.createElement('button');edit.className='small submission-edit record-action-icon';edit.setAttribute('aria-label','Edit');edit.title='Edit';edit.innerHTML=recordActionIcon('edit');edit.onclick=async()=>{let submission=submissions.find(x=>x.id===select.dataset.id),title=prompt('Manuscript title',submission.title);if(title===null||!title.trim())return;let eventTitle=prompt('Related conference or journal (optional)',submission.eventTitle||'');if(eventTitle===null)return;submission.title=title.trim();submission.eventTitle=eventTitle.trim();submission.updated=dateIso(new Date());submission.updatedAt=Date.now();await put('submissions',submission);scheduleCloudSync();render()};select.parentElement.append(edit)})}
function loadOcr(){return new Promise((resolve,reject)=>{if(window.Tesseract)return resolve(window.Tesseract);let script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';script.onload=()=>resolve(window.Tesseract);script.onerror=()=>reject(Error('OCR could not load. Connect once to the internet, then try again.'));document.head.append(script)})}let baseDashboard=dashboard;dashboard=()=>{baseDashboard();let tools=$('.dashboard-tools');if(tools){let button=document.createElement('button');button.className='secondary';button.textContent='Scan image';button.onclick=scanImage;tools.prepend(button)}};let visualPolish=document.createElement('style');visualPolish.textContent='.dashboard-tools{justify-content:flex-end}.panel,.card{transition:transform .18s ease,box-shadow .18s ease}.card:hover,.panel:hover{box-shadow:0 12px 30px #173ea51c}.dashboard-tools button{white-space:nowrap}@media(max-width:560px){.dashboard-tools{justify-content:stretch}.dashboard-tools button{flex:1}}';document.head.append(visualPolish)

// Shared Lab Workspace. Personal events remain only in IndexedDB; these records
// live in Firestore and are available to every invited browser session.
let baseRender=render,labSdk,labUser,labAdmin=false,labState={members:[],events:[],updates:[],announcements:[],reminders:[],eventProgress:[],manuscripts:[]},labUnsubscribers=[];
let labSyncChannels={},lastLabAck=0,personalBackupState='';
function refreshSyncIndicators() {
  const state=syncSummary(labSyncChannels,navigator.onLine);
  const time=value=>new Date(value).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  const label=$('#syncText');
  label.textContent=labUser ? 'Lab · '+state.state+(state.pending?' · '+state.pending+' pending change'+(state.pending===1?'':'s'):'')+
    (lastLabAck?' · Last server confirmation '+time(lastLabAck):'')
    : navigator.onLine?'Personal events stay on this device unless shared or synced.':'Offline · personal data stays on this device.';
  label.dataset.syncState=state.state;label.setAttribute('role','status');
  if(typeof hasAppAccess==='function'&&!hasAppAccess())label.textContent='Verified Google sign-in required.';
  let backup=$('#personalBackupIndicator');
  if(!backup){backup=document.createElement('a');backup.id='personalBackupIndicator';backup.className='backup-status';backup.href='#backup';label.after(backup);}
  backup.hidden=!labAdmin||!googleClientId;
  const last=localStorage.getItem('academic-desk-last-google-sync');
  backup.textContent='Personal backup · '+(personalBackupState || (last?'Synced '+time(last):'Not synced'));
  backup.title='Google Drive backs up personal records. Shared lab data syncs separately through Firebase.';
  const info=$('#syncInfo');if(info&&googleClientId)info.textContent=backup.textContent+'. '+backup.title;
}
render=()=>{if(route==='reports'){location.replace('#members');return}if(route==='dashboard'){location.replace('#lab');return}if(route==='lab'){renderNav();$('#pageTitle').textContent='Lab Workspace Dashboard';labWorkspace();return}baseRender()};
const labEsc = esc;
const labMemberPalette = ['#1E40AF', '#9A3412', '#6B21A8', '#115E59', '#9D174D', '#374151', '#854D0E', '#3730A3'];

function labAuthorBadge(uid, savedName) {
  const roster = [...labState.members].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));
  const memberIds = new Set(roster.map(member => member.id));
  const otherIds = [...new Set(labState.events.map(event => event.authorId).filter(Boolean))].sort();
  otherIds.forEach(id => memberIds.add(id));
  const slot = [...memberIds].indexOf(uid);
  const name = roster.find(member => member.id === uid)?.displayName || savedName || 'Lab member';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] || '').join('').toUpperCase() || '?';
  const color = slot < 0 ? '#374151' : labMemberPalette[slot % labMemberPalette.length];
  return '<span class="lab-author"><span class="lab-author-mark" style="--member-color:' + color +
    '" aria-hidden="true">' + esc(initials) + '</span><span class="author-name">' + esc(name) + '</span></span>';
}
let labSdkLoading;
function loadLabSdk() {
  if (labSdk) return Promise.resolve(labSdk);
  labSdkLoading ||= initializeLabSdk().finally(() => { labSdkLoading = null; });
  return labSdkLoading;
}
async function initializeLabSdk(){let config=await import('./lab-config.js');if(!config.labFirebaseConfig.apiKey||!config.labFirebaseConfig.appId)throw Error('The shared workspace is being configured. Please refresh in a minute.');let [app,auth,store]=await Promise.all([import('https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js'),import('https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js'),import('https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js')]);if(navigator.serviceWorker&&!navigator.serviceWorker.controller)navigator.serviceWorker.ready.then(reg=>reg.active?.postMessage('cache-lab-sdk'));let firebase=app.initializeApp(config.labFirebaseConfig),database=store.initializeFirestore(firebase,{localCache:store.persistentLocalCache({tabManager:store.persistentMultipleTabManager()})});let identity=auth.getAuth(firebase);await identity.authStateReady();labUser=identity.currentUser;auth.onAuthStateChanged(identity,user=>{if(labUser && user?.uid!==labUser.uid){clearLabSession();render()}});labSdk={...store,db:database,auth:identity,authApi:auth};return labSdk}
function labWorkspace(){if(labUnsubscribers.length&&!labState.syncError){paintLab();return}view.innerHTML='<section class="panel"><h2>Shared Lab Workspace</h2><p class="muted">Connecting your guest workspace…</p></section>';startLab().catch(error=>{if(route!=='lab')return;view.innerHTML=`<section class="panel"><h2>Shared Lab Workspace</h2><p class="muted">${labEsc(error.message||'The workspace is unavailable while offline.')}</p><button class="secondary" id="retryLab">Retry</button></section>`;$('#retryLab').onclick=()=>labWorkspace();if(labSdk?.auth.currentUser&&(!labSdk.auth.currentUser.isAnonymous||error.code==='lab/not-rostered')){const other=document.createElement('button');other.className='secondary';other.textContent='Use another account';other.onclick=signOutLab;view.querySelector('.panel').append(other)}const personal=document.createElement('a');personal.href='#events';personal.textContent='Open personal events';view.querySelector('.panel').append(personal)})}
let connectingLab;
let labPaintFrame;
function scheduleLabPaint() {
  if (route !== 'lab' || labPaintFrame) return;
  labPaintFrame = requestAnimationFrame(() => {
    labPaintFrame = 0;
    const field = document.activeElement;
    if (field?.matches('#labName,[data-member-name]')) {
      field.addEventListener('focusout', () => setTimeout(scheduleLabPaint, 100), {once:true});
      return;
    }
    preserveUiFocus(view,paintLab);
  });
}
function startLab() {
  if (labUnsubscribers.length && !labState.syncError) { paintLab(); return Promise.resolve(); }
  connectingLab ||= connectLab().finally(() => { connectingLab = null; });
  return connectingLab;
}
let labProfileId;
function currentMemberId() { return labProfileId || labUser?.uid; }
async function resolveRosterProfile(sdk, user, serverOnly = false) {
  if(!user?.emailVerified || user.isAnonymous || !user.email || !user.providerData?.some(provider=>provider.providerId==='google.com'))
    throw Object.assign(Error('Sign in with a verified Google account on the lab roster.'),{code:'lab/not-rostered'});
  async function read(collection, id) {
    const ref = sdk.doc(sdk.db, collection, id);
    if (serverOnly) return sdk.getDocFromServer(ref);
    const snapshot = await sdk.getDoc(ref);
    if (!snapshot.exists() && snapshot.metadata?.fromCache) return sdk.getDocFromServer(ref);
    return snapshot;
  }
  const access = await read('labGoogleAccess', user.email.trim().toLowerCase());
  const memberId = access.exists() && access.data().memberId;
  if(!memberId)return access;
  try{return await read('labMembers',memberId);}
  catch(error){if(error.code==='permission-denied')throw Object.assign(Error(rosterMessage(user)),{code:'lab/not-rostered'});throw error;}
}
async function connectLab() {
  const sdk = await loadLabSdk();
  if (!labUser) return;
  const {db, doc, getDoc, onSnapshot, collection} = sdk;
  const member = await resolveRosterProfile(sdk, labUser);
  if (!member.exists()) throw Object.assign(Error(rosterMessage(labUser)), {code:'lab/not-rostered'});
  labProfileId = member.id || labUser.uid;
  localStorage.setItem('academic-desk-demo-dismissed','true');
  const hadDemoEvents = events.some(event => event.demo);
  events = events.filter(event => !event.demo);
  if (hadDemoEvents && route !== 'lab') render();
  const admin = await getDoc(doc(db,'labSettings','admin'));
  labState.adminId = admin.exists() ? admin.data().uid : '';
  labAdmin = Boolean(labUser.uid === labState.adminId);

  delete labState.syncError;
  renderNav();
  if (route === 'settings' || route === 'backup' || route === 'privacy') render();
  labUnsubscribers.forEach(stop => stop());
  labUnsubscribers = [];
  labSyncChannels={};lastLabAck=Number(localStorage.getItem('trog-lab-last-ack:'+currentMemberId())||0);
  const watch = (name, path) => labUnsubscribers.push(onSnapshot(collection(db,path), {includeMetadataChanges:true}, snapshot => {
    labSyncChannels[name]={cached:snapshot.metadata.fromCache,pending:Math.max(snapshot.docs.filter(item=>item.metadata?.hasPendingWrites).length,snapshot.metadata.hasPendingWrites?1:0)};
    const sync=syncSummary(labSyncChannels,navigator.onLine);
    if(sync.confirmed){lastLabAck=Date.now();localStorage.setItem('trog-lab-last-ack:'+currentMemberId(),String(lastLabAck));}
    if(!sync.error)delete labState.syncError;
    refreshSyncIndicators();
    const records = snapshot.docs.map(item => {
      const data = item.data();
      if (name === 'members') return {...data, id:item.id, displayName: typeof data.displayName === 'string' ? data.displayName : 'Lab member'};
      if (name !== 'events') return {...data, id:item.id};
      return {...data, id:item.id, deadlines:mergeDeadlineRows(Array.isArray(data.deadlines) ? data.deadlines.filter(d => validDate(d?.date) && typeof d.type === 'string') : [])};
    });
    if (name === 'members' && !snapshot.metadata.fromCache && !records.some(record => record.id === currentMemberId())) {
      clearLabSession();
      render();
      return;
    }
    const activity = name === 'updates' ? records.filter(record => !['event-progress','manuscript'].includes(record.kind)) : records;
    if (name === 'updates') {
      labState.manuscripts = records.filter(record => record.kind === 'manuscript' && !record.bin);
      updateLabNotices();
    }
    if (name === 'updates') labState.eventProgress = records.filter(record => record.kind === 'event-progress' && !record.bin);
    labState[name] = activity.filter(record => !record.bin);
    if (name === 'members') publishLocalManuscripts();
    if (name !== 'members') labBin[name] = (name === 'updates' ? records.filter(record => record.kind !== 'event-progress') : activity).filter(record => record.bin);
    if (name === 'members' && route === 'members') preserveUiFocus(view,labMemberDirectory);
    if (name === 'events' && eventListRoutes.has(route)) refreshEventList?.();
    if (route === 'calendar' && ['members', 'events'].includes(name)) refreshCalendarEntries?.();
    if (route === 'bin') preserveUiFocus(view,renderBin);
    if (['events', 'updates', 'members'].includes(name)) {
      refreshArchive();
      refreshSharedProgress();
      refreshMemberProfile();
    }
    if(name==='events')refreshPersonalSharing();
    if (['events','updates','members'].includes(name) && ['deadlines','submissions','reports'].includes(route)) preserveUiFocus(view,render);
    if (name === 'announcements') refreshAnnouncements?.();
    renderNav();
    scheduleLabPaint();
  }, error => {
    if (error.code === 'permission-denied') {
      clearLabSession();
      render();
      return;
    }
    console.warn('Shared workspace sync:', error.code);
    labSyncChannels[name]={...labSyncChannels[name],error:'Shared data could not be loaded.'};refreshSyncIndicators();
    labState.syncError = 'Shared data could not be loaded: ' + error.message;
    if (route === 'bin') renderBin();
    paintLab();
  }));
  labUnsubscribers.push(onSnapshot(doc(db,'labSettings','admin'), snapshot => {
    labState.adminId = snapshot.data()?.uid || '';
    const changed = labAdmin !== (labState.adminId === labUser?.uid);
    labAdmin = Boolean(labUser && labState.adminId === labUser?.uid);
    if (changed) { renderNav(); if (['backup','settings'].includes(route)) render(); paintLab(); }
  }));
  scheduleCloudSync();
  watch('members','labMembers');
  labSections.forEach(section => watch(section.records, section.collection));
  publishLocalManuscripts();
  if (route === 'bin') renderBin();
  paintLab();
}
function labCard(title, body, action = '', id = '') {
  return '<section class="panel lab-panel"' + (id ? ' id="' + id + '"' : '') +
    '><div class="section-head"><h2 tabindex="-1">' + title + '</h2>' + action + '</div>' + body + '</section>';
}

const labSections = [
  {id:'lab-common-calendar', title:'Common calendar', records:'events', collection:'labEvents', type:'event', itemLabel:'Event', actionId:'addLabEvent', action:'+ Add event', empty:'No shared events yet.'},
  {id:'lab-upcoming-reminders', title:'Upcoming reminders', records:'reminders', collection:'labReminders', type:'reminder', itemLabel:'Reminder', actionId:'addLabReminder', action:'+ Add reminder', empty:'No shared reminders yet.'},
  {id:'lab-announcements', title:'Lab announcements', records:'announcements', collection:'labAnnouncements', type:'announcement', itemLabel:'Announcement', actionId:'addLabAnnouncement', action:'+ Announce', empty:'No announcements yet.'},
  {id:'lab-research-activity', title:'Achievements & academic activity', records:'updates', collection:'labUpdates', type:'update', itemLabel:'Research update', actionId:'addLabUpdate', action:'+ Add entry', empty:'No achievements or academic activity shared yet.'},
];
const labBin = {events:[], reminders:[], announcements:[], updates:[]};

function canManageLabRecord(record) {
  return Boolean(labUser && (labAdmin || record.authorId === currentMemberId()));
}

async function moveSharedToBin(kind, recordId, button) {
  const section = labSections.find(section => section.type === kind);
  const record = labState[section.records].find(item => item.id === recordId);
  if (!record || !canManageLabRecord(record)) return;
  button.disabled = true;
  try {
    await labSdk.updateDoc(labSdk.doc(labSdk.db, section.collection, recordId), {
      bin:{id:id(), deletedAt:Date.now(), deletedBy:currentMemberId()},
    });
  } catch (error) {
    alert(error.message || 'Could not move the shared item to the Bin.');
  } finally {
    button.disabled = false;
  }
}

async function resolveSharedBin(entry, action, button) {
  if (!navigator.onLine) return alert('Connect to the internet to update a shared item in the Bin.');
  button.disabled = true;
  try {
    const {db, doc, runTransaction, deleteField} = labSdk;
    const ref = doc(db, entry.collection, entry.record.id);
    await runTransaction(db, async transaction => {
      const current = await transaction.get(ref);
      const item = current.data();
      if (!item || item.bin?.id !== entry.record.bin.id || !canManageLabRecord(item)) {
        throw Error('This item has changed. Refresh the Bin and try again.');
      }
      if (action === 'purge') transaction.delete(ref);
      else transaction.update(ref, {bin:deleteField(), updatedAt:Date.now()});
    });
  } catch (error) {
    alert(error.message || 'Could not update the shared Bin.');
  } finally {
    button.disabled = false;
  }
}

let emptyBinRunning = false;
async function emptyBin(entries, shared) {
  if (emptyBinRunning || !entries.length) return;
  if (shared && !navigator.onLine) return alert('Connect to the internet to empty the shared lab Bin.');
  const label = shared ? 'Shared lab Bin' : 'Personal Bin';
  if (!confirm('Permanently delete all ' + entries.length + ' items in ' + label + '? This cannot be undone.')) return;
  emptyBinRunning = true;
  renderBin();
  try {
    if (shared) {
      const {db, doc, runTransaction} = labSdk;
      // Keep transactions small and check the Bin revision before deletion.
      for (let offset = 0; offset < entries.length; offset += 50) {
        const batch = entries.slice(offset, offset + 50);
        await runTransaction(db, async transaction => {
          const current = await Promise.all(batch.map(entry =>
            transaction.get(doc(db,entry.collection,entry.record.id))));
          current.forEach((snapshot,index) => {
            const item = snapshot.data(), entry = batch[index];
            if (item?.bin?.id === entry.record.bin.id && canManageLabRecord(item)) {
              transaction.delete(doc(db,entry.collection,entry.record.id));
            }
          });
        });
      }
    } else {
      for (const entry of entries) {
        await changePersonalBin(entry.name, entry.record.id, 'purge', entry.record.binUpdatedAt);
      }
    }
  } catch (error) {
    alert((error.message || 'Could not finish emptying the Bin.') + ' Refresh and retry for remaining items.');
  } finally {
    if (!shared) { await reloadPersonalRecords(); scheduleCloudSync(); }
    emptyBinRunning = false;
    if (route === 'bin') renderBin();
  }
}

function renderBin() {
  const personal = [
    ...personalBin.events.filter(record => !record.purged).map(record => ({record, name:'events', label:'Event'})),
    ...personalBin.submissions.filter(record => !record.purged).map(record => ({record, name:'submissions', label:'Submission'})),
  ];
  const shared = labSections.flatMap(section => labBin[section.records].filter(canManageLabRecord)
    .map(record => ({record, collection:section.collection, label:record.kind === 'manuscript' ? 'Manuscript' : section.itemLabel})));
  const deletedAt = entry => recordedTime(entry.record.deletedAt || entry.record.bin?.deletedAt);
  const list = (entries, empty) => entries.sort((a, b) => (deletedAt(b)||0) - (deletedAt(a)||0))
    .map(entry => `<div class="lab-item"><div class="lab-item-content"><b>${esc(entry.record.title || entry.record.text || 'Untitled')}</b>
      <p class="muted">${entry.label}${deletedAt(entry)?' · Removed '+esc(recordedDate(deletedAt(entry))):''}</p></div>
      <div class="actions"><button type="button" class="secondary bin-restore" data-bin-action="restore">Restore</button>
      <button type="button" class="secondary danger" data-bin-action="purge">Permanently delete</button></div></div>`).join('') || `<p class="empty">${empty}</p>`;
  const personalEmpty = 'No personal items in the Bin.';
  const sharedEmpty = labUnsubscribers.length ? 'No shared items you can manage are in the Bin.' : 'Open the <a href="#lab">Lab Workspace Dashboard</a> to connect to the shared Bin.';
  const section=(id,title,icon,entries,help,empty)=>`<section class="panel bin-panel" id="${id}" aria-labelledby="${id}Title">
    <div class="bin-heading"><h2 id="${id}Title">${workspaceHeading(icon,title)}</h2><span class="workspace-count" role="status">${itemCount(entries.length,'item')}</span></div>
    <p class="bin-context muted">${help}</p><div class="bin-records">${list(entries,empty)}</div><div class="bin-footer"></div></section>`;
  view.innerHTML = `<p class="bin-guidance muted">Restore to put an item back. Permanent deletion cannot be undone.</p><div class="grid bin-grid">
    ${section('personalBin','Personal Bin','paper',personal,'Personal records you moved to the Bin.',personalEmpty)}
    ${section('sharedBin','Shared lab Bin','type-conferences',shared,navigator.onLine?'Owners and administrators can manage deleted lab items while online.':'You are offline. Reconnect to restore or permanently delete shared items.',sharedEmpty)}</div>`;
  const bindRows = (entries, selector) => {
    view.querySelectorAll(selector + ' .lab-item').forEach((row, index) => {
      const entry = entries[index];
      row.querySelectorAll('[data-bin-action]').forEach(button => button.onclick = () => {
        const action = button.dataset.binAction;
        if (action === 'purge' && !confirm('Permanently delete “' + (entry.record.title || entry.record.text || 'Untitled') + '”? This cannot be undone.')) return;
        if (entry.collection) resolveSharedBin(entry, action, button);
        else updatePersonalBin(entry.name, entry.record.id, action, button, entry.record.binUpdatedAt);
      });
    });
  };
  for (const [selector,entries,isShared] of [['#personalBin',personal,false],['#sharedBin',shared,true]]) {
    const footer = view.querySelector(selector + ' .bin-footer');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary danger empty-bin';
    button.textContent = 'Empty Bin';
    button.setAttribute('aria-label','Empty ' + (isShared ? 'Shared lab Bin' : 'Personal Bin'));
    button.disabled = emptyBinRunning || !entries.length || (isShared && !navigator.onLine);
    button.onclick = () => emptyBin(entries,isShared);
    footer.append(button);
    if (emptyBinRunning) view.querySelectorAll(selector + ' [data-bin-action]').forEach(control => control.disabled = true);
  }
  bindRows(personal, '#personalBin');
  bindRows(shared, '#sharedBin');
}
const openLabDisclosures = new Set();

function labDisclosure(key, label, body) {
  return '<details class="lab-disclosure" data-lab-disclosure="' + key + '"' +
    (openLabDisclosures.has(key) ? ' open' : '') + '><summary>' + label + '</summary>' + body + '</details>';
}

function labPreview(records, key, renderItem, empty) {
  const preview = records.slice(0, 3).map(renderItem).join('');
  const remaining = records.length - 3;
  const extra = openLabDisclosures.has(key) ? records.slice(3).map(renderItem).join('') : '';
  return preview + (remaining > 0 ? labDisclosure(key, 'Show ' + remaining + ' more', extra) : '') ||
    '<p class="empty">' + empty + '</p>';
}
const openPortfolioSections=new Set();
function portfolioPreview(records,key,renderBatch,empty) {
  if(records.length<=3)openPortfolioSections.delete(key);
  const remaining=records.length-3,open=openPortfolioSections.has(key);
  return '<div class="portfolio-preview"><div class="portfolio-visible">'+
    (records.length?renderBatch(records.slice(0,3)):'<p class="muted">'+esc(empty)+'</p>')+'</div>'+
    (remaining>0?'<details class="portfolio-more" data-portfolio-section="'+esc(key)+'" data-remaining="'+remaining+'"'+(open?' open':'')+'><summary data-portfolio-summary="'+esc(key)+'">'+
      (open?'Show less':'Show '+remaining+' more')+'</summary><div class="portfolio-extra">'+renderBatch(records.slice(3))+'</div></details>':'')+'</div>';
}
function bindPortfolioSections(root) {
  root.querySelectorAll('[data-portfolio-section]').forEach(details=>{
    const summary=details.querySelector('summary');
    const remember=()=>{
      if(!details.isConnected)return;
      if(details.open)openPortfolioSections.add(details.dataset.portfolioSection);else openPortfolioSections.delete(details.dataset.portfolioSection);
      summary.textContent=details.open?'Show less':'Show '+details.dataset.remaining+' more';
    };
    summary.onclick=event=>{event.preventDefault();details.open=!details.open;remember();};
    details.ontoggle=remember;
  });
}

let labOverviewFilter = 'all';
let dashboardKeyOpen=false;
let calendarMemberFilter='',calendarStageFilter='',calendarFiltersOpen=false;
const calendarStages=['Targeting','Drafting','Submitted','Under review','Revision required','Accepted','Published','Rejected'];
function calendarWorkflowFilters() {
  const chips=(items,attribute,selected)=>items.map(([value,label])=>'<button type="button" class="filter-chip" '+attribute+'="'+esc(value)+'" aria-pressed="'+(value===selected)+'">'+esc(label)+'</button>').join('');
  return '<details class="calendar-workflow-filters"'+(calendarFiltersOpen?' open':'')+'><summary>Filter by member or stage'+
    (calendarMemberFilter||calendarStageFilter?' · '+esc([calendarMemberFilter?sharedMemberName(calendarMemberFilter):'',calendarStageFilter].filter(Boolean).join(' / ')):'')+'</summary>'+
    '<div role="group" aria-label="Filter calendar by member">'+chips([['','All members'],...labState.members.map(member=>[member.id,member.displayName])],'data-calendar-member',calendarMemberFilter)+'</div>'+
    '<div role="group" aria-label="Filter calendar by stage">'+chips([['','All stages'],...calendarStages.map(stage=>[stage,stage])],'data-calendar-stage',calendarStageFilter)+'</div></details>';
}
function submissionConflictNotice() {
  const now=new Date(),end=calendarDateAt(now,6-now.getDay());
  const rows=memberDeadlines().filter(row=>submissionDeadline(row)&&openDeadline(row)&&openDeadline(row.event)&&days(row.date)>=0&&row.date<=dateIso(end));
  const count=new Set(rows.map(row=>row.event.id+':'+deadlineKey(row))).size;
  return count>1?'<button type="button" class="deadline-conflict-link" data-deadline-conflicts>Your '+count+' submissions this week · View deadlines</button>':'';
}
const labEventTypeLabels = {
  conferences:'Conferences', special:'Special issues', calls:'Calls for papers', articles:'Other articles',
  workshop:'Workshops', seminar:'Seminars', symposium:'Symposia', webinar:'Webinars', funding:'Grants & funding', others:'Other events',
};

function labOverviewType(event) {
  const category = eventCategory(event);
  if (category === 'funding') return 'funding';
  if (category === 'conferences') return 'conferences';
  if (category === 'journals') {
    const details = [event.type, event.title].join(' ');
    if (/special[ -]issues?/i.test(details) || (event.deadlines || []).some(row => /special[ -]issue deadline/i.test(row.type))) return 'special';
    if (/calls?[ -]for[ -](?:papers?|manuscripts?)|\bcfp\b/i.test(details)) return 'calls';
    return 'articles';
  }
  const type = String(event.type || '').trim().toLowerCase();
  const match = /^(?:|other|unknown|unspecified)$/.test(type)
    ? String(event.title || '').toLowerCase().match(/\b(workshop|seminar|symposium|webinar)\b/)?.[0] : type;
  return ['workshop','seminar','symposium','webinar'].includes(match) ? match : 'others';
}

function labOverviewDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value + 'T00:00:00Z')) ? value : '';
}

const archiveReasons = {
  deadline:'Deadline passed', ended:'Event ended', closed:'Marked complete or archived',
};

function eventVersion(event) {
  return event.createdAt?.toMillis?.() ?? (event.createdAt || 0);
}

const memberEventStatuses = ['Targeting','Pending','Want to discuss','Needs review','Drafting','Applied',
  'Submitted','Under review','Revision required','Accepted','Abstract accepted','Full paper accepted','Poster accepted','Proposal accepted','Other submission accepted','Published','Rejected','Withdrawn',...submissionStatuses,...categorizedStatuses];

function uniqueStatusOptions(values, selected = '') {
  const byLabel = new Map();
  for (const value of values) {
    const label = submissionLabel(value);
    if (!byLabel.has(label) || value === label || value === selected) byLabel.set(label,value);
  }
  return [...byLabel].map(([label,value]) => new Option(label,value,value === selected,value === selected));
}
function sharedEventProgress(event) {
  return labState.eventProgress.filter(item => item.eventId === event.id &&
    item.eventVersion === eventVersion(event) && memberEventStatuses.includes(item.status));
}

function labMemberDirectory() {
  const members = [...labState.members].sort((a,b) => a.displayName.localeCompare(b.displayName));
  if (!labUser || !members.some(member => member.id === currentMemberId())) {
    view.innerHTML = '<section class="panel"><p>Open the lab workspace to connect to your member directory.</p><a href="#lab">Open lab workspace</a></section>';
    return;
  }
  if (location.hash.startsWith('#members/')) {
    const selected = members.find(member => '#members/' + encodeURIComponent(member.id) === location.hash);
    if (!selected) {
      view.innerHTML = '<section class="panel"><p>This member is unavailable.</p><a href="#members">All lab members</a></section>';
      return;
    }
    view.innerHTML = '<section class="panel" id="labMemberProfile">' +
      memberNavigation(members, selected.id) +
      '<div class="member-cv-header"></div><div class="member-phd-reviews"></div><div class="member-work-columns"><div class="member-achievements"></div><div class="member-profile-manuscripts"></div></div><div class="member-profile-events"></div><template class="member-cv-source"></template><article class="member-cv-print"></article></section>';
    view.firstElementChild.dataset.uid = selected.id;
    refreshMemberProfile();
    return;
  }
  view.innerHTML = '<section class="panel member-directory-panel">' + memberNavigation(members) + '<p class="muted">Choose a member to view their shared work and milestones.</p></section>';
}

function memberNavigation(members, selectedId) {
  return '<nav class="lab-directory" aria-label="Lab member profiles">' + members.map(member =>
    '<a class="secondary" data-profile-uid="' + esc(member.id) + '" href="#members/' + encodeURIComponent(member.id) +
    '"' + (member.id === selectedId ? ' aria-current="page"' : '') + '>' +
    labAuthorBadge(member.id,member.displayName) + (member.id===selectedId?'<span class="member-selected-mark" aria-hidden="true">'+dashboardCategoryIcon('completed')+'</span>':'') + '</a>').join('') + '</nav>';
}

const achievementStages = ['Award','Grant awarded','Presentation delivered','Published','Accepted',...memberEventStatuses.filter(status => / (accepted|published|presented)$/i.test(status))];

function manuscriptMemberIds(record) {
  return [...new Set([record.authorId,...(Array.isArray(record.coauthorIds) ? record.coauthorIds : [])].filter(Boolean))];
}
function manuscriptAuthors(record) {
  return manuscriptMemberIds(record).map(sharedMemberName).join(', ');
}

function sharedResearchItems(memberId) {
  const updates = labState.updates.map(record => ({...record,researchSource:'update'}));
  const eventMilestones = labState.events.flatMap(event => sharedEventProgress(event)
    .filter(progress => achievementStages.includes(progress.status))
    .map(progress => ({id:'event:' + event.id + ':' + progress.authorId + ':' + submissionLabel(progress.status),
      title:event.title,stage:progress.status,authorId:progress.authorId,updatedAt:progress.updatedAt,
      sourceEventId:event.id,researchSource:'event'})));
  const manuscriptMilestones = labState.manuscripts.filter(record => achievementStages.includes(record.stage))
    .map(record => ({...record,sourceManuscriptId:record.id,researchSource:'manuscript'}));
  const unique = new Map();
  for (const item of [...updates,...eventMilestones,...manuscriptMilestones]) {
    if (!memberId || item.authorId === memberId || (item.researchSource === 'manuscript' && manuscriptMemberIds(item).includes(memberId))) unique.set(item.researchSource + ':' + item.id,item);
  }
  const items = [...unique.values()].sort((a,b)=>(b.updatedAt || b.createdAt || 0)-(a.updatedAt || a.createdAt || 0));
  // One event card can represent several members' achievements.
  const eventItems = new Map();
  return items.filter(item => {
    if (!item.sourceEventId) return true;
    const existing = eventItems.get(item.sourceEventId);
    if (existing) { existing.memberMilestones.push(item); return false; }
    item.memberMilestones = [{...item}];
    eventItems.set(item.sourceEventId,item);
    return true;
  });
}
function researchTitle(item) {
  const label = esc(item.title);
  if (item.sourceEventId) return '<button type="button" class="research-title-button" data-research-event="' + esc(item.sourceEventId) + '">' + label + '</button>';
  if (item.sourceManuscriptId) return '<button type="button" class="research-title-button" data-manuscript-view="' + esc(item.sourceManuscriptId) + '">' + label + '</button>';
  return '<strong>' + label + '</strong>';
}
function researchOverviewRow(item) {
  if (item.researchSource === 'update') return labRecordRow(item,'update');
  if (item.sourceManuscriptId) return manuscriptRows([item],true);
  const event = labState.events.find(record=>record.id===item.sourceEventId);
  return '<div class="lab-item"><div class="lab-item-content">' + researchTitle(item) +
    (item.memberMilestones || [item]).map(entry => '<p class="muted">' + esc(submissionLabel(entry.stage)) + '</p>' +
      labAuthorBadge(entry.authorId,sharedMemberName(entry.authorId))).join('') +
    (event ? dashboardMemberTags(event) + '<div class="lab-event-dates muted">' + sharedEventDates(event)
      .map(([label,date])=>'<span>'+esc(label+' · '+date)+'</span>').join('')+'</div>' : '') + '</div>'+ (event?labRecordActions(event,'event'):'')+'</div>';
}
function bindResearchDetails(root) {
  root.querySelectorAll('[data-research-event]').forEach(button => button.onclick = () => {
    const record = labState.events.find(event => event.id === button.dataset.researchEvent);
    if (record) showSharedDetails(record);
  });
  root.querySelectorAll('[data-activity-view]').forEach(button => button.onclick = () => {
    const record = labState.updates.find(item => item.id === button.dataset.activityView);
    if (record) showActivityDetails(record);
  });
  bindManuscriptRows(root);
  bindLabRecordActions(root);
}
function bindLabRecordActions(root) {
  root.querySelectorAll('.lab-edit').forEach(button=>button.onclick=()=>{
    const section=labSections.find(item=>item.type===button.dataset.kind);
    const record=section&&labState[section.records].find(item=>item.id===button.dataset.id);
    if(record&&canManageLabRecord(record))openLabForm(section,record);
  });
  root.querySelectorAll('.lab-delete').forEach(button=>button.onclick=()=>moveSharedToBin(button.dataset.kind,button.dataset.id,button));
}
function showActivityDetails(record) {
  const dialog = document.createElement('dialog');
  dialog.className = 'lab-compose';
  dialog.setAttribute('aria-labelledby','activityDetailTitle');
  dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="activityDetailTitle">' + esc(record.title) +
    '</h2><button type="button" class="icon" aria-label="Close activity details">×</button></div>' +
    labAuthorBadge(record.authorId,record.authorName) + '<p class="muted">' + esc(submissionLabel(record.stage)) + '</p>' +
    '<p style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(record.description || record.note || 'No further details provided.') + '</p></div>';
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
}
function preserveUiFocus(root, paint) {
  const focused = document.activeElement;
  const inside = root?.contains(focused);
  const identity = inside ? {tag:focused.tagName,text:focused.textContent,
    attributes:[...focused.attributes].filter(attr => attr.name.startsWith('data-') || ['id','aria-label','href'].includes(attr.name))
      .map(attr => [attr.name,attr.value])} : null;
  paint();
  if (!identity || focused.isConnected) return;
  const candidates = [...root.querySelectorAll(identity.tag)].filter(element =>
    identity.attributes.every(([key,value]) => element.getAttribute(key) === value));
  const replacement=candidates.find(element=>element.textContent===identity.text) ||
    (identity.attributes.length && candidates.length===1 ? candidates[0] : null);
  replacement?.focus({preventScroll:true});
}
function refreshMemberProfile() {
  const root = $('#labMemberProfile');
  if (root) preserveUiFocus(root,paintMemberProfile);
}
const openPhdReviews = new Set();
function committeeDepartmentLabel(value) {
  return ({HSS:'Department of Humanistic Studies',Architecture:'Department of Architecture',
    'Mechanical Engineering':'Department of Mechanical Engineering',Civil:'Department of Civil Engineering',
    'Civil Engineering':'Department of Civil Engineering'})[value] || value || '';
}
function phdReviewMarkup(member) {
  const progress=member.phdProgress;
  if(!progress || !Array.isArray(progress.milestones))return '';
  const order=label=>{
    if(/registration/i.test(label))return -1;
    if(/^compre/i.test(label))return 0;
    if(/^(sota|state[ -]of[ -](the[ -])?art)/i.test(label))return 1;
    const rpec=/^rpec[\s-]*(\d+)\b/i.exec(label);
    return rpec ? 1+Number(rpec[1]) : Number.MAX_SAFE_INTEGER;
  };
  const rows=[...progress.milestones].sort((a,b)=>order(a.label)-order(b.label)).map(item=>{
    const date=validDate(item.date) ? '<time datetime="'+esc(item.date)+'">'+esc(fmt(item.date))+'</time>' : 'Not supplied';
    const alternatives=(item.candidateDates || []).filter(validDate).map(fmt).join(' or ');
    const label=/^compre/i.test(item.label) ? 'Comprehensive Exam' : esc(item.label);
    return '<tr><th scope="row">'+label+'</th><td>'+ (item.needsConfirmation
      ? '<span class="phd-date-unconfirmed">'+esc(alternatives || 'Date not confirmed')+' · please confirm</span>' : date) +
      '</td></tr>';
  }).join('');
  const score=progress.cumulativeScore;
  const committee=Array.isArray(progress.rpecCommittee) ? progress.rpecCommittee : [];
  const committeeMarkup=committee.length ? '<section class="rpec-committee" aria-label="RPEC committee"><h4>RPEC committee</h4><dl>'+
    committee.map(person=>'<div><dt>'+esc(person.role)+'</dt><dd><strong>'+esc(person.name)+'</strong><span>'+esc(committeeDepartmentLabel(person.department))+'</span></dd></div>').join('')+'</dl></section>' : '';
  return '<details class="phd-reviews"'+(openPhdReviews.has(member.id)?' open':'')+'><summary><strong>PhD reviews &amp; coursework</strong>'+
    (score ? '<span>Reported '+esc(score.label || 'CPI')+': <b>'+esc(score.value)+'</b></span>' : '')+'</summary>'+
    '<div class="phd-review-layout'+(rows && committee.length ? ' has-both' : '')+'">'+
    (rows ? '<section class="phd-milestone-panel" aria-label="Milestones and dates"><h4>Milestones &amp; dates</h4><table class="phd-review-table"><caption class="sr-only">Recorded PhD registration, review and examination dates</caption><thead><tr><th scope="col">Milestone</th><th scope="col">Date</th></tr></thead><tbody>'+rows+'</tbody></table></section>' : '')+
    committeeMarkup+'</div>'+(score || !rows ? '' : '<p class="muted">Cumulative CGPA / CPI not supplied.</p>')+'</details>';
}
function paintMemberProfile() {
  const dialog = $('#labMemberProfile');
  if (!dialog) return;
  const focusedSummary=document.activeElement?.dataset.portfolioSummary;
  dialog.querySelectorAll('[data-portfolio-section]').forEach(details=>{
    if(details.open)openPortfolioSections.add(details.dataset.portfolioSection);else openPortfolioSections.delete(details.dataset.portfolioSection);
  });
  const uid = dialog.dataset.uid;
  const member = labState.members.find(item => item.id === uid);
  if (!member) { labMemberDirectory(); return; }
  dialog.setAttribute('aria-label', member.displayName);
  dialog.querySelector('.member-phd-reviews').innerHTML=phdReviewMarkup(member);
  const reviews=dialog.querySelector('.phd-reviews');
  if(reviews){
    reviews.querySelector('summary').addEventListener('click',()=>{if(!reviews.open)openPhdReviews.add(uid);else openPhdReviews.delete(uid);});
    reviews.ontoggle=()=>{if(!reviews.isConnected)return;if(reviews.open)openPhdReviews.add(uid);else openPhdReviews.delete(uid);};
  }
  const untracked = 'No status';
  const groups = new Map([...memberEventStatuses, untracked].map(label => [submissionLabel(label), []]));
  const items = sharedResearchItems(uid);
  const achievementEventIds = new Set(items.map(item => item.sourceEventId).filter(Boolean));
  const achievementManuscriptIds = new Set(items.map(item => item.sourceManuscriptId).filter(Boolean));
  const sharedWork = [];
  let total = 0;
  for (const event of labState.events) {
    const posted = event.authorId === uid;
    const progress = sharedEventProgress(event).find(item => item.authorId === uid);
    if (!posted && !progress) continue;
    if (achievementEventIds.has(event.id)) continue;
    total++;
    const date = event.startDate || (!event.sourcePersonalId && event.date);
    const labels = [posted ? 'Shared by this member' : '', validDate(date) ? fmt(date) : ''].filter(Boolean);
    sharedWork.push({title:event.title,stage:progress?.status,date:validDate(date)?fmt(date):''});
    groups.get(submissionLabel(progress?.status || untracked)).push('<div class="lab-item"><button type="button" class="text-button" data-profile-event="' +
      esc(event.id) + '">' + esc(event.title || 'Untitled event') + '</button><span class="muted">' +
      esc(labels.join(' · ')) + '</span></div>');
  }
  const list = dialog.querySelector('.member-profile-events');
  const cards = [...groups].filter(([,rows]) => rows.length).map(([label,rows]) =>
    '<section class="member-status-card" data-work-stage="'+esc(label)+'"><h4>' + esc(submissionLabel(label)) + ' (' + rows.length + ')</h4>' + portfolioPreview(rows,'events:'+uid+':'+label,items=>items.join(''),'No shared events.') + '</section>');
  list.innerHTML = '<h3>'+workspaceHeading('events-upcoming','Shared events (' + total + ')')+'</h3>' + (total
    ? '<div class="member-status-grid">' + cards.join('') + '</div>'
    : '<p class="muted">No shared events or event statuses yet.</p>');
  list.querySelectorAll('button').forEach(button => button.onclick = () => {
    const event = labState.events.find(item => item.id === button.dataset.profileEvent);
    if (event) showSharedDetails(event);
  });
  const manuscripts = labState.manuscripts.filter(item => manuscriptMemberIds(item).includes(uid) && !achievementManuscriptIds.has(item.id)).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  paintMemberCv(dialog,member,items,manuscripts,sharedWork);
  dialog.querySelector('.member-profile-manuscripts').innerHTML = '<div class="section-head"><h3>'+workspaceHeading('paper','Manuscripts (' + manuscripts.length +
    ')')+'</h3>' + (uid === currentMemberId() ? '<button class="secondary" data-add-manuscript>Add manuscript</button>' : '') +
    '</div><p class="muted">Shared with everyone in the lab.</p>' + portfolioPreview(manuscripts,'manuscripts:'+uid,rows=>manuscriptRows(rows),'No shared manuscripts yet.');
  dialog.querySelector('[data-add-manuscript]')?.addEventListener('click',()=>openManuscriptForm());
  bindManuscriptRows(dialog.querySelector('.member-profile-manuscripts'));
  const achievements = dialog.querySelector('.member-achievements');
  achievements.innerHTML = '<div class="section-head"><h3>'+workspaceHeading('type-conferences','Achievements & academic activity (' + items.length + ')')+'</h3>' +
    (uid === currentMemberId() ? '<button class="secondary" data-add-research>Add entry</button>' : '') + '</div>' +
    portfolioPreview(items,'achievements:'+uid,rows=>rows.map(researchOverviewRow).join(''),'No achievements or academic activity shared yet.');
  achievements.querySelector('[data-add-research]')?.addEventListener('click',()=>openLabForm(labSections.find(section=>section.type==='update')));
  bindResearchDetails(achievements);
  bindPortfolioSections(dialog);
  if(focusedSummary)[...dialog.querySelectorAll('[data-portfolio-summary]')].find(summary=>summary.dataset.portfolioSummary===focusedSummary)?.focus({preventScroll:true});

}

function paintMemberCv(root,member,activity,manuscripts,sharedWork) {
  const entries = (label,records)=>records.length ? `<section><h2>${label}</h2><ul>${records.map(record=>
    `<li><strong>${esc(record.title || 'Untitled')}</strong>${record.meta?'<p>'+esc(record.meta)+'</p>':''}</li>`).join('')}</ul></section>` : '';
  const cvRecord = record => {
    const isManuscript = record.sourceManuscriptId || manuscripts.includes(record);
    return {title:record.title,meta:[record.eventTitle,isManuscript ? manuscriptMilestoneLabel(record) : submissionLabel(record.stage || ''),
      record.date,isManuscript ? manuscriptAuthors(record) : ''].filter(Boolean).join(' · ')};
  };
  const header = root.querySelector('.member-cv-header');
  header.innerHTML = `<div><h2>${esc(member.displayName)}</h2><p>Academic CV</p></div>
    <button type="button" class="secondary" data-export-cv>Export CV (PDF / print)</button>`;
  header.querySelector('button').onclick = () => window.print();
  const progress = member.phdProgress;
  const phd = document.createElement('div');
  phd.innerHTML = phdReviewMarkup(member);
  const milestones = [...phd.querySelectorAll('tbody tr')].map(row=>({title:row.cells[0].textContent,meta:row.cells[1].textContent}));
  if (progress?.cumulativeScore) milestones.push({title:'Reported '+(progress.cumulativeScore.label || 'CPI'),meta:progress.cumulativeScore.value});
  const committee = (Array.isArray(progress?.rpecCommittee)?progress.rpecCommittee:[]).map(person=>({
    title:person.name,meta:[person.role,committeeDepartmentLabel(person.department)].filter(Boolean).join(' · '),
  }));
  const sections = [
    entries('Achievements & academic activity',activity.map(cvRecord)),
    entries('Manuscripts',manuscripts.map(cvRecord)),
    entries('Shared academic events',sharedWork.map(cvRecord)),
    entries('PhD milestones & coursework',milestones),entries('RPEC committee',committee),
  ].join('');
  root.querySelector('.member-cv-source').innerHTML = `<header><h1>${esc(member.displayName)}</h1><p>Academic CV</p></header>`+
    (sections || '<p>No academic records have been shared in this portfolio.</p>');
}
window.addEventListener('beforeprint',()=>{
  const source = $('#labMemberProfile .member-cv-source');
  if (source) $('.member-cv-print').replaceChildren(source.content.cloneNode(true));
});
window.addEventListener('afterprint',()=>$('.member-cv-print')?.replaceChildren());

function dashboardMemberTags(event) {
  return sharedEventProgress(event).map(item =>
    '<span class="event-member-tag">' + esc(submissionLabel(item.status)) + ' · ' + esc(sharedMemberName(item.authorId)) + '</span>'
  ).join('');
}

function sharedMemberName(uid) {
  return labState.members.find(member => member.id === uid)?.displayName || 'Lab member';
}

// Use the organizer's cutoff for older copies of the conference without a saved abstract deadline.
const apruAbstractDeadline = {
  date:'2026-11-30',
  url:'https://www.apruscl2027.com/call-for-abstracts/',
};

function verifiedArchiveDeadline(event, deadlines) {
  const title = String(event.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const isApru2027 = /\bbridging resiliences?\b/.test(title) && /\b2027\b/.test(title) &&
    /\b(?:apru scl|sustainable cities and landscapes?)\b/.test(title);
  if (isApru2027 && !deadlines.some(row => /abstract/i.test(row.type || '') && labOverviewDate(row.date))) {
    return apruAbstractDeadline;
  }
}

function archivedLabEvents(now = new Date()) {
  const today = dateIso(now);
  return labState.events.map(event => {
    const end = labOverviewDate(event.endDate) || labOverviewDate(event.startDate) || (!event.sourcePersonalId ? labOverviewDate(event.date) : '');
    const deadlines = event.deadlines || [];
    const verifiedDeadline = verifiedArchiveDeadline(event, deadlines);
    const pastDeadline = [...deadlines.map(row => row.date), event.dueDate, verifiedDeadline?.date]
      .map(labOverviewDate).filter(date => date && date < today).sort().at(-1);
    const progress = sharedEventProgress(event);
    const statuses = new Set([event.status]);
    const reasons = new Map();
    if(hasUpcomingDeadline(event,today))return {event,reasons,progress,date:''};
    if (pastDeadline) reasons.set('deadline', 'Deadline passed · ' + fmt(pastDeadline));
    if (end && end < today) reasons.set('ended', 'Event ended · ' + fmt(end));
    if (statuses.has('Completed') || statuses.has('Archived')) reasons.set('closed', statuses.has('Completed') ? 'Completed' : 'Archived');
    else if (deadlines.length && deadlines.every(row => ['Completed','Archived'].includes(row.status))) reasons.set('closed', 'Deadlines closed');
    return {event, reasons, progress, source:verifiedDeadline?.date < today ? verifiedDeadline : undefined,
      date:[end && end < today ? end : '', pastDeadline || ''].sort().at(-1)};
  }).filter(entry => entry.reasons.size).sort((a,b) => b.date.localeCompare(a.date) ||
    String(a.event.title).localeCompare(String(b.event.title)));
}

function openArchive() {
  const dialog = document.createElement('dialog');
  dialog.id = 'labArchive';
  dialog.setAttribute('aria-labelledby', 'labArchiveTitle');
  dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="labArchiveTitle">Archived events</h2>' +
    '<button type="button" class="icon" aria-label="Close archive">×</button></div>' +
    '<p class="muted">Find shared events by passed deadlines, end dates, member updates, or completion status.</p>' +
    '<label class="archive-filter">Show<select id="labArchiveFilter"><option value="all">All archived events</option>' +
    Object.entries(archiveReasons).map(([key,label]) => `<option value="${key}">${label}</option>`).join('') + '</select></label>' +
    '<button type="button" class="secondary" id="exportArchive">Export CSV</button>' +
    '<div id="labArchiveList" class="archive-list" role="region" aria-label="Archived events" aria-live="polite"></div></div>';
  dialog.querySelector('.icon').onclick = () => dialog.close();
  dialog.querySelector('select').onchange = refreshArchive;
  dialog.addEventListener('close', () => {
    dialog.remove();
    $('#openLabArchive')?.focus();
  }, {once:true});
  document.body.append(dialog);
  refreshArchive();
  dialog.showModal();
}

function refreshArchive() {
  const list = $('#labArchiveList');
  if (!list) return;
  const filter = $('#labArchiveFilter').value;
  const entries = archivedLabEvents().filter(entry => filter === 'all' || entry.reasons.has(filter));
  $('#exportArchive').disabled = !entries.length;
  $('#exportArchive').onclick = () => exportCsv('archived-events',['Event','Type','Archive date','Reason','Shared by'],
    entries.map(({event,date,reasons})=>[event.title,event.type,date,[...reasons.values()].join(' / '),sharedMemberName(event.authorId)]));
  const progressText = entry => entry.progress.map(item => `${sharedMemberName(item.authorId)} · ${submissionLabel(item.status)}`).join(' · ');
  list.innerHTML = entries.map((entry, index) => `<div class="lab-item"><div class="lab-item-content"><button type="button" class="research-title-button" data-archive-index="${index}">${esc(entry.event.title || 'Untitled event')}</button>
    <p class="muted">${esc([...entry.reasons.values()].join(' · '))}</p>
    ${entry.source ? `<p class="muted"><a href="${esc(entry.source.url)}" target="_blank" rel="noopener">Organizer’s abstract deadline · ${esc(fmt(entry.source.date))}</a></p>` : ''}
    ${entry.progress.length ? `<p class="muted">${esc(progressText(entry))}</p>` : ''}</div>
    </div>`).join('') ||
    '<p class="empty">No archived events match this filter.</p>';
  list.querySelectorAll('[data-archive-index]').forEach(button => button.onclick = () => {
    // Keep the archive open so closing the event details returns to the same filter.
    showSharedDetails(entries[Number(button.dataset.archiveIndex)].event);
  });
}

function refreshSharedProgress() {
  const panel = $('#sharedEventProgress');
  if (!panel) return;
  const form = panel.querySelector('form');
  const event = labState.events.find(record => record.id === panel.dataset.eventId && String(eventVersion(record)) === panel.dataset.eventVersion);
  const summary = panel.querySelector('[data-progress-summary]');
  form.hidden = !event;
  if (!event) {
    summary.textContent = 'This event is no longer available.';
    return;
  }
  const progress = sharedEventProgress(event);
  const mine = progress.find(item => item.authorId === currentMemberId());
  summary.textContent = progress.map(item => `${sharedMemberName(item.authorId)} · ${submissionLabel(item.status)}`).join(' · ');
  const status = mine?.status || '';
  const savedKey = status + '|' + (mine?.workflowType || '');
  if (form.dataset.savedStatus !== savedKey) {
    configureWorkStages(form.elements.status,status,mine?.workflowType || (!status ? 'Planning' : ''),event.type);
    form.dataset.savedStatus = savedKey;
  }
}

function bindSharedProgress(event) {
  const panel = $('#sharedEventProgress');
  const form = panel.querySelector('form');
  const select = form.elements.status;
  const button = form.querySelector('button');
  const feedback = panel.querySelector('[role="status"]');
  refreshSharedProgress();
  const clear = document.createElement('button');
  clear.type='button';clear.className='secondary';clear.textContent='Clear status';
  clear.onclick=()=>{select.value='';form.dataset.clearRequested='true';form.requestSubmit();};
  form.append(clear);
  form.onsubmit = async submit => {
    submit.preventDefault();
    if (button.disabled || !labState.events.some(item => item.id === event.id && eventVersion(item) === eventVersion(event))) return;
    const status = select.value;
    const workflowType=form.elements.workflowType.value;
    if (!status && !form.dataset.clearRequested) { feedback.textContent='Choose a stage, or use Clear status.';return; }
    delete form.dataset.clearRequested;
    if (status && !memberEventStatuses.includes(status)) return;
    const uid = currentMemberId();
    const progressId = 'event-progress:' + encodeURIComponent(uid) + ':' + encodeURIComponent(event.id);
    const ref = labSdk.doc(labSdk.db, 'labUpdates', progressId);
    button.disabled = clear.disabled = true;
    feedback.textContent = navigator.onLine ? 'Saving…' : 'Waiting to sync when you reconnect.';
    try {
      if (status) await labSdk.setDoc(ref, {kind:'event-progress', eventId:event.id, eventVersion:eventVersion(event),
        status, workflowType, authorId:uid, updatedAt:Date.now()});
      else await labSdk.deleteDoc(ref);
      feedback.textContent = status ? 'Status saved.' : 'Status cleared.';
    } catch (error) {
      feedback.textContent = error.message || 'Could not save your status.';
    } finally {
      button.disabled = clear.disabled = false;
    }
  };
}

function groupSubmissionDates(rows) {
  const groups = new Map();
  for (const row of rows) {
    const id = row.event.id;
    if (!groups.has(id)) groups.set(id, {...row, submissions:[]});
    groups.get(id).submissions.push(row);
  }
  return [...groups.values()];
}

function labOverviewData(sharedEvents, now = new Date()) {
  const date = dateIso(now);
  const eventRows = sharedEvents.map(event => ({
    event,
    start:labOverviewDate(event.startDate) || (!event.sourcePersonalId ? labOverviewDate(event.date) : ''),
    end:labOverviewDate(event.endDate),
    category:labOverviewType(event),
  })).sort((a,b) => (a.start || '9999').localeCompare(b.start || '9999') || String(a.event.title).localeCompare(String(b.event.title)));
  const submissionRows = eventRows.flatMap(row => submissionDatesForLab(row.event).filter(item => labOverviewDate(item.date))
    .map(item => ({...row,date:item.date,type:item.type,status:item.status || 'Pending'})))
    .sort((a,b) => a.date.localeCompare(b.date));
  const pending = submissionRows.filter(row => !['Completed','Archived'].includes(row.status) && !['Completed','Archived'].includes(row.event.status));
  const upcoming = pending.filter(row => row.date >= date);
  const past = pending.filter(row => row.date < date).reverse();
  const abstract = row => /abstract/i.test(row.type);
  const nextWeek = dateIso(calendarDateAt(now, 7));
  const completed = eventRows.filter(row => {
    if (row.event.status === 'Completed') return true;
    const importantDates = (row.event.deadlines || []).filter(item => labOverviewDate(item.date));
    return row.event.status !== 'Archived' && (row.end || row.start) < date &&
      importantDates.length > 0 && importantDates.every(item => item.status === 'Completed');
  });
  const upcomingEvents = eventRows.filter(row => !completed.includes(row) && row.event.status !== 'Archived' &&
    ((row.end || row.start) >= date || (row.event.deadlines || []).some(item =>
      labOverviewDate(item.date) >= date && !['Completed','Archived'].includes(item.status))));
  const conferences = eventRows.filter(row => row.category === 'conferences');
  const thisMonth = conferences.filter(row => row.start.startsWith(date.slice(0,7))).length;
  const metrics = [
    ['events-upcoming','Total upcoming events',upcomingEvents,'Shared events'],
    ['type-conferences','Conferences',conferences,thisMonth + ' this month'],
    ['paper','Paper submissions',groupSubmissionDates(upcoming.filter(row => !abstract(row) && /paper|journal|special issue|camera-ready/i.test(row.type))),'With upcoming paper deadlines'],
    ['abstract','Abstract deadlines',groupSubmissionDates(upcoming.filter(abstract)),'With upcoming abstract deadlines'],
    ['type-special','Special issues',eventRows.filter(row => row.category === 'special'),'Shared events'],
    ['week','Due within 7 days',groupSubmissionDates(upcoming.filter(row => row.date <= nextWeek)),'With submission deadlines'],
    ['past','Past submissions',groupSubmissionDates(past),'With past submission deadlines'],
    ['completed','Completed events',completed,'Marked complete'],
  ];
  const groups = new Map([
    ['upcoming',{label:'Upcoming deadline timeline', rows:groupSubmissionDates(upcoming)}],
    ['all',{label:'All shared events', rows:eventRows}],
  ]);
  metrics.forEach(([key,label,rows]) => groups.set(key,{label,rows}));
  return {metrics, groups};
}

function renderLabOverviewRow(row) {
  const event = row.event;
  const author = labState.members.find(member => member.id === event.authorId)?.displayName || event.authorName || 'Lab member';
  const title = event.title || 'Untitled event';
  const eventDate = row.start ? 'Event date · ' + fmt(row.start) + (row.end && row.end !== row.start ? ' to ' + fmt(row.end) : '') : '';
  const description = labEventTypeLabels[row.category] + ' · ' + author;
  const tone = row.date ? deadlineClass(row) : '';
  const hue = {past:265,red:0,orange:30,yellow:50,green:120}[tone];
  return '<button type="button" class="lab-overview-row' + (tone ? ' deadline-gradient-row' : '') +
    '" data-lab-record="' + esc(event.id) + '"' +
    (tone ? ' style="--deadline-hue:' + hue + '"' : '') + '><span class="lab-overview-text"><b>' + esc(title) +
    '</b>' + (event.priority === 'High' && row.submissions?.some(item => days(item.date) >= 0 && days(item.date) <= 2 && !['Completed','Archived'].includes(item.status)) ?
      '<span class="trog-urgent-mark" role="img" aria-label="High priority deadline within 2 days">' + trogMarkup('focused') + '</span>' : '') +
    '<small>' + esc(description) + '</small>' + (eventDate ? '<small>' + esc(eventDate) + '</small>' : '') +
    dashboardMemberTags(event) + (row.submissions || []).map(item => '<span class="lab-submission-line"><span>' + esc(item.type) +
      ' · ' + fmt(item.date) + '</span><span class="deadline countdown-' + deadlineClass(item) + '">' +
      deadlineLabel(item) + '</span></span>').join('') + '</span></button>';
}

function dashboardCategoryIcon(key) {
  const paths={
    'events-upcoming':'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h3 M8 17h6',
    'type-conferences':'m3 9 9-5 9 5-9 5-9-5 M6 11v6l6 3 6-3v-6 M21 9v7',
    paper:'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7',
    abstract:'M5 5h14v14H5z M8 9h8 M8 12h8 M8 15h4',
    'type-special':'M12 6Q7 3 3 5v15q5-2 9 0 4-2 9 0V5q-4-2-9 1v14',
    week:'M12 8v5l3 2 M9 3h6 M12 3v2 M19 6l2-2 M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    past:'M4 4v5h5 M4 9a8 8 0 1 1 0 7 M12 8v5l3 2',
    completed:'m7 12 3 3 7-7 M21 12a9 9 0 1 1-5-8',
  };
  return '<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
}
function dashboardDeadlineKey() {
  return '<details class="dashboard-deadline-key"'+(dashboardKeyOpen?' open':'')+'><summary>Deadline colours</summary>'+deadlineColourList()+'</details>';
}
function deadlineColourList() {
  return '<ul class="deadline-colour-key" aria-label="Submission deadline colours">'+
    [['past','Deadline passed'],['red','Due today to 3 days'],['orange','Due in 4–7 days'],['yellow','Due in 8–15 days'],['green','More than 15 days'],['grey','Completed / archived']]
      .map(([tone,text])=>'<li><span class="dashboard-key-swatch countdown-'+tone+'" aria-hidden="true"></span>'+text+'</li>').join('')+'</ul>';
}
function labDashboardOverview() {
  const achievementEventIds = new Set(sharedResearchItems().map(item => item.sourceEventId).filter(Boolean));
  const filtering=Boolean(calendarMemberFilter||calendarStageFilter);
  const eligible=labState.events.filter(event=>(filtering||!achievementEventIds.has(event.id))&&
    matchesMemberStage(event,sharedEventProgress(event),calendarMemberFilter,calendarStageFilter));
  const {metrics,groups} = labOverviewData(eligible);
  const {label,rows:categoryRows} = groups.get(labOverviewFilter);
  const rows = categoryRows;
  const cards = '<section class="lab-overview" aria-label="Shared lab overview">' +
    '<div class="lab-metrics" role="group" aria-label="Dashboard categories">' + metrics.map(([key,title,records,hint]) =>
      '<button type="button" class="card stat lab-filter' + (labOverviewFilter === key ? ' selected' : '') +
      '" data-lab-filter="' + key + '" aria-pressed="' + (labOverviewFilter === key) +
      '" aria-controls="lab-overview-results"><span class="metric-heading"><span class="metric-icon" aria-hidden="true">'+dashboardCategoryIcon(key)+'</span><span>' + title + '</span></span>'+
      '<div class="metric-value"><strong>' + records.length + '</strong><span class="metric-selection" aria-hidden="true">'+(labOverviewFilter===key?'Selected':'View →')+'</span></div><small>' + hint + '</small></button>'
    ).join('') + '</div></section>';
  const eventList = labOverviewFilter === 'all';
  const switcher = '<div class="calendar-switch" role="group" aria-label="Common calendar view">' +
    [['all','Events'],['upcoming','Deadline timeline']].map(([key,text]) =>
      '<button type="button" class="secondary" data-calendar-filter="' + key + '" aria-controls="lab-overview-results" aria-pressed="' +
      (labOverviewFilter === key) + '">' + text + '</button>').join('') + '</div>';
  const context=[calendarMemberFilter?sharedMemberName(calendarMemberFilter):'',calendarStageFilter].filter(Boolean).join(' · ');
  const results = '<div id="lab-overview-results" role="region" aria-labelledby="lab-overview-title">' +
    '<div class="dashboard-results-head"><h3 id="lab-overview-title">' + label + '</h3><div class="row-actions"><span class="dashboard-result-count" role="status" aria-atomic="true">'+rows.length+' '+(rows.length===1?'event':'events')+'</span><button type="button" class="secondary" id="exportLabEvents"'+(rows.length?'':' disabled')+'>Export CSV</button></div></div>'+
    (context?'<p class="dashboard-filter-context muted">Filtered by '+esc(context)+'</p>':'')+
    (rows.some(row => row.date) ? dashboardDeadlineKey() : '') +
    '<div class="lab-overview-list">' + labPreview(rows, 'overview-' + labOverviewFilter,
      eventList ? row => labRecordRow(row.event,'event') : renderLabOverviewRow, (filtering?'No events match this member and stage. Adjust the calendar filters or choose another category.':'No events in this category. Choose another category, or view Achievements & academic activity for accepted, presented and published work.')) +
    '</div></div>';
  return {cards,calendar:calendarWorkflowFilters()+submissionConflictNotice()+switcher+results,rows,visibleEventIds:new Set(rows.map(row=>row.event.id))};
}

function effectiveLabReminders() {
  return labState.reminders.map(record=>resolveReminder(record,labState.events)).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
}
function labRecordActions(record,kind) {
  if(!canManageLabRecord(record))return '';
  const key=esc(record.id);
  return '<div class="actions"><button type="button" class="small lab-edit record-action-icon" aria-label="Edit" title="Edit" data-kind="'+kind+'" data-id="'+key+'">'+recordActionIcon('edit')+'</button>'+
    '<button type="button" class="small danger lab-delete record-action-icon" aria-label="Move to Bin" title="Move to Bin" data-kind="'+kind+'" data-id="'+key+'">'+recordActionIcon('bin')+'</button></div>';
}
function labRecordRow(record, kind) {
  const title = esc(record.title || record.text || record.displayName);
  const eventDate = labOverviewDate(record.startDate) || (!record.sourcePersonalId ? labOverviewDate(record.date) : '');
  const dateLabel = kind === 'event' && eventDate ? 'Event date · ' + fmt(eventDate)
    : kind === 'reminder' ? (record.paused?'Source unavailable or closed · reminder paused':validDate(record.dueDate)?'Remind on '+fmt(record.dueDate):'')+
      ' · For '+(record.recipientIds?.length?record.recipientIds.map(sharedMemberName).join(', '):'all lab members') : '';
  const description = esc(kind === 'update' ? submissionLabel(record.stage) : [dateLabel, record.description || record.note ||
    (!dateLabel ? record.dueDate || record.date : '')].filter(Boolean).join(' · '));
  const key = esc(record.id);
  const titleMarkup = kind === 'event' ? '<button type="button" class="research-title-button lab-details" title="View details" data-id="' + key + '">' + title + '</button>'
    : kind === 'update' ? '<button type="button" class="research-title-button" title="View details" data-activity-view="' + key + '">' + title + '</button>' : '<b>' + title + '</b>';
  return '<div class="lab-item"><div class="lab-item-content">' + titleMarkup + (description ? '<p class="muted">' + description + '</p>' : '') +
    (kind==='reminder'&&record.linked?'<button type="button" class="reminder-source-link" title="'+esc(record.sourceTitle||'Source unavailable')+'" data-reminder-event="'+esc(record.sourceEventId)+'">View linked calendar date</button>':'')+
    labAuthorBadge(record.authorId, record.authorName) + (kind === 'event' ? dashboardMemberTags(record) : '') +
    (kind === 'event' ? '<div class="lab-event-dates muted">' + sharedEventDates(record)
      .map(([label,date]) => '<span>' + esc(label + ' · ' + date) + '</span>').join('') + '</div>' : '') +
    '</div>' + labRecordActions(record,kind) + '</div>';
}

function renderLabAdministration() {
  if (!labAdmin) return '';
  const members = labState.members.map(member => {
    const key = esc(member.id);
    return '<div class="lab-member"><label>Display name<input value="' + esc(member.displayName) +
      '" data-member-name="' + key + '" maxlength="48"></label><small>' +
      (member.id === currentMemberId() ? 'You' : esc(member.id.slice(0, 10))) +
      '</small><button class="small save-member" data-id="' + key + '">Save</button>' +
      (member.id === currentMemberId() ? '' : '<button class="small danger delete-member" data-id="' + key + '">Remove</button>') + '</div>';
  }).join('');
  return '<section class="panel lab-administration">' + labDisclosure('administration', 'Administrator controls',
    '<p class="muted">Add Google accounts, edit names or remove lab access. Shared contributions are retained.</p>' +
    '<button type="button" class="secondary" id="addLabMember">Add lab member</button><div class="lab-members">' + members + '</div>') + '</section>';
}

function openAddLabMember() {
  if (!labAdmin) return;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','addLabMemberTitle');
  dialog.innerHTML = '<form class="modal"><div class="modal-head"><h2 id="addLabMemberTitle">Add lab member</h2>' +
    '<button type="button" class="icon" aria-label="Close member form">×</button></div>' +
    '<p class="muted">The member signs in with this Google account to access the shared lab.</p>' +
    '<label>Display name<input name="displayName" required maxlength="48"></label>' +
    '<label>Google account email<input name="email" type="email" required autocomplete="off"></label>' +
    '<p role="status" aria-live="polite"></p><div class="modal-footer"><button type="submit" class="primary">Add member</button></div></form>';
  const form = dialog.querySelector('form');
  dialog.querySelector('.icon').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();
    if (!labAdmin || !form.reportValidity()) return;
    const displayName=form.elements.displayName.value.trim(), email=form.elements.email.value.trim().toLowerCase();
    const status=form.querySelector('[role=status]'), submit=form.querySelector('[type=submit]');
    if (!displayName) {status.textContent='Enter a display name.';return;}
    if (!navigator.onLine) {status.textContent='Connect to the internet to add a Google account.';return;}
    submit.disabled=true;status.textContent='Adding member…';
    const memberId=id(), now=Date.now();
    try {
      await labSdk.runTransaction(labSdk.db,async transaction=>{
        const access=labSdk.doc(labSdk.db,'labGoogleAccess',email), existing=await transaction.get(access);
        if (existing.exists()) {
          const profile=await transaction.get(labSdk.doc(labSdk.db,'labMembers',existing.data().memberId));
          if (profile.exists()) throw Error('This Google account is already on the lab roster. Edit its existing profile instead.');
        }
        transaction.set(labSdk.doc(labSdk.db,'labMembers',memberId),{displayName,createdAt:now,updatedAt:now});
        transaction.set(access,{memberId,updatedAt:now});
      });
      dialog.close();
    } catch(error) {
      status.textContent=error.code==='permission-denied'
        ? 'Member enrolment is blocked by the deployed Firebase rules. The project owner must publish the updated firestore.rules file.'
        : error.message || 'Could not add this member. Try again.';
    } finally {submit.disabled=false;}
  };
  document.body.append(dialog);dialog.showModal();
}

function paintLab() {
  if (route !== 'lab' || !labUser) return;
  const existingKey=view.querySelector('.dashboard-deadline-key');
  if(existingKey)dashboardKeyOpen=existingKey.open;
  const existingFilters=view.querySelector('.calendar-workflow-filters');
  if(existingFilters)calendarFiltersOpen=existingFilters.open;
  for (const details of view.querySelectorAll('[data-lab-disclosure]')) {
    if (details.open) openLabDisclosures.add(details.dataset.labDisclosure);
    else openLabDisclosures.delete(details.dataset.labDisclosure);
  }
  const me = labState.members.find(member => member.id === currentMemberId());
  const name = me?.displayName || localStorage.getItem('academic-desk-lab-name') || '';
  const hero = '<div class="lab-hero"><div><p class="eyebrow">' + APP_VERSION +
    ' · Shared workspace</p><h2>Welcome, ' + esc(name) + '</h2><p class="muted">Guest ID: ' +
    esc(currentMemberId().slice(0,10)) + (labAdmin ? ' · Administrator' : '') +
    '</p></div><div class="lab-name"><input id="labName" value="' + esc(name) +
    '" maxlength="48" aria-label="Your display name"><button id="saveLabName" class="secondary">Save name</button></div></div>';
  const shortcuts = '<div class="lab-section-links" role="group" aria-label="Lab sections and notifications">' +
    labSections.filter(section => section.type !== 'announcement').map(section => `<div class="lab-section-shortcut" data-section="${section.id}"><button type="button" class="lab-section-jump" data-lab-jump="${section.id}">
      ${section.title}<small class="lab-section-author" hidden></small></button>
      <button type="button" class="lab-section-count" data-lab-notices="${section.records}" hidden></button></div>`).join('') + '</div>';
  const setup = labState.syncError ? '<p role="status">' + esc(labState.syncError) + '</p>' : '';
  const utilities = '<div class="archive-toolbar" role="group" aria-label="Event collections"><button class="secondary" data-lab-filter="all">All shared events</button><button id="openLabArchive" class="secondary" aria-haspopup="dialog">Archived</button></div>';
  const overview = labDashboardOverview();
  const welcome = !labState.events.length ? '<section class="panel trog-empty-workspace"><span class="trog-empty-mark">' + trogMarkup() +
    '</span><div><h2>Start your lab calendar</h2><p class="muted">Add your first CFP, conference or funding opportunity.</p>' +
    '<button type="button" class="secondary" data-first-lab-event>+ Add shared event</button></div></section>' : '';
  const [calendarPanel, reminderPanel, announcementPanel, activityPanel] = labSections.map(section => labCard(
    section.title,
    section.type === 'event' ? overview.calendar : section.type === 'update' ? labPreview(sharedResearchItems().filter(item=>!overview.visibleEventIds.has(item.sourceEventId)),section.id,researchOverviewRow,section.empty) : labPreview(section.type==='reminder'?effectiveLabReminders():labState[section.records], section.id, record => labRecordRow(record, section.type), section.empty),
    '<button id="' + section.actionId + '" class="secondary">' + section.action + '</button>',
    section.id
  ));
  const panels = calendarPanel + '<div class="lab-side-panels">' + reminderPanel + activityPanel + '</div>';
  view.innerHTML = hero + welcome + '<div class="lab-dashboard-tools">' + shortcuts + utilities + '</div>' + overview.cards + setup + '<div class="lab-grid">' + panels + '</div>' + renderLabAdministration();
  for (const details of view.querySelectorAll('[data-lab-disclosure]')) {
    details.ontoggle = () => {
      if (!details.isConnected) return;
      const key = details.dataset.labDisclosure;
      if(details.open)openLabDisclosures.add(key);else openLabDisclosures.delete(key);
      if(!details.open || details.children.length > 1)return;
      paintLab();
      view.querySelector('[data-lab-disclosure="' + CSS.escape(key) + '"] summary')?.focus({preventScroll:true});
    };
  }
  bindLabControls();
  bindResearchDetails(view);
  view.querySelectorAll('[data-reminder-event]').forEach(button=>button.onclick=()=>{
    const event=labState.events.find(item=>item.id===button.dataset.reminderEvent);if(event)showSharedDetails(event);
  });
  refreshSyncIndicators();
  const deadlineKey=view.querySelector('.dashboard-deadline-key');
  if(deadlineKey)deadlineKey.ontoggle=()=>{if(deadlineKey.isConnected)dashboardKeyOpen=deadlineKey.open;};
  view.querySelector('.calendar-workflow-filters').ontoggle=event=>{if(event.target.isConnected)calendarFiltersOpen=event.target.open;};
  view.querySelectorAll('[data-calendar-member],[data-calendar-stage]').forEach(button=>button.onclick=()=>{
    if(button.hasAttribute('data-calendar-member'))calendarMemberFilter=button.dataset.calendarMember;
    else calendarStageFilter=button.dataset.calendarStage;
    calendarFiltersOpen=true;paintLab();
    view.querySelector('[data-'+(button.hasAttribute('data-calendar-member')?'calendar-member':'calendar-stage')+'="'+CSS.escape(button.dataset.calendarMember ?? button.dataset.calendarStage)+'"]')?.focus({preventScroll:true});
  });
  view.querySelector('[data-deadline-conflicts]')?.addEventListener('click',()=>{deadlineTypeFilter='submission';deadlineQuickFilter='week';location.hash='deadlines';});
  const firstEvent = view.querySelector('[data-first-lab-event]');
  if (firstEvent) firstEvent.onclick = () => openLabForm(labSections[0]);
  for (const button of view.querySelectorAll('#saveLabName,.save-member,.delete-member,.lab-edit,#addLabEvent,#addLabReminder,#addLabAnnouncement,#addLabUpdate')) {
    const action = button.onclick;
    if (action) button.onclick = async event => {
      button.disabled = true;
      try { await action(event); }
      catch { alert('Could not save the shared change. Refresh the record, check your lab access and try again.'); }
      finally { button.disabled = false; }
    };
  }
  $('#openLabArchive').onclick = openArchive;
  $('#exportLabEvents').onclick = () => exportEvents(overview.rows.map(row=>({
    event:row.event,shared:true,type:row.event.type,location:[row.event.city,row.event.country].filter(Boolean).join(', '),
    eventDate:row.event.startDate || (!row.event.sourcePersonalId ? row.event.date : ''),
    deadline:row.deadlines?.[0] || (row.date ? {date:row.date,type:row.type} : undefined),
  })));
  view.querySelectorAll('[data-lab-jump]').forEach(button => button.onclick = () => {
    const section = document.getElementById(button.dataset.labJump);
    if (section) section.querySelector('h2').focus();
  });
  view.querySelectorAll('[data-lab-notices]').forEach(button => button.onclick = () => openLabNotices(button.dataset.labNotices));
  view.querySelectorAll('.lab-details').forEach(button => button.onclick = () => {
    const record = labState.events.find(event => event.id === button.dataset.id);
    if (record) showSharedDetails(record);
  });
}
function bindLabControls(){let {db,doc,deleteDoc,updateDoc}=labSdk;$('#saveLabName').onclick=async()=>{let displayName=$('#labName').value.trim();if(!displayName)return;await updateDoc(doc(db,'labMembers',currentMemberId()),{displayName,updatedAt:Date.now()});localStorage.setItem('academic-desk-lab-name',displayName)};for (const section of labSections) {
    const action = $('#' + section.actionId);
    if (action) action.onclick = () => openLabForm(section);
  }
  $('#addLabMember')?.addEventListener('click',openAddLabMember);
  bindLabRecordActions(view);
  document.querySelectorAll('.save-member').forEach(button=>button.onclick=async()=>{let displayName=document.querySelector(`[data-member-name="${CSS.escape(button.dataset.id)}"]`).value.trim();if(displayName)await updateDoc(doc(db,'labMembers',button.dataset.id),{displayName,updatedAt:Date.now()})});document.querySelectorAll('.delete-member').forEach(button=>button.onclick=async()=>{if(confirm('Remove this guest from the lab workspace? Their shared records remain available for review.'))await deleteDoc(doc(db,'labMembers',button.dataset.id))})}
const labFormCopy = {
  event:['Add shared event','Event title','Share event','Conference, workshop or lab meeting'],
  reminder:['Add lab reminder','Reminder title','Save reminder','What needs attention?'],
  announcement:['Post announcement','Headline','Post announcement','What should the lab know?'],
  update:['Add academic activity','Entry title','Share entry','Research progress, publication, award or grant'],
};

function openLabForm(section, record, initialStage = '') {
  const kind = section.type;
  const [heading,titleLabel,action,placeholder] = labFormCopy[kind];
  const isEvent = kind === 'event', isReminder = kind === 'reminder';
  const dialog = document.createElement('dialog');
  dialog.className = 'lab-compose';
  dialog.setAttribute('aria-labelledby','labComposeTitle');
  dialog.innerHTML = `<form class="modal"><header><small>${esc(section.title)}</small>
    <h2 id="labComposeTitle">${record ? 'Edit ' + section.itemLabel.toLowerCase() : heading}</h2>
    <p class="muted">Visible to everyone in the lab.</p></header><div class="form-grid">
    ${isReminder ? '<label class="span-2">Use a calendar date<select name="source"><option value="">Choose my own date</option></select></label>' : ''}
    ${isReminder ? '<label>Days before source date<input name="leadDays" type="number" min="0" max="365" value="7"></label><label>Remind lab members<select name="recipients" multiple size="3"><option value="*">All lab members</option></select></label>' : ''}
    <label class="span-2">${titleLabel}<input required name="title" placeholder="${placeholder}"></label>
    ${isEvent ? '<label>Event type<select name="type"><option value="">Choose type</option></select></label>' : ''}
    ${isEvent || isReminder ? '<label>' + (isEvent ? 'Event date' : 'Remind on') + '<input name="date" type="date" required></label><p class="muted span-2" data-countdown aria-live="polite"></p>' : ''}
    ${kind === 'update' ? '<label class="span-2">Research stage<select name="stage" aria-label="Research stage"><option value="">Choose stage</option></select></label>' : ''}
    <label class="span-2">${({event:'Event details',reminder:'Reminder notes',announcement:'Announcement message',update:'Progress and next steps'})[kind]}
    <textarea name="description" rows="3"></textarea></label></div>
    <p role="status"></p><div class="modal-footer"><button type="button" class="secondary">Cancel</button>
    <button type="submit" class="primary">${record ? 'Save changes' : action}</button></div></form>`;
  const form = dialog.querySelector('form'), fields = form.elements;
  const status = form.querySelector('[role="status"]');
  const title = fields.namedItem('title');
  title.value = record?.title || '';
  fields.description.value = record?.description || '';
  const select = isEvent ? fields.type : fields.stage;
  if (select) {
    const options = isEvent ? eventTypeChoices.map(([value]) => value) : [...new Set([...stages, ...submissionStatuses, ...achievementStages])];
    const value = record?.[select.name] || initialStage;
    if (isEvent) populateEventTypes(select,value);
    else {
      configureWorkStages(select,value,record?.workflowType || (value ? '' : 'Academic activity'),'',true);
    }
  }
  if (fields.date) {
    fields.date.value = (isEvent ? record?.startDate || record?.date : record?.dueDate) || '';
    fields.date.oninput = () => {
      const date = fields.date.value, diff = validDate(date) ? days(date) : null;
      form.querySelector('[data-countdown]').textContent = diff === null ? '' :
        fmt(date) + ' · ' + (diff === 0 ? 'Today' : diff < 0 ? -diff + ' days ago' : 'In ' + diff + ' days');
    };
    fields.date.oninput();
  }
  if (isReminder) {
    fields.leadDays.value=String(record?.leadDays ?? 7);
    const recipients=record?.recipientIds || (record?[]:[currentMemberId()]);
    fields.recipients.options[0].selected=!recipients.length;
    labState.members.forEach(member=>fields.recipients.add(new Option(member.displayName,member.id,false,recipients.includes(member.id))));
    for (const event of labState.events) {
      const group = document.createElement('optgroup');
      group.label = event.title;
      for (const item of [{type:'Event date',date:event.startDate || event.date,sourceKind:'event'}, ...(event.deadlines || []).filter(openDeadline).map(row=>({...row,sourceKind:'deadline'}))]) {
        if (!validDate(item.date)) continue;
        const source={sourceEventId:event.id,sourceKind:item.sourceKind,sourceDeadlineId:item.id||'',sourceDeadlineType:item.type,sourceDate:item.date};
        const option = new Option(item.type + ' · ' + fmt(item.date), JSON.stringify(source));
        option.dataset.title = event.title + ' · ' + item.type;
        if(record?.sourceEventId===event.id&&record.sourceKind===item.sourceKind&&
          (item.sourceKind==='event'||(record.sourceDeadlineId?record.sourceDeadlineId===item.id:record.sourceDeadlineType===item.type&&record.sourceDate===item.date)))option.selected=true;
        group.append(option);
      }
      if (group.children.length) fields.source.append(group);
    }
    const refreshLinkedDate = () => {
      const option = fields.source.selectedOptions[0];
      fields.date.disabled=Boolean(option.value);fields.leadDays.disabled=!option.value;
      if (!option.value) return;
      if (!title.value.trim() || title.value === title.dataset.suggestion) title.value = option.dataset.title;
      title.dataset.suggestion = option.dataset.title;
      title.setCustomValidity('');
      fields.date.value = moveDate(JSON.parse(option.value).sourceDate,-Number(fields.leadDays.value));
      fields.date.oninput();
    };
    if(record?.sourceEventId&&!fields.source.value) {
      const saved=new Option('Source unavailable · choose another date',JSON.stringify({sourceEventId:record.sourceEventId,sourceKind:record.sourceKind,sourceDeadlineId:record.sourceDeadlineId||'',sourceDeadlineType:record.sourceDeadlineType||'',sourceDate:record.sourceDate||''}),true,true);
      fields.source.add(saved);
    }
    fields.source.onchange=refreshLinkedDate;fields.leadDays.oninput=refreshLinkedDate;
    refreshLinkedDate();
  }
  title.oninput = () => title.setCustomValidity('');
  form.querySelector('[type="button"]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  form.onsubmit = async e => {
    e.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    if (!title.value.trim()) { title.setCustomValidity('Enter a title.'); title.reportValidity(); return; }
    const data = {title:title.value.trim(),description:fields.description.value.trim(),updatedAt:Date.now()};
    if(isReminder) {
      const source=fields.source.value?JSON.parse(fields.source.value):{sourceEventId:'',sourceKind:'',sourceDeadlineId:'',sourceDeadlineType:'',sourceDate:''};
      Object.assign(data,source,{leadDays:Number(fields.leadDays.value),recipientIds:[...fields.recipients.selectedOptions].map(option=>option.value).filter(value=>value!=='*')});
      if([...fields.recipients.selectedOptions].some(option=>option.value==='*'))data.recipientIds=[];
      if(source.sourceEventId){const resolved=resolveReminder(data,labState.events);if(resolved.paused){status.textContent='The linked date is unavailable or closed. Choose another source.';return;}fields.date.value=resolved.dueDate;}
    }
    if (fields.date) {
      if (!validDate(fields.date.value)) { status.textContent = 'Choose a valid date.'; return; }
      if (record?.endDate && isEvent && fields.date.value > record.endDate) {status.textContent = 'Choose a start date on or before the event end date.'; return;}
      data[isEvent ? 'date' : 'dueDate'] = fields.date.value;
      if (isEvent && record?.startDate) data.startDate = fields.date.value;
    }
    if (select) data[select.name] = select.value;
    if (fields.workflowType) data.workflowType=fields.workflowType.value;
    submit.disabled = true;
    status.textContent = navigator.onLine ? 'Saving…' : 'Waiting to sync when you reconnect.';
    try {
      if (record) await labSdk.updateDoc(labSdk.doc(labSdk.db,section.collection,record.id),
        {...data,editRevision:(record.editRevision || 0) + 1});
      else await labSdk.addDoc(labSdk.collection(labSdk.db,section.collection),
        {...data,authorId:currentMemberId(),authorName:sharedMemberName(currentMemberId()),createdAt:data.updatedAt});
      if (dialog.open) dialog.close();
    } catch {
      status.textContent = 'Could not save. Check your connection and lab access. Your draft is still here.';
      submit.disabled = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}
let labStyle=document.createElement('style');labStyle.textContent='.lab-hero{display:flex;align-items:center;justify-content:space-between;gap:16px;background:linear-gradient(135deg,#173ea5,#294fac);color:#fff;border-radius:14px;padding:22px;margin-bottom:18px}.lab-hero .muted{color:#e2e9ff}.eyebrow{text-transform:uppercase;letter-spacing:.08em;font-size:0.625rem;color:#bfd0ff}.lab-name{display:flex;gap:8px;min-width:260px}.lab-name input{background:#fff}.user-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px}.author-name{font-weight:700}.lab-members{display:grid;gap:8px;margin-top:12px}.lab-member{display:grid;grid-template-columns:auto 1fr auto auto auto;gap:8px;align-items:center}.lab-member small{color:var(--muted)}@media(max-width:700px){.lab-hero{display:grid}.lab-name{min-width:0}.lab-member{grid-template-columns:auto 1fr auto}}';document.head.append(labStyle);
let baseThemeToggle=toggleTheme;toggleTheme=()=>{document.body.classList.toggle('dark');let dark=document.body.classList.contains('dark');document.documentElement.style.colorScheme=dark?'dark':'light';localStorage.setItem('academic-desk-theme',dark?'dark':'light')};let baseBackupView=backup;backup=()=>{baseBackupView();let clearDemo=$('#clearDemo');if(clearDemo)clearDemo.onclick=async()=>{if(!confirm('Remove only demo records?'))return;for(const event of events.filter(event=>event.demo))await remove('events',event.id);events=events.filter(event=>!event.demo);localStorage.setItem('academic-desk-demo-dismissed','true');render()}}
const geminiKeyStorage = 'academic-desk-gemini-key';

function memberKeyStorage(uid) {
  return geminiKeyStorage + ':' + uid;
}

async function scanMember() {
  if (!navigator.onLine) return null;
  try {
    const sdk = await loadLabSdk();
    const user = sdk.auth.currentUser;
    if (!user || user.isAnonymous) return null;
    const member = await resolveRosterProfile(sdk, user, true);
    if (!member.exists() || sdk.auth.currentUser?.uid !== user.uid) return null;
    const legacy = localStorage.getItem(geminiKeyStorage);
    if (legacy && await verifiedScanAdmin(sdk) === user.uid) {
      const slot = memberKeyStorage(user.uid);
      if (!localStorage.getItem(slot)) localStorage.setItem(slot, legacy);
      localStorage.removeItem(geminiKeyStorage);
    }
    return sdk.auth.currentUser?.uid === user.uid ? user.uid : null;
  } catch {
    return null;
  }
}

function enterGeminiKey(uid) {
  const key = prompt('Enter your own Gemini API key. This browser remembers it for your lab sign-in. Leave blank to remove it.');
  if (key === null) return null;
  const slot = memberKeyStorage(uid);
  if (key.trim()) localStorage.setItem(slot, key.trim());
  else localStorage.removeItem(slot);
  return key.trim();
}

async function configureGeminiKey() {
  const uid = await scanMember();
  if (!uid) return alert('Sign in to the lab while online to manage your Gemini key.');
  enterGeminiKey(uid);
}

function setupCalendarScan() {
  const keyButton = $('#calendarGemini');
  const scanButton = $('#scanCalendar');
  scanButton.onclick = scanImage;
  keyButton.onclick = configureGeminiKey;
  scanMember().then(uid => {
    if (uid && keyButton.isConnected) {
      keyButton.hidden = false;
      scanButton.textContent = 'Scan image text';
      scanButton.onclick = () => scanImage(true);
      const importButton = document.createElement('button');
      importButton.type = 'button';
      importButton.className = 'secondary';
      importButton.textContent = 'Import link or image with AI';
      importButton.onclick = () => openEventSourceImport();
      scanButton.before(importButton);
    }
  });
}

function eventScanOptions() {
  const fields = $('#eventForm').elements;
  return Object.fromEntries(['type', 'mode', 'scope', 'indexing'].map(name =>
    [name, Array.from(fields.namedItem(name).options, option => option.value).filter(Boolean)]
  ));
}

function aiDraftReview(draft) {
  const count = draft.deadlines.length;
  return 'Gemini filled ' + count + ' deadline' + (count === 1 ? '' : 's') +
    '. Review the details against the source before saving.';
}

function readEventDeadlineRows(form) {
  return [...form.querySelectorAll('.deadline-row')].map(row => ({
    id: row.dataset.deadlineId,
    type: row.querySelector('[name=deadlineType]').value,
    date: row.querySelector('[name=deadlineDate]').value,
    status: row.querySelector('[name=deadlineStatus]').value,
  }));
}

function setupEventSourceSupplement() {
  const button = $('#supplementEventSources');
  button.hidden = true;
  button.onclick = () => openEventSourceImport(true);
  scanMember().then(uid => { if (uid && $('#eventDialog').open) button.hidden = false; });
}

function supplementEventDraft(draft) {
  const form = $('#eventForm');
  const current = Object.fromEntries(new FormData(form));
  const existing = readEventDeadlineRows(form);
  current.deadlines = existing;
  const result = combineEventDetails(current, draft);
  for (const [name, value] of Object.entries(result)) {
    if (name === 'id' || name.startsWith('deadline') || typeof value !== 'string') continue;
    const field = form.elements.namedItem(name);
    if (field) field.value = value;
  }
  const existingKeys = new Set(existing.map(row => row.type + ':' + row.date));
  const additions = result.deadlines.filter(row => !existingKeys.has(row.type + ':' + row.date));
  $('#deadlineFields').insertAdjacentHTML('beforeend', additions.map(deadlineRow).join(''));
  return additions.length;
}

function openEventSourceImport(supplement = false) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'eventSourceImportTitle');
  dialog.innerHTML = `<form class="modal">
    <div class="modal-head"><div>
      <h2 id="eventSourceImportTitle">${supplement ? 'Add from link or image' : 'Import link or image with AI'}</h2>
      <p class="muted">Use a public link, an image, or both. TROG Desk sends the selected sources to Google Gemini. Use a key from a Google AI Studio project you are permitted to use, even if it belongs to a different Google account than your lab sign-in. Its quota and charges apply.</p>
    </div></div>
    <div class="form-grid">
      <label>Public event or call for papers link
        <input name="source" type="url" placeholder="https://example.org/conference/deadlines">
      </label>
      <label>Poster or screenshot (PNG, JPEG, or WebP up to 8 MB)
        <input name="image" type="file" accept="image/png,image/jpeg,image/webp">
      </label>
    </div>
    <p class="muted" role="status"></p>
    <div class="modal-footer">
      <button class="secondary" type="button">Cancel</button>
      <button class="primary" type="submit">${supplement ? 'Add to draft' : 'Create draft'}</button>
    </div>
  </form>`;
  const readingMark = document.createElement('div');
  readingMark.className = 'trog-reading-mark'; readingMark.hidden = true;
  readingMark.innerHTML = trogMarkup('reading');
  dialog.querySelector('[role=status]').before(readingMark);
  const form = dialog.querySelector('form');
  const input = form.elements.namedItem('source');
  const image = form.elements.namedItem('image');
  const status = dialog.querySelector('[role="status"]');
  const submit = dialog.querySelector('[type="submit"]');
  const cancel = dialog.querySelector('[type="button"]');
  cancel.onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = cancel.disabled = input.disabled = image.disabled = true;
    status.textContent = 'Checking lab membership…';
    try {
      const url = input.value.trim() ? eventSourceUrl(input.value) : '';
      const file = image.files[0];
      if (!url && !file) throw Error('Enter a public link or choose an image.');
      if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)) {
        throw Error('Choose a PNG, JPEG, or WebP image up to 8 MB.');
      }
      const uid = await scanMember();
      if (!uid) throw Error('Sign in to the lab while online to import event details.');
      const key = localStorage.getItem(memberKeyStorage(uid)) || enterGeminiKey(uid);
      if (!key) throw Error('Save your API key under Calendar → Gemini key before importing.');
      readingMark.hidden = false;
      status.textContent = 'Reading the selected sources and matching deadline dates…';
      const options = eventScanOptions();
      const jobs = [];
      if (url) jobs.push({label: 'Link', request: requestGeminiLinkDraft(url, key, options, types)});
      if (file) jobs.push({label: 'Image', request: requestGeminiEventDraft(file, key, options, types)});
      const results = await Promise.allSettled(jobs.map(job => job.request));
      const drafts = results.filter(result => result.status === 'fulfilled').map(result => result.value);
      const errors = results.flatMap((result, index) => result.status === 'rejected'
        ? [jobs[index].label + ': ' + (result.reason?.message || 'Import failed.')] : []);
      if (!drafts.length) throw Error(errors.join(' '));
      const draft = drafts.reduce(combineEventDetails);
      dialog.close();
      let feedback;
      if (supplement) {
        const added = supplementEventDraft(draft);
        feedback = 'Added ' + added + ' new deadline' + (added === 1 ? '' : 's') +
          '. Review the draft and any alternatives in Notes.';
      } else {
        draft.indexing ||= 'Not specified';
        openEvent(draft);
        feedback = aiDraftReview(draft);
      }
      $('#eventSaveStatus').textContent = [feedback, ...errors].join(' ');
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = cancel.disabled = input.disabled = image.disabled = false;
      readingMark.hidden = true;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
  input.focus();
}

let scanningImage = false;
function scanImage(basicOnly = false) {
  if (scanningImage) return;
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/*';
  picker.onchange = () => {
    const file = picker.files?.[0];
    if (file && !scanningImage) scanEventImage(file, basicOnly === true);
  };
  picker.click();
}

async function scanEventImage(file, basicOnly = false) {
  scanningImage = true;
  let notice;
  let draft;
  let feedback = '';
  const progress = message => {
    if (!notice) {
      notice = document.createElement('dialog');
      notice.setAttribute('aria-labelledby','scanProgressTitle');
      notice.innerHTML = '<div class="modal"><div class="trog-reading-mark">' + trogMarkup('reading') + '</div><h2 id="scanProgressTitle">Scan image</h2><p role="status"></p></div>';
      notice.addEventListener('cancel', event => event.preventDefault());
      document.body.append(notice);
      notice.showModal();
    }
    notice.querySelector('p').textContent = message;
  };

  try {
    const member = basicOnly ? null : await scanMember();
    const supportedImage = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) && file.size <= 8 * 1024 * 1024;
    if (member && supportedImage &&
        confirm('Send the selected image to Google Gemini to draft your event? API charges may apply. Cancel uses basic text recognition on this device.')) {
      const key = localStorage.getItem(memberKeyStorage(member)) || enterGeminiKey(member);
      if (key?.trim()) {
        try {
          progress('Checking lab membership…');
          if (await scanMember() !== member) throw Error('Lab membership could not be verified.');
          progress('Reading the image and matching dates to deadline types…');
          draft = await requestGeminiEventDraft(file, key.trim(), eventScanOptions(), types);
          draft.indexing ||= 'Not specified';
          feedback = aiDraftReview(draft);
        } catch (error) {
          feedback = error.message + ' Basic text recognition was used instead. Add the dates manually.';
        }
      }
    } else if (member && !supportedImage) {
      feedback = 'AI scanning accepts JPEG, PNG, and WebP images up to 8 MB. Basic text recognition was used instead.';
    }
    if (!draft) {
      progress('Reading the text on this device…');
      const OCR = await loadOcr();
      const {data} = await OCR.recognize(file, 'eng');
      const text = data.text.trim();
      if (!text) throw Error('No readable text was found. Try a clearer image.');
      draft = {
        title: file.name.replace(/\.[^.]+$/, ''),
        notes: 'Text from ' + file.name + ':\n' + text.slice(0, 4000),
        deadlines: [],
      };
      feedback ||= 'Text was added to Notes. Review it and add any relevant dates before saving.';
    }
  } catch (error) {
    feedback = error.message || 'The image could not be scanned.';
  } finally {
    notice?.remove();
    scanningImage = false;
  }

  if (draft && !$('#eventDialog').open) {
    openEvent(draft);
    $('#eventSaveStatus').textContent = feedback;
  } else if (feedback) {
    alert(feedback);
  }
}
// Sharing publishes a separate snapshot; personal records remain local.
let personalEventDetail=detail;
function refreshPersonalSharing() {
  const status=$('#personalShareStatus');if(!status)return;
  const personal=events.find(event=>event.id===status.dataset.personalId);
  const shared=labState.events.find(event=>event.sourcePersonalId===personal?.id&&event.authorId===currentMemberId());
  status.textContent=!shared?'Not shared with the lab.':sharedCopyFingerprint(personal)===sharedCopyFingerprint(shared)?'Shared copy is current.':'Changes not yet shared.';
  const button=$('#sharePersonalEvent');if(button)button.textContent=shared?'Update shared copy':'Share with lab';
}
detail = event => {
  personalEventDetail(event);
  const button = document.createElement('button');
  button.className = 'secondary';
  button.id='sharePersonalEvent';
  button.textContent = 'Share with lab';
  button.onclick = async () => {
    if (!confirm('Share this event and all its details, including notes and deadlines, with everyone in the lab?')) return;
    button.disabled = true;
    try {
      const sdk = await loadLabSdk();
      if (!labUser || !labState.members.some(member => member.id === currentMemberId())) throw Error('Sign in to the shared lab first.');
      const ref = sdk.doc(sdk.db, 'labEvents', 'personal-' + currentMemberId() + '-' + event.id);
      const existing = (await sdk.getDoc(ref)).data();
      if (existing?.bin) return alert('Restore the shared copy from the Bin before updating it.');
      if (existing && !confirm('A shared copy already exists. Replace it with the current personal event details?')) return;

      const copy = structuredClone(event);
      for (const field of ['id','demo','deletedAt','binUpdatedAt','createdAt']) delete copy[field];
      const addedAt = recordedTime(event.createdAt);
      const deadlineDates = (copy.deadlines || []).filter(row => validDate(row.date) && row.status !== 'Completed')
        .map(row => row.date).sort();
      const now = Date.now();
      const shared = {
        ...copy,
        ...(addedAt ? {sourceCreatedAt:addedAt} : {}),
        editRevision:existing ? (existing.editRevision || 0) + 1 : 0,
        date:copy.startDate || deadlineDates[0] || '',
        authorId:currentMemberId(),
        authorName:labState.members.find(member => member.id === currentMemberId())?.displayName || 'Lab member',
        sourcePersonalId:event.id,
        updatedAt:now,
      };
      if (existing) await sdk.updateDoc(ref, shared);
      else await sdk.setDoc(ref, {...shared, createdAt:now});
      refreshPersonalSharing();
      alert('Shared with the lab.');
    } catch (error) {
      alert('Could not share the event: ' + (error.message || 'Check your connection and try again.'));
    } finally {
      button.disabled = false;
    }
  };
  $('#detailContent .modal-footer').prepend(button);
  const status=document.createElement('p');status.id='personalShareStatus';status.className='muted';status.dataset.personalId=event.id;
  $('#detailContent .modal-footer').before(status);refreshPersonalSharing();
};
function showSharedDetails(event, {showAuthor = true} = {}) {
  const isLabEvent = labState.events.includes(event);
  const fields = [
    ['Details',event.description || event.note], ['Date',event.date || event.dueDate], ['Type',event.type],
    ['Organizer',event.organizer], ['Conference or journal',event.publication], ['Location',[event.city,event.country,attendanceLabel(event.mode)].filter(Boolean).join(', ')],
    ['Start',event.startDate], ['End',event.endDate], ['Website',event.website], ['Registration link',event.registrationUrl],
    ['Submission link',event.cfpUrl], ['Indexing',event.indexing], ['Fee',event.fee], ['Research areas',event.tags], ['Notes',event.notes],
    ...(isLabEvent ? sharedEventDates(event,true) : []),
  ];
  const trackProgress = labUser && isLabEvent;
  $('#detailContent').innerHTML = `<div class="modal-head"><h2>${esc(event.title)}</h2>
    <button type="button" class="icon" aria-label="Close event details" data-close="detailDialog">×</button></div>
    ${showAuthor ? '<p class="muted">Shared by ' + esc(event.authorName || 'Lab member') + '</p>' : ''}
    <div class="detail-grid">${fields.filter(([,value]) => value).map(([label,value]) => `<div><b>${esc(label)}</b>${esc(value)}</div>`).join('')}</div>
    <h3>Important dates</h3>${mergeDeadlineRows(event.deadlines || []).map((row,index) => `<div class="shared-deadline-row"><p>${esc(row.type)} · ${esc(row.date)} · ${esc(deadlineStatusLabel(row.status))}</p>${isLabEvent && canManageLabRecord(event) ? `<button type="button" class="secondary record-action-icon" aria-label="Edit ${esc(row.type)} on ${esc(row.date)}" title="Edit deadline" data-edit-shared-deadline="${index}">${recordActionIcon('edit')}</button>` : ''}</div>`).join('') || '<p>No deadlines provided.</p>'}
    ${trackProgress ? `<section class="shared-event-progress" id="sharedEventProgress" data-event-id="${esc(event.id)}" data-event-version="${esc(eventVersion(event))}">
      <h3>Lab member updates</h3><p class="muted" data-progress-summary aria-live="polite"></p>
      <form class="actions"><label>My event status<select name="status" aria-label="My event status"><option value="">Not recorded</option>
      </select></label><button class="primary" type="submit">Save my status</button></form>
      <p class="muted">Each member tracks their own status. Multiple members can target the same event.</p><p role="status"></p></section>` : ''}`;
  if (trackProgress) bindSharedProgress(event);
  $('#detailContent').querySelectorAll('[data-edit-shared-deadline]').forEach(button => button.onclick = () => {
    const row = mergeDeadlineRows(event.deadlines || [])[Number(button.dataset.editSharedDeadline)];
    $('#detailDialog').close();openSharedDeadlineForm(event,row);
  });
  if(isLabEvent && canManageLabRecord(event)) {
    const footer=document.createElement('div');footer.className='modal-footer';
    const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Edit event';
    edit.onclick=()=>{$('#detailDialog').close();openLabForm(labSections.find(section=>section.type==='event'),event);};
    const deadline=document.createElement('button');deadline.type='button';deadline.className='secondary';deadline.textContent='Add deadline';
    deadline.onclick=()=>{$('#detailDialog').close();openSharedDeadlineForm(event);};
    footer.append(edit,deadline);$('#detailContent').append(footer);
  }
  $('#detailDialog').showModal();
}
const paintLabOverview = paintLab;
paintLab = () => {
  paintLabOverview();
  if (route !== 'lab') return;
  view.querySelectorAll('[data-lab-filter],[data-calendar-filter]').forEach(button => button.onclick = () => {
    const key = button.dataset.labFilter || button.dataset.calendarFilter;
    labOverviewFilter = key;
    paintLab();
    const sameControl = view.querySelector('[' + (button.dataset.calendarFilter ? 'data-calendar-filter' : 'data-lab-filter') + '="' + key + '"]');
    const heading = view.querySelector('#lab-common-calendar h2');
    const bounds = heading.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) heading.focus();
    else (sameControl || heading).focus({preventScroll:true});
  });
  view.querySelectorAll('[data-lab-record]').forEach(button => button.onclick = () => {
    const record = labState.events.find(event => event.id === button.dataset.labRecord);
    if (record) showSharedDetails(record);
  });
};
let dashboardStyle=document.createElement('style');dashboardStyle.textContent=`.lab-hero h2{font-size:1.0625rem;overflow-wrap:anywhere}.lab-name{min-width:0!important;width:min(100%,280px)}.lab-name input{min-width:0;flex:1}.lab-name button{white-space:nowrap}.lab-filter{text-align:left;color:var(--text);transition:border-color .15s,transform .15s}.lab-filter:hover,.lab-filter:focus-visible,.lab-filter.selected{border-color:var(--primary);outline:0}.lab-filter:hover{transform:translateY(-2px)}.lab-filter small{font-size:0.6875rem;color:var(--muted)}.lab-overview-row{width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 8px;text-align:left;border-bottom:1px solid var(--line);background:transparent;color:var(--text);border-radius:6px}.lab-overview-row:hover,.lab-overview-row:focus-visible{background:var(--soft);outline:2px solid transparent}.lab-overview-text{display:block;min-width:0;flex:1}.lab-overview-text b{display:block;white-space:normal;overflow-wrap:anywhere}.lab-overview-text small{display:block;color:var(--muted);font-size:0.6875rem;margin-top:4px}.lab-overview-row .deadline{white-space:nowrap;flex-shrink:0}.author-name{font-size:0.6875rem}.lab-panel h2{overflow-wrap:anywhere}@media(max-width:700px){.lab-name{width:100%}.lab-overview-row{gap:8px}}`;document.head.append(dashboardStyle);
let compactHeaderPaint=paintLab;
paintLab=()=>{document.querySelector('.topbar .lab-hero')?.remove();compactHeaderPaint();if(route==='lab'){let hero=view.querySelector('.lab-hero');if(hero)document.querySelector('.top-actions').prepend(hero)}};
let compactHeaderRender=render;
render=()=>{if(route!=='lab')document.querySelector('.topbar .lab-hero')?.remove();compactHeaderRender()};
let compactHeaderStyle=document.createElement('style');compactHeaderStyle.textContent=`.topbar .top-actions{align-items:center}.topbar .lab-hero{margin:0;padding:7px 10px;gap:10px;border-radius:9px}.topbar .lab-hero .eyebrow{display:none}.topbar .lab-hero h2{font-size:0.8125rem;white-space:nowrap}.topbar .lab-hero .muted{font-size:0.625rem}.topbar .lab-name{width:auto;gap:5px}.topbar .lab-name input{width:105px;padding:6px;font-size:0.75rem}.topbar .lab-name button{padding:6px 8px;font-size:0.6875rem}@media(max-width:1100px){.topbar{flex-wrap:wrap}.topbar .top-actions{flex-wrap:wrap;justify-content:flex-end}.topbar .lab-hero{display:flex}.topbar .lab-name{width:auto}}@media(max-width:560px){.topbar .top-actions{width:100%;justify-content:flex-start}.topbar .lab-hero{flex:1;min-width:0}.topbar .lab-hero h2{white-space:normal}.topbar .lab-name input{width:75px}.topbar .lab-hero .muted{display:none}}`;document.head.append(compactHeaderStyle);
// Read state is local to this browser; the notices come from shared records.
const labNoticeKey = () => 'academic-desk-lab-notices-read-' + (currentMemberId() || 'signed-out');

function sharedCalendarReminders() {
  const reminders = new Map();
  for (const event of labState.events) {
    if(!openDeadline(event))continue;
    const start = event.startDate || (!event.sourcePersonalId ? event.date : '');
    const dates = [
      {type:'Event', date:start},
      ...submissionDatesForLab(event).filter(date => !['Completed','Archived'].includes(date.status)),
    ];
    for (const {type, date} of dates) {
      if (!date || !calendarReminderDue(date)) continue;
      const key = 'calendar:' + JSON.stringify([event.id, type, date, days(date)]);
      reminders.set(key, {key, event, title:event.title, type, date});
    }
  }
  return [...reminders.values()];
}

function noticeRecords() {
  if (!labUser) return [];
  const dueToday=record=>record.dueDate===dateIso(new Date());
  const records = labSections.flatMap(section => (section.type==='reminder'?effectiveLabReminders().filter(record=>!record.paused&&(!record.recipientIds?.length||record.recipientIds.includes(currentMemberId()))):labState[section.records])
    .filter(record => section.type==='reminder'||record.authorId !== currentMemberId())
    .map(record => ({
      key:section.records + ':' + record.id+(section.type==='reminder'&&dueToday(record)?':due:'+record.dueDate:''),
      kind:section.records,
      record,
      title:record.title || record.text || 'Untitled',
      author:labState.members.find(member => member.id === record.authorId)?.displayName || record.authorName || 'Lab member',
      detail:section.type==='reminder'?(dueToday(record)?'Reminder due today':'Remind on '+fmt(record.dueDate)):'',
      timestamp:section.type==='reminder'&&dueToday(record)?Date.now():record.createdAt?.toMillis?.() ?? Number(record.createdAt || 0),
    })));
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const reminders = sharedCalendarReminders().map(reminder => ({
    key:reminder.key,
    kind:'reminders',
    record:reminder.event,
    title:reminder.title,
    detail:reminder.type + ' · ' + fmt(reminder.date),
    timestamp:todayStart.getTime(),
  }));
  const decisions=labState.manuscripts.filter(record=>record.authorId===currentMemberId()).flatMap(record=>
    editorialParts.flatMap(([part,label])=>{
      const entry=record.editorialTracking?.[part];
      if(entry?.source!=='gmail'||!recordedTime(entry.decisionAt))return [];
      return [{key:'publisher:'+record.id+':'+part+':'+entry.checkedAt,kind:'publisher',record,title:record.title,
        detail:label+' · '+entry.status,timestamp:entry.checkedAt}];
    }));
  return records.concat(reminders,decisions).sort((a, b) => b.timestamp - a.timestamp || a.key.localeCompare(b.key));
}

function readNotices() {
  try {
    const value = JSON.parse(localStorage.getItem(labNoticeKey()) || '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function updateLabNotices() {
  const read = readNotices();
  const unread = noticeRecords().filter(notice => !read.has(notice.key));
  const bell = $('#labNotificationBell');
  if (bell) {
    const count = unread.length;
    const dot = bell.querySelector('.notice-dot');
    dot.hidden = count === 0;
    dot.textContent = count || '';
    const label = count ? 'Lab notifications, ' + count + ' unread' : 'Lab notifications';
    bell.setAttribute('aria-label', label);
    bell.title = label;
  }
  const announcementBadge = $('#announcementUnread');
  if (announcementBadge) {
    const count = unread.filter(notice => notice.kind === 'announcements').length;
    announcementBadge.hidden = !count;
    announcementBadge.textContent = count ? String(count) : '';
    announcementIcon.title = count ? 'Lab announcements, ' + count + ' unread' : 'Lab announcements';
    announcementIcon.setAttribute('aria-label',announcementIcon.title);
  }
  for (const section of labSections) {
    const badge = view.querySelector('[data-lab-notices="' + section.records + '"]');
    if (!badge) continue;
    const entries = unread.filter(notice => notice.kind === section.records);
    badge.hidden = !entries.length;
    badge.textContent = entries.length || '';
    badge.setAttribute('aria-label', section.title + ', ' + entries.length + ' unread notifications');
    const author = badge.parentElement.querySelector('.lab-section-author');
    const name = entries[0]?.author || '';
    author.hidden = !name;
    author.textContent = name;
    author.title = name;
  }
}

function openLabNotices(kind) {
  const section = labSections.find(item => item.records === kind);
  const records = noticeRecords().filter(notice => !section || notice.kind === kind);
  const dialog = document.createElement('dialog');
  dialog.className = 'lab-notices-dialog';
  dialog.setAttribute('aria-labelledby', 'labNoticesTitle');
  const markRead = keys => {
    const read = readNotices();
    keys.forEach(key => read.add(key));
    localStorage.setItem(labNoticeKey(), JSON.stringify([...read]));
    updateLabNotices();
  };
  const renderNotices = () => {
    const read = readNotices();
    dialog.innerHTML = `<div class="modal"><div class="modal-head"><h2 id="labNoticesTitle">${section?.title || 'Lab notifications'}</h2>
      <button type="button" class="icon notice-close" aria-label="Close notifications">×</button></div>
      <div class="notice-list">${records.length ? records.map((notice, index) => {
        const unread = !read.has(notice.key);
        const detail = [notice.author,notice.detail].filter(Boolean).join(' · ');
        const source = section ? '' : labSections.find(item => item.records === notice.kind)?.title || 'Publisher decision';
        return `<button type="button" class="notice-row${unread ? ' unread' : ''}" data-notice-index="${index}"><span>
          <b>${esc(notice.title)}</b><small>${esc([source, detail].filter(Boolean).join(' · '))}</small></span>
          ${unread ? '<span class="notice-unread">New</span>' : ''}</button>`;
      }).join('') : '<p class="empty">No notifications yet.</p>'}</div>
      <div class="modal-footer"><button class="secondary notice-mark-all" ${records.some(notice => !read.has(notice.key)) ? '' : 'disabled'}>Mark all as read</button></div></div>`;
    const close = dialog.querySelector('.notice-close');
    close.onclick = () => dialog.close();
    dialog.querySelector('.notice-mark-all').onclick = () => {
      markRead(records.map(notice => notice.key));
      renderNotices();
      dialog.querySelector('.notice-close').focus();
    };
    dialog.querySelectorAll('[data-notice-index]').forEach(button => button.onclick = () => {
      const notice = records[Number(button.dataset.noticeIndex)];
      markRead([notice.key]);
      dialog.close();
      if(notice.kind==='publisher'){openManuscriptForm(notice.record,true);return;}
      const source=notice.kind==='reminders'&&labState.events.find(event=>event.id===notice.record.sourceEventId);
      showSharedDetails(source||notice.record, {showAuthor:Boolean(notice.author)});
    });
  };
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  document.body.append(dialog);
  renderNotices();
  dialog.showModal();
}

let bellPaint = paintLab;
paintLab = () => { bellPaint(); updateLabNotices(); };
let refreshAnnouncements;
function openAnnouncements() {
  const section = labSections.find(item => item.type === 'announcement');
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','Lab announcements');
  const paint = () => {
    dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2>Lab announcements</h2>' +
      '<button class="icon" aria-label="Close announcements">×</button></div>' +
      '<button id="addLabAnnouncement" class="primary">+ Announce</button><div id="lab-announcements">' +
      (labState.announcements.map(record => labRecordRow(record,'announcement')).join('') || '<p class="empty">No announcements yet.</p>') + '</div></div>';
    dialog.querySelector('.icon').onclick = () => dialog.close();
    dialog.querySelector('#addLabAnnouncement').onclick = () => openLabForm(section);
    dialog.querySelectorAll('.lab-edit').forEach(button => button.onclick = () =>
      openLabForm(section,labState.announcements.find(item => item.id === button.dataset.id)));
    dialog.querySelectorAll('.lab-delete').forEach(button => button.onclick = () =>
      moveSharedToBin('announcement',button.dataset.id,button));
  };
  const refresh = () => preserveUiFocus(dialog,paint);
  refreshAnnouncements = refresh;
  dialog.addEventListener('close',()=>{if (refreshAnnouncements === refresh) refreshAnnouncements = null;dialog.remove();},{once:true});
  const read = readNotices();
  noticeRecords().filter(notice => notice.kind === 'announcements').forEach(notice => read.add(notice.key));
  localStorage.setItem(labNoticeKey(),JSON.stringify([...read]));
  updateLabNotices();
  paint(); document.body.append(dialog);dialog.showModal();
}
const announcementIcon = document.createElement('button');
announcementIcon.className = 'secondary announcement-icon';
announcementIcon.id = 'announcementIcon';
announcementIcon.setAttribute('aria-label','Lab announcements');
announcementIcon.title = 'Lab announcements';
announcementIcon.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10v4h4l12 5V5L7 10H3zM7 14l2 6h3l-2-5M22 9v6"/></svg>';
announcementIcon.insertAdjacentHTML('beforeend','<span class="notice-dot" id="announcementUnread" aria-hidden="true" hidden></span>');
announcementIcon.onclick = openAnnouncements;
document.querySelector('.top-actions').insertBefore(announcementIcon,$('#quickAdd'));
function chooseTheme(mode) {
  if (mode === 'system') localStorage.removeItem('academic-desk-theme');
  else localStorage.setItem('academic-desk-theme',mode);
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.classList.toggle('dark',dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  updateThemeControl();
}
const themeControl = document.createElement('div');
themeControl.className = 'theme-control';
themeControl.append($('#themeToggle'));
themeControl.insertAdjacentHTML('beforeend','<details class="theme-options"><summary aria-label="Theme options" title="Theme options">▾</summary><div class="theme-options-menu" role="group" aria-label="Choose theme"><button type="button" data-theme="light">Light</button><button type="button" data-theme="dark">Dark</button><button type="button" data-theme="system">System</button></div></details>');
document.querySelector('.top-actions').insertBefore(themeControl,$('#quickAdd'));
themeControl.querySelectorAll('[data-theme]').forEach(button => button.onclick = () => {
  chooseTheme(button.dataset.theme);
  themeControl.querySelector('details').open = false;
  $('#themeToggle').focus();
});
document.addEventListener('click',event => {
  if (!themeControl.contains(event.target)) themeControl.querySelector('details').open = false;
});
themeControl.addEventListener('keydown',event => {
  if (event.key === 'Escape') {
    themeControl.querySelector('details').open = false;
    $('#themeToggle').focus();
  }
});
function updateThemeControl() {
  const control = $('#themeToggle'), dark = document.body.classList.contains('dark');
  control.innerHTML = dark ? '<span aria-hidden="true">☀</span>' : '<span aria-hidden="true">☾</span>';
  control.setAttribute('aria-label',dark ? 'Switch to light theme' : 'Switch to dark theme');
  control.title = control.getAttribute('aria-label');
  control.setAttribute('aria-pressed',String(dark));
  const mode = localStorage.getItem('academic-desk-theme') || 'system';
  themeControl.querySelectorAll('[data-theme]').forEach(button =>
    button.setAttribute('aria-pressed',String(button.dataset.theme === mode)));
}
new MutationObserver(updateThemeControl).observe(document.body,{attributes:true,attributeFilter:['class']});
updateThemeControl();
const bell = document.createElement('button');
bell.id = 'labNotificationBell';
bell.className = 'lab-bell secondary';
bell.type = 'button';
bell.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="notice-dot" aria-hidden="true" hidden></span>';
bell.setAttribute('aria-label', 'Lab notifications');
bell.onclick = () => openLabNotices();
document.querySelector('.top-actions').insertBefore(bell, $('#quickAdd'));
let initWithNotifications = init;
init = async () => {
  await initWithNotifications();
  const reconnect = () => {
    if (route === 'lab') { labWorkspace(); return; }
    startLab().catch(() => {
      if (labUser) $('#syncText').textContent = 'Shared calendar is unavailable. Open the lab dashboard to reconnect.';
    });
  };
  if (route !== 'lab') reconnect();
  checkBrowserReminders();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkBrowserReminders(); });
  window.addEventListener('online', reconnect);
  let noticeDay = dateIso(new Date());
  setInterval(() => {
    const day = dateIso(new Date());
    if (!document.hidden) checkBrowserReminders();
    if (day === noticeDay) return;
    noticeDay = day;
    refreshArchive();
    if (view.querySelector('[data-lab-notices]')) paintLab();
    else updateLabNotices();
  }, 60000);
  window.addEventListener('storage', event => {
    if (event.key === labNoticeKey()) updateLabNotices();
    if (event.key === 'academic-desk-personal-erased') location.reload();
  });
};
let deadlineGradientStyle=document.createElement('style');deadlineGradientStyle.textContent=`.deadline-gradient-legend{font-size:0.6875rem;color:var(--muted);margin:12px 8px 4px}.lab-overview-row.deadline-gradient-row{position:relative;border-left:5px solid hsl(var(--deadline-hue) 75% 42%);background:linear-gradient(90deg,hsl(var(--deadline-hue) 75% 50% / .16),transparent 80%);padding-left:12px;margin:4px 0}.lab-overview-row.deadline-gradient-row:hover,.lab-overview-row.deadline-gradient-row:focus-visible{background:linear-gradient(90deg,hsl(var(--deadline-hue) 75% 50% / .27),var(--soft))}.lab-overview-row.deadline-gradient-row .deadline{color:var(--text);font-weight:750}`;document.head.append(deadlineGradientStyle);
// Only explicit, pending submission dates count as submission deadlines.
function submissionDatesForLab(event){return (Array.isArray(event.deadlines)?event.deadlines:[]).filter(d=>/submission|application|extended abstract|special issue deadline/i.test(d.type||'')&&/^\d{4}-\d{2}-\d{2}$/.test(d.date||''))}
function openSharedDeadlineForm(event, original = null) {
  if (!canManageLabRecord(event)) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'lab-compose';
  dialog.setAttribute('aria-labelledby','sharedDeadlineTitle');
  dialog.innerHTML = '<form class="modal"><div class="modal-head"><h2 id="sharedDeadlineTitle">' + (original ? 'Edit deadline' : 'Add deadline') + '</h2></div>' +
    '<p>' + esc(event.title) + '</p><label>Deadline type<select name="type">' +
    types.map(type => '<option>' + esc(type) + '</option>').join('') +
    '</select></label><label>Due date<input name="date" type="date" required></label>' +
    '<label>Deadline status<select name="status"><option>Pending</option><option>Completed</option><option>Archived</option></select></label><p role="status"></p>' +
    '<div class="modal-footer"><button type="button" class="secondary" data-cancel>Cancel</button>' +
    (original ? '<button type="button" class="secondary danger" data-remove>Remove deadline</button>' : '') +
    '<button class="primary" type="submit">Save deadline</button></div></form>';
  const form = dialog.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  const feedback = form.querySelector('[role=status]');
  if (original) {
    if (!types.includes(original.type)) form.elements.type.add(new Option(original.type,original.type));
    form.elements.type.value=original.type;form.elements.date.value=original.date;
    form.elements.status.value=original.status || 'Pending';
  }
  form.querySelector('[data-cancel]').onclick = () => dialog.close();
  form.oninput = () => {if (!submit.disabled) feedback.textContent='';};
  dialog.addEventListener('cancel', e => { if (submit.disabled) e.preventDefault(); });
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  async function save(removing = false) {
    if (submit.disabled || (!removing && !form.reportValidity())) return;
    const replacement = {id:original?.id || id(),type:form.elements.type.value,date:form.elements.date.value,status:form.elements.status.value};
    const apply = source => {
      if (source.bin || !canManageLabRecord(source)) throw Error('This event is no longer available for editing.');
      const rows = mergeDeadlineRows(source.deadlines || []);
      const match = original && rows.find(row=>deadlineKey(row)===deadlineKey(original));
      if (original && (!match || match.status !== original.status)) throw Error('This deadline changed on another device. Reopen the event and try again.');
      const others = original ? rows.filter(row=>deadlineKey(row)!==deadlineKey(original)) : rows;
      if (!removing && others.some(row=>deadlineKey(row)===deadlineKey(replacement))) throw Error('This deadline type and date already exist. Edit the existing date instead.');
      return {deadlines:removing ? others : [...others,replacement],updatedAt:Date.now(),editRevision:(source.editRevision || 0)+1};
    };
    form.querySelectorAll('button').forEach(button=>button.disabled=true);
    feedback.textContent = navigator.onLine ? 'Saving deadline…' : 'Saved locally; waiting to sync. Keep this window open until confirmed.';
    try {
      const ref = labSdk.doc(labSdk.db,'labEvents',event.id);
      let changes;
      if (navigator.onLine) await labSdk.runTransaction(labSdk.db,async transaction=>{
        const snapshot=await transaction.get(ref);
        if (!snapshot.exists()) throw Error('This event is no longer available.');
        changes=apply({...snapshot.data(),id:event.id});transaction.update(ref,changes);
      });
      else {
        changes=apply(labState.events.find(item=>item.id===event.id) || event);
        await labSdk.updateDoc(ref,changes);
      }
      dialog.close();
      showSharedDetails(labState.events.find(item=>item.id===event.id) || {...event,...changes});
    } catch (error) {
      feedback.textContent = error.message || 'Could not save. Check your connection and retry. Your date is still here.';
    } finally { form.querySelectorAll('button').forEach(button=>button.disabled=false); }
  }
  form.onsubmit = e => {e.preventDefault();save();};
  form.querySelector('[data-remove]')?.addEventListener('click',()=>{
    if(confirm('Remove this deadline? The event and its other dates will remain.'))save(true);
  });
  document.body.append(dialog); dialog.showModal();
}
// The deadline tracker operates on this browser's personal events.
function deadlineStatusLabel(status) {
  return status === 'Completed' ? 'Marked complete' : status || 'Pending';
}

function deadlineLabel(deadline) {
  if (['Completed', 'Archived'].includes(deadline.status)) return deadlineStatusLabel(deadline.status);
  const remaining = days(deadline.date);
  if (remaining < 0) return 'Deadline passed';
  return remaining === 0 ? 'Today' : remaining + 'd';
}
function deadlineClass(d){return ['Completed','Archived'].includes(d.status)?'grey':urgency(d.date)||'green'}
deadlineItems=ds=>ds.length?`<div class="list">${ds.map(d=>{let dt=new Date(d.date+'T00:00:00'),label=deadlineLabel(d);return `<button class="item ${d.shared ? 'member-deadline-open' : 'deadline-open'}" data-event-id="${esc(d.event.id)}" style="text-align:left;background:transparent;width:100%"><div class="date-box">${dt.getDate()}<small>${dt.toLocaleString(undefined,{month:'short'}).toUpperCase()}</small></div><div><b>${esc(d.event.title)}</b><div class="muted">${esc(d.type)} · ${esc(d.event.type)}</div></div><span class="deadline ${deadlineClass(d)}">${label}</span></button>`}).join('')}</div>`:'<p class="empty">No matching deadlines.</p>';
const deadlineMetrics=[
  {key:'soon',label:'Due within 3 days',icon:'week',tone:'urgent'},
  {key:'week',label:'This week',icon:'week'},
  {key:'overdue',label:'Deadline passed',icon:'past',tone:'past'},
  {key:'all',label:'All pending deadlines',icon:'events-upcoming'},
  {key:'completed',label:'Marked complete',icon:'completed',tone:'neutral'},
];
const deadlineExtraFilters=[['today','Today'],['tomorrow','Tomorrow'],['next15','Next 15 days'],['month','This month'],['custom','Custom date range'],['archived','Archived']];
const deadlineViewLabels=new Map([...deadlineMetrics.map(({key,label})=>[key,label]),...deadlineExtraFilters]);
let deadlineViewOwner,deadlineRangeValues={start:'',end:''},deadlineMoreOpen=false,deadlineGuideOpen=false;
function deadlineWeekAhead(rows,now) {
  const periods=Array.from({length:7},(_,offset)=>{
    const date=calendarDateAt(now,offset);
    return {date,count:rows.filter(row=>row.date===dateIso(date)&&!['Completed','Archived'].includes(row.status)).length};
  });
  const max=Math.max(1,...periods.map(day=>day.count));
  return `<div class="deadline-week-ahead"><h3>Next 7 days</h3><p class="muted">Pending dates, including today.</p><ol>${periods.map(({date,count})=>`<li><time datetime="${dateIso(date)}" aria-label="${esc(fmt(dateIso(date)))}">${esc(date.toLocaleDateString(undefined,{weekday:'short'}))} ${date.getDate()}</time><span aria-hidden="true" class="workflow-track"><span style="--bar-size:${100*count/max}%"></span></span><strong>${count}<span class="sr-only"> ${count===1?'deadline':'deadlines'}</span></strong></li>`).join('')}</ol></div>`;
}
deadlineList=()=>{
  const owner=workspaceViewKey('deadlines');
  if(deadlineViewOwner!==owner){
    const saved=readWorkspaceView('deadlines');deadlineViewOwner=owner;
    if(deadlineQuickFilter==='all'&&!deadlineTypeFilter&&deadlineViewLabels.has(saved.filter))deadlineQuickFilter=saved.filter;
    deadlineRangeValues={start:validDate(saved.start)?saved.start:'',end:validDate(saved.end)?saved.end:''};
  }
  const oldMore=$('#deadlineMore'),oldGuide=$('#deadlineGuide');
  if(oldMore)deadlineMoreOpen=oldMore.open;if(oldGuide)deadlineGuideOpen=oldGuide.open;
  const now=new Date(),weekEnd=dateIso(calendarDateAt(now,6-now.getDay()));
  const records=memberDeadlines();
  const byType=()=>records.filter(d=>!deadlineTypeFilter||(deadlineTypeFilter==='submission'?submissionDeadline(d):deadlineTypeFilter==='paper'?/paper|Journal/i.test(d.type):d.type===deadlineTypeFilter));
  const matches=(d,filter)=>{
    const n=days(d.date),{start,end}=deadlineRangeValues;
    if(filter==='completed')return d.status==='Completed';
    if(filter==='archived')return d.status==='Archived';
    if(['Completed','Archived'].includes(d.status))return false;
    if(filter==='today')return n===0;
    if(filter==='tomorrow')return n===1;
    if(filter==='soon')return n>=0&&n<=3;
    if(filter==='week')return n>=0&&d.date<=weekEnd;
    if(filter==='next15')return n>=0&&n<=15;
    if(filter==='month')return n>=0&&d.date.slice(0,7)===dateIso(now).slice(0,7);
    if(filter==='overdue')return n<0;
    if(filter==='custom')return (!start||d.date>=start)&&(!end||d.date<=end);
    return true;
  };
  view.innerHTML=`<div class="workflow-screen deadline-screen"><div class="workflow-metrics" role="group" aria-label="Key deadline views">${deadlineMetrics.map(metric=>workflowMetric({...metric,count:0},'data-filter')).join('')}</div>
    <div class="workflow-tools">
      <details id="deadlineMore" class="workflow-disclosure" ${deadlineMoreOpen||deadlineExtraFilters.some(([key])=>key===deadlineQuickFilter)?'open':''}><summary>Date filters &amp; saved view</summary>
        <div class="workflow-disclosure-content"><div class="workflow-controls" role="group" aria-label="More deadline views">${deadlineExtraFilters.map(([key,label])=>`<button type="button" class="secondary" data-filter="${key}" aria-pressed="false">${label}</button>`).join('')}</div>
        <div id="deadlineRange" class="workflow-controls" hidden><label>From<input id="rangeStart" type="date" value="${deadlineRangeValues.start}"></label><label>To<input id="rangeEnd" type="date" value="${deadlineRangeValues.end}"></label></div>
        <button type="button" class="secondary" id="saveDeadlineView">Save as default view</button><p class="muted" id="deadlineSaveFeedback" role="status">Your default is saved on this device.</p></div></details>
      <details id="deadlineGuide" class="workflow-disclosure" ${deadlineGuideOpen?'open':''}><summary>Week ahead &amp; colour key</summary><div class="workflow-disclosure-content" id="deadlineGuideContent"></div></details>
    </div>
    <section class="panel workflow-list-panel" aria-labelledby="personalDeadlineTitle"><div class="section-head workflow-section-head">
      <div><h2 id="personalDeadlineTitle">${workspaceHeading('events-upcoming','Personal deadline tracker')}</h2><p id="deadlineViewContext" class="muted workflow-context"></p></div>
      <div class="row-actions"><span id="deadlineCount" class="workspace-count" role="status" aria-atomic="true"></span><button type="button" class="secondary" id="exportDeadlines">Export CSV</button></div></div>
      ${deadlineTypeFilter?'<button class="secondary" id="clearDeadlineType">Clear type filter</button>':''}<div id="deadlineResults"></div></section></div>`;
  const draw=()=>{
    const typed=byType(),invalidRange=deadlineQuickFilter==='custom'&&deadlineRangeValues.start&&deadlineRangeValues.end&&deadlineRangeValues.start>deadlineRangeValues.end;
    const rows=invalidRange?[]:typed.filter(d=>matches(d,deadlineQuickFilter));
    view.querySelectorAll('[data-filter]').forEach(button=>{
      setWorkflowSelection(button,button.dataset.filter===deadlineQuickFilter);
      const count=button.querySelector('strong');if(count)count.textContent=typed.filter(row=>matches(row,button.dataset.filter)).length;
    });
    $('#deadlineRange').hidden=deadlineQuickFilter!=='custom';
    const next=rows.find(row=>days(row.date)>=0&&!['Completed','Archived'].includes(row.status));
    const type=deadlineTypeFilter==='submission'?'Submission deadlines':deadlineTypeFilter==='paper'?'Paper and journal deadlines':deadlineTypeFilter;
    $('#deadlineViewContext').textContent=[deadlineViewLabels.get(deadlineQuickFilter),type,next?'Next: '+fmt(next.date):''].filter(Boolean).join(' · ');
    $('#deadlineCount').textContent=itemCount(rows.length,'deadline');
    $('#exportDeadlines').disabled = !rows.length;
    $('#exportDeadlines').onclick = () => exportDeadlines(rows);
    $('#deadlineResults').innerHTML=invalidRange?'<p class="empty" role="status">Choose a start date on or before the end date.</p>':deadlineItems(rows);
    $('#deadlineGuideContent').innerHTML=deadlineWeekAhead(typed,now)+deadlineColourList();
  };
  view.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{deadlineQuickFilter=button.dataset.filter;draw();});
  $('#rangeStart').onchange=event=>{deadlineRangeValues.start=event.target.value;draw();};
  $('#rangeEnd').onchange=event=>{deadlineRangeValues.end=event.target.value;draw();};
  $('#saveDeadlineView').onclick=()=>{
    const {start,end}=deadlineRangeValues;
    if(deadlineQuickFilter==='custom'&&start&&end&&start>end){$('#deadlineSaveFeedback').textContent='Correct the date range before saving.';return;}
    const saved=saveWorkspaceView('deadlines',{filter:deadlineQuickFilter,...deadlineRangeValues});$('#deadlineSaveFeedback').textContent=saved?'Saved as your default on this device.':'This browser could not save the default view.';
  };
  $('#clearDeadlineType')?.addEventListener('click',event=>{deadlineTypeFilter='';event.target.remove();draw();view.querySelector('[data-filter="'+deadlineQuickFilter+'"]')?.focus();});
  draw();
};
let calendarMode = 'month';
let calendarCursor = new Date(today);
let calendarSort = 'date';
let calendarContributor = 'all';
let refreshCalendarEntries;
const calendarSorts = [
  ['date','Calendar date'], ['contributor','Contributor A–Z'],
  ['added-new','Date added: newest first'], ['added-old','Date added: oldest first'],
  ['due-early','Due date: earliest first'], ['due-late','Due date: latest first'], ['title','Title A–Z'],
];

function calendarContributorOptions() {
  const options = [['all',events.length ? 'Personal and shared events' : 'Shared lab events']];
  if (events.length) options.push(['personal','My personal events']);
  if (!labUnsubscribers.length) return options;
  const members = new Map(labState.members.map(member => [member.id, member.displayName || 'Lab member']));
  labState.events.forEach(event => {
    if (event.authorId && !members.has(event.authorId)) members.set(event.authorId, event.authorName || 'Lab member');
  });
  options.push(['admin','Administrator'], ['members','Other lab members']);
  return options.concat([...members].sort((a,b) => a[1].localeCompare(b[1])).map(([uid, name]) => ['member:' + uid, name]));
}

function calendarContributorMatches(event, shared) {
  if (calendarContributor === 'all') return true;
  if (calendarContributor === 'personal') return !shared;
  if (!shared) return false;
  if (calendarContributor === 'admin') return Boolean(labState.adminId && event.authorId === labState.adminId);
  if (calendarContributor === 'members') return event.authorId !== labState.adminId;
  return calendarContributor === 'member:' + event.authorId;
}

function compareCalendarEntries(a, b) {
  let order = 0;
  if (calendarSort === 'contributor') order = a.author.localeCompare(b.author);
  if (calendarSort === 'title') order = a.title.localeCompare(b.title);
  if (calendarSort === 'added-new') order = b.addedAt - a.addedAt;
  if (calendarSort === 'added-old') order = (a.addedAt || Infinity) - (b.addedAt || Infinity);
  if (calendarSort.startsWith('due-')) {
    const group = Number(Boolean(b.deadline)) - Number(Boolean(a.deadline));
    order = group || (a.deadline && b.deadline ? a.date.localeCompare(b.date) * (calendarSort === 'due-late' ? -1 : 1) : 0);
  }
  return order || a.date.localeCompare(b.date) || a.label.localeCompare(b.label);
}

function calendarEntriesByDate() {
  const dates = new Map();
  const add = (date, entry) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    if (!dates.has(date)) dates.set(date, []);
    dates.get(date).push({...entry, date});
  };
  for (const [records, shared] of [[events, false], [labState.events, true]]) {
    for (const event of records) {
      if (!calendarContributorMatches(event, shared)) continue;
      const author = shared ? labState.members.find(member => member.id === event.authorId)?.displayName || event.authorName || 'Lab member' : 'Personal';
      const addedAt = recordedTime(event.sourcePersonalId ? event.sourceCreatedAt || event.createdAt : event.createdAt);
      const title = String(event.title || event.text || 'Untitled event');
      const common = {event, shared, author, addedAt, title};
      add(event.startDate || (shared && !event.sourcePersonalId ? event.date : ''), {...common, label:title, kind:'event', tone:'event'});
      for (const row of event.deadlines || []) {
        const statusColor = deadlineClass(row);
        const tone = {grey:'finished', past:'past', red:'urgent'}[statusColor] || 'deadline';
        add(row.date, {...common, label:title + ' · ' + (row.type || 'Deadline'), kind:'deadline',
          tone, deadline:row});
      }
    }
  }
  dates.forEach(entries => entries.sort(compareCalendarEntries));
  return dates;
}

const calendarLegendItems = [
  ['event', 'Blue · Events'],
  ['past', 'Purple · Deadline passed'],
  ['urgent', 'Red · ≤3 days'],
  ['deadline', 'Pink · >3 days'],
  ['finished', 'Grey · Completed / archived'],
  ['today', 'Outline · Today'],
];

function calendarLegend() {
  return '<ul class="calendar-legend" aria-label="Calendar legend">' +
    calendarLegendItems.map(([tone, label]) =>
      '<li><span class="calendar-swatch" data-tone="' + tone + '" aria-hidden="true"></span>' + label + '</li>'
    ).join('') + '</ul>';
}

function calendarDateAt(date, offset) {
  const result = new Date(date);
  result.setDate(result.getDate() + offset);
  return result;
}

function calendarYearMarkup(year, currentDate, dates) {
  const weekdays = ['S','M','T','W','T','F','S'].map(day => '<small>' + day + '</small>').join('');
  return '<div class="year-calendar">' + Array.from({length: 12}, (_, monthIndex) => {
    const first = new Date(year, monthIndex, 1);
    const count = new Date(year, monthIndex + 1, 0).getDate();
    const monthName = first.toLocaleString(undefined, {month: 'long'});
    const cells = Array.from({length: count}, (_, index) => {
      const iso = dateIso(calendarDateAt(first, index));
      const entries = dates.get(iso) || [];
      const tones = [...new Set(entries.map(entry => entry.tone))];
      const description = entries.map(entry => entry.label +
        (entry.tone === 'finished' ? ' (' + deadlineStatusLabel(entry.deadline.status) + ')' : '')).join('; ');
      const markers = tones.map(tone => '<span class="calendar-swatch" data-tone="' + tone + '"></span>');
      return '<button class="year-day' + (iso === currentDate ? ' calendar-is-today' : '') +
        '" tabindex="' + (index === 0 ? '0' : '-1') + '" data-year-date="' + iso + '" aria-label="' + esc(fmt(iso) + (description ? ': ' + description : '')) + '">' +
        (index + 1) + '<span class="year-day-markers" aria-hidden="true">' + markers.join('') + '</span></button>';
    }).join('');
    return '<section class="panel"><h2>' + esc(monthName) + '</h2><div class="year-days">' +
      weekdays + '<span></span>'.repeat(first.getDay()) + cells + '</div></section>';
  }).join('') + '</div>';
}

function calendarEntryMarkup(entry, showAuthor = false) {
  const description = entry.tone === 'event' ? 'Event: ' : entry.tone === 'finished' ? deadlineStatusLabel(entry.deadline.status) + ': ' : 'Deadline: ';
  const label = esc(description + entry.label + ' · ' + entry.author);
  return '<button type="button" class="cal-event" data-tone="' + entry.tone +
    '" data-calendar-event="' + esc(entry.event.id) + '" data-shared="' + entry.shared + '" data-kind="' + entry.kind +
    '" data-deadline-id="' + esc(entry.deadline?.id || '') + '" draggable="' + !entry.shared + '" aria-label="' + label +
    '" title="' + label + '">' + esc(entry.label) + (showAuthor ? '<small>' + esc(entry.author) + '</small>' : '') + '</button>';
}

function calendarAgendaMarkup(first, count, dates) {
  const start = dateIso(first);
  const end = dateIso(calendarDateAt(first, count - 1));
  const rows = [...dates].filter(([date]) => date >= start && date <= end)
    .flatMap(([, entries]) => entries).sort(compareCalendarEntries);
  return '<section class="panel calendar-panel"><div class="calendar-agenda">' +
    (rows.map(entry => '<div class="cal-day calendar-agenda-row" data-date="' + entry.date +
      '"><button type="button" class="calendar-date-button" aria-label="Add event on ' + entry.date + '">' +
      esc(fmt(entry.date)) + '</button>' + calendarEntryMarkup(entry, true) + '</div>').join('') ||
      '<p class="muted">No matching events or deadlines in this period.</p>') + '</div></section>';
}

function calendarPeriodMarkup(cursor, first, count, currentDate, dates) {
  const grid = ['month', 'week'].includes(calendarMode);
  const headings = grid ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
    .map(day => '<div class="cal-label">' + day + '</div>').join('') : '';
  const cells = Array.from({length: count}, (_, index) => {
    const date = calendarDateAt(first, index);
    const iso = dateIso(date);
    const entries = dates.get(iso) || [];
    const day = calendarMode === 'month' ? String(date.getDate())
      : date.toLocaleDateString(undefined, {weekday:'short',day:'numeric',month:'short'});
    const otherMonth = calendarMode === 'month' && date.getMonth() !== cursor.getMonth();
    const classes = ['cal-day', otherMonth ? 'muted' : '', iso === currentDate ? 'calendar-is-today' : ''];
    const items = entries.map(entry => calendarEntryMarkup(entry, !grid)).join('');
    return '<div class="' + classes.join(' ') + '" data-date="' + iso + '">' +
      '<button type="button" class="calendar-date-button" aria-label="Select date ' + iso + '" aria-pressed="' + (calendarSelectedDate === iso) + '">' +
      esc(day) + '</button>' + items + '</div>';
  }).join('');
  return '<section class="panel calendar-panel"><div class="' + (grid ? 'calendar' : 'calendar-single') + '">' + headings + cells + '</div></section>';
}

let calendarSelectedDate = '';
function showCalendarDay(iso) {
  calendarSelectedDate = iso;
  const panel = $('#calendarDayDetails');
  if (!panel) return;
  const entries = calendarEntriesByDate().get(iso) || [];
  const eventCount=new Set(entries.map(entry=>entry.event.id)).size,deadlineCount=entries.filter(entry=>entry.kind==='deadline').length;
  panel.innerHTML = '<div class="section-head"><div><h2 tabindex="-1">' + workspaceHeading('events-upcoming',fmt(iso)) +
    '</h2><p class="calendar-day-count muted">' + eventCount + (eventCount===1?' event':' events')+' · ' + deadlineCount + (deadlineCount===1?' deadline':' deadlines')+'</p></div>' +
    '<button class="primary" id="addSelectedCalendarDate">+ Add event</button></div>' +
    (entries.map(entry => calendarEntryMarkup(entry,true)).join('') || '<p class="muted">No events on this date.</p>');
  $('#addSelectedCalendarDate').onclick = () => openEvent({startDate:iso});
  panel.querySelectorAll('[data-calendar-event]').forEach(button => button.onclick = () => {
    const shared = button.dataset.shared === 'true';
    const record = (shared ? labState.events : events).find(item => item.id === button.dataset.calendarEvent);
    if (record) (shared ? showSharedDetails : detail)(record);
  });
  view.querySelectorAll('.cal-day[data-date]').forEach(cell => {
    cell.classList.toggle('calendar-selected-date',cell.dataset.date === iso);
    cell.querySelector('.calendar-date-button')?.setAttribute('aria-pressed',String(cell.dataset.date === iso));
  });
}

function calendar(keepSortOpen = false) {
  const cursor = new Date(calendarCursor);
  const currentDate = dateIso(new Date());
  const year = cursor.getFullYear();
  const monthIndex = cursor.getMonth();
  const yearView = calendarMode === 'year';
  let first = cursor;
  let count = 1;
  let title = fmt(dateIso(cursor));
  if (calendarMode === 'month') {
    const monthStart = new Date(year, monthIndex, 1);
    first = calendarDateAt(monthStart, -monthStart.getDay());
    count = 42;
    title = cursor.toLocaleString(undefined, {month:'long',year:'numeric'});
  } else if (calendarMode === 'week') {
    first = calendarDateAt(cursor, -cursor.getDay());
    count = 7;
    title = 'Week of ' + fmt(dateIso(first));
  } else if (calendarMode === 'agenda') {
    count = 30;
    title = '30 days from ' + fmt(dateIso(first));
  } else if (yearView) {
    title = String(year);
  }

  const modes = [['month','Month'],['week','Week'],['day','Day'],['agenda','Agenda'],['year','Year']];
  const optionsMarkup = (options, selected) => options.map(([key,label]) =>
    '<option value="' + esc(key) + '"' + (key === selected ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
  const criteriaActive = calendarSort !== 'date' || calendarContributor !== 'all';
  view.innerHTML = '<div class="calendar-controls">' +
    '<div class="calendar-navigation"><button class="secondary" id="calPrev" aria-label="Previous period">‹</button>' +
    '<strong class="calendar-period-title" aria-live="polite">' + workspaceHeading('events-upcoming',title) + '</strong>' +
    '<button class="secondary" id="calNext" aria-label="Next period">›</button>' +
    '<button class="secondary" id="calToday">Today</button>' +
    '<label class="calendar-jump">Go to date<input id="calendarJumpDate" type="date" value="' + dateIso(cursor) + '"></label></div>' +
    '<div class="calendar-actions"><label class="calendar-view-label">View<select id="calendarView">' +
    optionsMarkup(modes, calendarMode) +
    '</select></label><button class="primary" id="calendarAdd">+ Add event</button>' +
    '<details class="calendar-tools calendar-order"' + (keepSortOpen ? ' open' : '') + '><summary class="secondary">Sort &amp; filter' + (criteriaActive ? ' · On' : '') + '</summary>' +
    '<div class="panel calendar-tools-menu"><label>Added by<select id="calendarContributor"></select></label>' +
    '<label>Sort by<select id="calendarSort">' + optionsMarkup(calendarSorts, calendarSort) + '</select></label>' +
    '<p class="muted">Agenda sorts the selected 30 days. Grid views sort entries within each day.</p></div></details>' +
    '<details class="calendar-tools"><summary class="secondary">More actions</summary>' +
    '<div class="panel calendar-tools-menu"><button class="secondary" id="importIcs">Import calendar (.ics)</button>' +
    '<button class="secondary" id="exportIcs">Export calendar (.ics)</button>' +
    '<button class="secondary" id="exportCalendarCsv">Export calendar view (CSV)</button>' +
    '<button class="secondary" id="scanCalendar">Scan image</button>' +
    '<button class="secondary" id="calendarGemini" hidden>Gemini key</button>' +
    '</div></details></div><p class="calendar-scope-context muted" id="calendarScopeContext" role="status" aria-atomic="true"></p></div>' + calendarLegend() + '<div id="calendarContent"></div><section class="panel calendar-day-details" id="calendarDayDetails" aria-live="polite"></section>';

  const redraw = focusId => { render(); if (focusId) $(focusId)?.focus(); };
  const shift = (offset, focusId) => {
    if (yearView) calendarCursor = new Date(year + offset, 0, 1);
    else if (calendarMode === 'month') calendarCursor = new Date(year, monthIndex + offset, 1);
    else calendarCursor = calendarDateAt(cursor, offset * (calendarMode === 'week' ? 7 : calendarMode === 'agenda' ? 30 : 1));
    redraw(focusId);
  };
  $('#calendarJumpDate').onchange = event => {
    if (!validDate(event.target.value)) return;
    calendarSelectedDate = event.target.value;
    calendarCursor = new Date(calendarSelectedDate + 'T00:00:00');
    redraw('#calendarJumpDate');
  };
  $('#calPrev').onclick = () => shift(-1, '#calPrev');
  $('#calNext').onclick = () => shift(1, '#calNext');
  $('#calToday').onclick = () => { calendarCursor = new Date(); redraw('#calToday'); };
  $('#calendarView').onchange = event => { calendarMode = event.target.value; redraw('#calendarView'); };
  $('#calendarContributor').onchange = event => { calendarContributor = event.target.value; calendar(true); $('#calendarContributor').focus(); };
  $('#calendarSort').onchange = event => {
    calendarSort = event.target.value;
    if (calendarSort !== 'date') calendarMode = 'agenda';
    calendar(true);
    $('#calendarSort').focus();
  };
  $('#calendarAdd').onclick = () => openEvent({startDate: dateIso(cursor)});
  $('#importIcs').onclick = importIcs;
  $('#exportIcs').onclick = exportIcs;
  $('#exportCalendarCsv').onclick = () => {
    const start = dateIso(yearView ? new Date(year,0,1) : first);
    const end = dateIso(yearView ? new Date(year+1,0,1) : calendarDateAt(first,count));
    const rows = [...calendarEntriesByDate()].filter(([date])=>date>=start && date<end)
      .sort(([left],[right])=>left.localeCompare(right)).flatMap(([,entries])=>entries);
    exportCsv('calendar-view',['Title','Date','Kind','Deadline type','Status','Added by','Visibility'],
      rows.map(entry=>[entry.title,entry.date,entry.kind,entry.deadline?.type,entry.deadline?.status,entry.author,entry.shared?'Shared with lab':'Personal']));
  };
  setupCalendarScan();
  const menus = [...view.querySelectorAll('.calendar-tools')];
  for (const menu of menus) {
    menu.addEventListener('toggle', () => { if (menu.open) menus.filter(other => other !== menu).forEach(other => other.open = false); });
    menu.addEventListener('click', event => { if (event.target.closest('button')) menu.open = false; });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.open) {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
  }
  refreshCalendarEntries = () => preserveUiFocus(view,() => {
    const contributors = $('#calendarContributor');
    const options = calendarContributorOptions();
    if (!options.some(([key]) => key === calendarContributor)) calendarContributor = 'all';
    const markup = optionsMarkup(options, calendarContributor);
    if (contributors.dataset.options !== markup) {
      contributors.innerHTML = markup;
      contributors.dataset.options = markup;
    }
    const entries = calendarEntriesByDate();
    const scopeStart=yearView?year+'-01-01':calendarMode==='month'?dateIso(new Date(year,monthIndex,1)):dateIso(first);
    const scopeEnd=yearView?year+'-12-31':calendarMode==='month'?dateIso(new Date(year,monthIndex+1,0)):dateIso(calendarDateAt(first,count-1));
    const scopeRows=[...entries].filter(([date])=>date>=scopeStart&&date<=scopeEnd).flatMap(([,items])=>items);
    const eventCount=new Set(scopeRows.map(item=>(item.shared?'shared:':'personal:')+item.event.id)).size;
    const deadlineCount=scopeRows.filter(item=>item.kind==='deadline').length;
    $('#calendarScopeContext').textContent=eventCount+(eventCount===1?' event':' events')+' · '+deadlineCount+(deadlineCount===1?' deadline':' deadlines')+(calendarContributor!=='all'?' · Added by '+(options.find(([key])=>key===calendarContributor)?.[1]||'selected member'):'');
    $('#calendarContent').innerHTML = yearView ? calendarYearMarkup(year, currentDate, entries)
      : calendarMode === 'agenda' ? calendarAgendaMarkup(first, count, entries)
      : calendarPeriodMarkup(cursor, first, count, currentDate, entries);
    if (yearView) {
      view.querySelectorAll('.year-days').forEach(month => {
        month.onkeydown = event => {
          const buttons = [...month.querySelectorAll('[data-year-date]')];
          const index = buttons.indexOf(document.activeElement);
          if (index < 0) return;
          const offsets = {ArrowRight:1,ArrowLeft:-1,ArrowDown:7,ArrowUp:-7};
          const target = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
            event.key in offsets ? Math.max(0,Math.min(buttons.length-1,index+offsets[event.key])) : -1;
          if (target < 0) return;
          event.preventDefault();
          buttons.forEach((button,i) => button.tabIndex = i === target ? 0 : -1);
          buttons[target].focus();
        };
      });
      view.querySelectorAll('[data-year-date]').forEach(button => button.onclick = () => {
        calendarCursor = new Date(button.dataset.yearDate + 'T00:00:00');
        calendarMode = 'day';
        redraw('#calendarView');
      });
    } else bindCalendarEntries();
    showCalendarDay(calendarSelectedDate || dateIso(cursor));
  });
  refreshCalendarEntries();
}

function bindCalendarEntries() {
  view.querySelectorAll('[data-calendar-event]').forEach(button => {
    button.onclick = event => {
      event.stopPropagation();
      const shared = button.dataset.shared === 'true';
      const record = (shared ? labState.events : events).find(item => item.id === button.dataset.calendarEvent);
      if (record) (shared ? showSharedDetails : detail)(record);
    };
    if (button.dataset.shared === 'true') return;
    button.ondragstart = event => {
      event.dataTransfer.setData('text/plain', JSON.stringify({
        id: button.dataset.calendarEvent, kind: button.dataset.kind, deadlineId: button.dataset.deadlineId,
      }));
      event.dataTransfer.effectAllowed = 'move';
    };
  });
  view.querySelectorAll('.cal-day[data-date]').forEach(cell => {
    cell.onclick = event => {
      if (event.target.closest('[data-calendar-event]')) return;
      showCalendarDay(cell.dataset.date);
      if (event.target.closest('.calendar-date-button')) $('#calendarDayDetails h2').focus();
    };
    cell.ondragover = event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; };
    cell.ondrop = event => {
      event.preventDefault();
      let payload;
      try { payload = JSON.parse(event.dataTransfer.getData('text/plain')); }
      catch { return; }
      if (payload) rescheduleCalendarEntry(payload, cell.dataset.date);
    };
  });
}

async function rescheduleCalendarEntry(payload, target) {
  const original = events.find(event => event.id === payload.id);
  if (!original) return;
  const event = structuredClone(original);
  if (payload.kind === 'deadline') {
    const deadline = (event.deadlines || []).find(date => date.id === payload.deadlineId);
    if (!deadline) return;
    deadline.date = target;
  } else if (payload.kind === 'event') {
    if (event.endDate && event.startDate) {
      const offset = Date.parse(target + 'T00:00:00Z') - Date.parse(event.startDate + 'T00:00:00Z');
      const end = new Date(Date.parse(event.endDate + 'T00:00:00Z') + offset);
      if (Number.isFinite(end.getTime())) event.endDate = end.toISOString().slice(0, 10);
    }
    event.startDate = target;
  } else return;
  event.updatedAt = Date.now();
  try {
    await put('events', event);
    events = events.map(record => record.id === event.id ? event : record);
    scheduleCloudSync();
    render();
  } catch (error) {
    alert('Could not save the new date: ' + error.message);
  }
}
let calendarUpgradeStyle=document.createElement('style');calendarUpgradeStyle.textContent=`.deadline.grey{color:#808994}.deadline.green{color:var(--green)}.filter-btn.selected{background:var(--primary);color:white}.calendar-single,.calendar-agenda{display:grid;gap:8px}.calendar-single .cal-day,.calendar-agenda .cal-day{min-height:100px}.calendar-agenda .cal-event,.calendar-single .cal-event{max-height:none;display:block;font-size:0.8125rem}.cal-day:focus-visible{outline:2px solid var(--primary)}.cal-event[draggable=true]{cursor:grab}[hidden]{display:none!important}`;document.head.append(calendarUpgradeStyle);
let countdownColourStyle=document.createElement('style');countdownColourStyle.textContent=`.lab-overview-row.deadline-gradient-row .deadline.countdown-red{color:#b42332}.lab-overview-row.deadline-gradient-row .deadline.countdown-orange{color:#a14a00}.lab-overview-row.deadline-gradient-row .deadline.countdown-yellow{color:#806200}.lab-overview-row.deadline-gradient-row .deadline.countdown-green{color:#08712f}.lab-overview-row.deadline-gradient-row .deadline.countdown-grey{color:#626b78}body.dark .lab-overview-row.deadline-gradient-row .deadline.countdown-red{color:#ff9eaa}body.dark .lab-overview-row.deadline-gradient-row .deadline.countdown-orange{color:#ffc07c}body.dark .lab-overview-row.deadline-gradient-row .deadline.countdown-yellow{color:#f6da77}body.dark .lab-overview-row.deadline-gradient-row .deadline.countdown-green{color:#87e9ac}body.dark .lab-overview-row.deadline-gradient-row .deadline.countdown-grey{color:#bec7d4}`;document.head.append(countdownColourStyle);
let mobileLayoutStyle=document.createElement('style');mobileLayoutStyle.textContent=`.app-shell>main,.view,.panel,.card,.topbar>div{min-width:0}.app-shell{grid-template-columns:250px minmax(0,1fr)}.view{width:100%}.detail-grid>div{overflow-wrap:anywhere}.modal-footer,.pipeline-row{flex-wrap:wrap}.item>div{min-width:0;overflow-wrap:anywhere}@media(max-width:850px){.app-shell{grid-template-columns:minmax(0,1fr)}.topbar{display:grid;grid-template-columns:32px minmax(0,1fr);gap:10px;padding:12px}.topbar .top-actions{grid-column:1/-1;display:flex;width:100%;min-width:0;flex-wrap:wrap;justify-content:flex-start}.topbar .lab-hero{flex:1 1 100%;width:100%;max-width:100%;justify-content:space-between;flex-wrap:wrap}.topbar .lab-hero>div:first-child{min-width:0}.topbar .lab-name{min-width:0!important;width:auto;flex:0 1 190px}.topbar .lab-name input{display:block;width:80px;min-width:0;font-size:1rem}.topbar .lab-name button{flex-shrink:0}.topbar h1{font-size:1.125rem;overflow-wrap:anywhere}.view{padding:12px}.panel{padding:12px}.section-head{flex-wrap:wrap}.sidebar.open{width:min(300px,85vw);inset:0 auto 0 0;overflow-y:auto;box-shadow:8px 0 30px #0004}.lab-member{grid-template-columns:14px minmax(0,1fr) auto}.lab-member input{min-width:0}.toolbar>*{max-width:100%}.toolbar input,.toolbar select{min-width:0}.table-wrap{max-width:100%;overflow-x:auto}.table{min-width:600px}.lab-overview-text{min-width:0}.lab-overview-row .deadline{font-size:0.75rem}.modal{padding:14px}.modal-footer{justify-content:flex-start}.modal-footer>*{max-width:100%}input,select,textarea{font-size:1rem}.deadline-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.pipeline-row>div{min-width:0;overflow-wrap:anywhere}.pipeline-row select{width:100%}}@media(max-width:400px){.stat{padding:10px}.lab-name{flex-wrap:wrap}.topbar .lab-name{flex-basis:150px}.lab-overview-row{gap:6px;padding-left:8px}.calendar{gap:3px}.cal-day{padding:3px}.cal-event{padding:2px;font-size:0.5625rem}.year-calendar .panel{padding:10px}}`;document.head.append(mobileLayoutStyle);
let bindWithMobileDrawer=bind;bind=()=>{bindWithMobileDrawer();let sidebar=$('.sidebar'),menu=$('#menuButton'),close=document.createElement('button'),backdrop=document.createElement('button');sidebar.id='mobileNavigation';menu.setAttribute('aria-controls',sidebar.id);menu.setAttribute('aria-expanded','false');close.type='button';close.className='drawer-close';close.textContent='Close menu ×';close.setAttribute('aria-label','Close navigation');sidebar.prepend(close);backdrop.type='button';backdrop.className='drawer-backdrop';backdrop.setAttribute('aria-label','Close navigation');backdrop.hidden=true;document.body.append(backdrop);let setOpen=(open,restoreFocus=true)=>{sidebar.classList.toggle('open',open);backdrop.hidden=!open;menu.setAttribute('aria-expanded',String(open));if(open)close.focus();else if(restoreFocus)menu.focus()};menu.onclick=()=>setOpen(!sidebar.classList.contains('open'));close.onclick=backdrop.onclick=()=>setOpen(false);sidebar.addEventListener('click',event=>{if(event.target.closest('a'))setOpen(false)});document.addEventListener('keydown',event=>{if(!sidebar.classList.contains('open'))return;if(event.key==='Escape'){event.preventDefault();setOpen(false)}if(event.key==='Tab'){let controls=[...sidebar.querySelectorAll('a,button,input,select,textarea')].filter(x=>!x.disabled&&x.getClientRects().length),first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}});window.addEventListener('hashchange',()=>setOpen(false,false));window.matchMedia('(max-width:850px)').addEventListener('change',()=>setOpen(false,false))};
let drawerStyle=document.createElement('style');drawerStyle.textContent='.drawer-close,.drawer-backdrop{display:none}@media(max-width:850px){.drawer-close{display:block;align-self:flex-end;background:#ffffff20;color:white;padding:10px 12px;border-radius:7px;margin-bottom:14px}.drawer-backdrop:not([hidden]){display:block;position:fixed;inset:0;background:#10204788;z-index:9}.sidebar.open{z-index:10}}';document.head.append(drawerStyle);
$('#quickAdd').textContent='+ Add personal event';
const reminderIntervals = new Set([30, 15, 7, 3, 1, 0]);
function calendarReminderDue(date) {
  return reminderIntervals.has(days(date));
}

const renderPersonalReminders = notifications;
notifications = () => {
  if (!events.length) { view.innerHTML = '<section class="panel"><p>Add a personal event to enable personal reminders.</p></section>'; return; }
  renderPersonalReminders();
  const rows = duePersonalReminders();
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.style.marginTop = '16px';
  panel.innerHTML = '<h2>Personal calendar reminders due today</h2>' + deadlineItems(rows);
  view.append(panel);
};
function duePersonalReminders() {
  const rows = deadlines().filter(d =>
    !['Completed', 'Archived'].includes(d.status) && calendarReminderDue(d.date)
  );
  for (const event of events) {
    if (event.startDate && calendarReminderDue(event.startDate) &&
        !rows.some(row => row.event.id === event.id && row.date === event.startDate && row.type === 'Conference date')) {
      rows.push({ event, date: event.startDate, type: 'Event start' });
    }
  }
  return rows;
}

const renderLabProfile = paintLab;
paintLab = () => {
  renderLabProfile();
  if (route !== 'lab' || !labUser) return;
  const hero = $('.topbar .lab-hero');
  if (!hero) return;

  const profile = document.createElement('details');
  profile.className = 'compact-profile';
  const avatar = document.createElement('summary');
  const name = labState.members.find(member => member.id === currentMemberId())?.displayName || 'Guest';
  const photoKey = 'academic-desk-avatar-' + currentMemberId();
  avatar.textContent = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  avatar.setAttribute('aria-label', 'Profile for ' + name);
  const showPhoto = source => {
    const image = document.createElement('img');
    image.src = source;
    image.alt = '';
    avatar.replaceChildren(image);
  };
  const savedPhoto = localStorage.getItem(photoKey);
  if (savedPhoto) showPhoto(savedPhoto);
  hero.before(profile);
  profile.append(avatar, hero);
  const photo = document.createElement('input');
  photo.type = 'file';
  photo.accept = 'image/png,image/jpeg,image/webp';
  const photoLabel = document.createElement('label');
  photoLabel.textContent = 'Profile photo on this device';
  photoLabel.append(photo);
  hero.append(photoLabel);
  photo.onchange = () => {
    const file = photo.files[0];
    if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 512000) {
      alert('Choose a PNG, JPEG or WebP photo smaller than 500 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        localStorage.setItem(photoKey, reader.result);
        showPhoto(reader.result);
      } catch { alert('This browser could not save the profile photo.'); }
    };
    reader.readAsDataURL(file);
  };

  const shared = sharedCalendarReminders();
  const panel = $('#addLabReminder')?.closest('.lab-panel');
  if (panel && shared.length) {
    panel.insertAdjacentHTML('beforeend', '<h3>Shared calendar reminders due today</h3>' +
      shared.map(d => `<p class="lab-item">Automatic · ${esc(d.title)} · ${esc(d.type)} · ${fmt(d.date)}</p>`).join(''));
  }
};

const renderWithProfile = render;
render = () => {
  $('.topbar .compact-profile')?.remove();
  renderWithProfile();
};
const paintWithProfile = paintLab;
paintLab = () => {
  $('.topbar .compact-profile')?.remove();
  paintWithProfile();
};
const profileStyle = document.createElement('style');
profileStyle.textContent = '.compact-profile{position:relative}.compact-profile summary{list-style:none;cursor:pointer;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:#173ea5;color:white;font-weight:700}.compact-profile summary::-webkit-details-marker{display:none}.compact-profile img{width:100%;height:100%;object-fit:cover}.topbar .compact-profile .lab-hero{position:absolute;z-index:8;right:0;top:46px;display:grid;width:min(275px,80vw)}.topbar .compact-profile .lab-name{width:100%}.compact-profile label{color:white}.topbar .compact-profile input[type=file]{width:100%;display:block;font-size:0.75rem}';
profileStyle.textContent += '@media(max-width:850px){.topbar .compact-profile .lab-hero{left:0;right:auto}}';
document.head.append(profileStyle);
// Link on the original browser so Firebase retains the existing member ID.
function rosterMessage(user) {
  const account = user.email || (user.isAnonymous ? 'This guest session' : 'This account');
  return account + ' is outside the lab roster. Ask your administrator to approve this Google account, then sign in again.';
}
function labGoogleProvider(sdk) {
  const provider = new sdk.authApi.GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  return provider;
}
const openExistingLab = labWorkspace;
labWorkspace = async () => {
  view.innerHTML = '<section class="panel"><h2>Shared Lab Workspace</h2><p role="status">Opening the lab workspace…</p><a href="#events">Open personal events</a></section>';
  try {
    const sdk = await loadLabSdk();
    if (route !== 'lab') return;
    if (labUser) { openExistingLab(); return; }
    view.innerHTML = '<section class="panel"><h2>Sign in to the lab</h2><p>Use the Google account linked to your existing lab profile.</p><button class="primary" id="googleLabSignIn">Sign in with Google</button><p id="labSignInStatus" role="status"></p><a href="#events">Open personal events</a></section>';
    $('#googleLabSignIn').onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const {signInWithPopup, signOut} = sdk.authApi;
        const result = await signInWithPopup(sdk.auth, labGoogleProvider(sdk));
        const member = await resolveRosterProfile(sdk, result.user, true);
        if (!member.exists()) {
          await signOut(sdk.auth);
          throw Error(rosterMessage(result.user));
        }
        labProfileId = member.id || result.user.uid;
        labUser = result.user;
        render();
      } catch (error) {
        const status = $('#labSignInStatus');
        if (status) status.textContent = error.message;
      } finally { button.disabled = false; }
    };
  } catch (error) {
    if (route === 'lab') showLabUnavailable();
  }
};
const paintLinkableProfile = paintLab;
paintLab = () => {
  paintLinkableProfile();
  const profile = $('.compact-profile .lab-hero');
  if (!profile || !labUser) return;
  if (!labUser.isAnonymous) {
    const signOut = document.createElement('button');
    signOut.className = 'secondary';
    signOut.textContent = 'Sign out of lab';
    signOut.onclick = signOutLab;
    if (labUser.email) {
      const account = document.createElement('p');
      account.textContent = 'Linked account: ' + labUser.email;
      profile.append(account);
    }
    profile.append(signOut);
    return;
  }
  const link = document.createElement('button');
  link.className = 'secondary';
  link.textContent = 'Link Google account';
  profile.append(link);
  link.onclick = async () => {
    link.disabled = true;
    try {
      const {linkWithPopup} = labSdk.authApi;
      const result = await linkWithPopup(labUser, labGoogleProvider(labSdk));
      labUser = result.user;
      paintLab();
    } catch (error) {
      link.disabled = false;
      alert(error.message);
    }
  };
};
function clearLabSession() {
  stopGmailDecisions();
  openPortfolioSections.clear();
  deadlineViewOwner=undefined;deadlineQuickFilter='all';deadlineTypeFilter='';deadlineMoreOpen=deadlineGuideOpen=false;
  if(typeof lockAppAccess==='function')lockAppAccess();
  labProfileId = null;
  labUnsubscribers.splice(0).forEach(stop => stop());
  for (const key of ['events','members','reminders','announcements','updates','eventProgress','manuscripts']) labState[key] = [];
  for (const key of Object.keys(labBin)) labBin[key] = [];
  labAdmin = false;
  labUser = null;
  labState.adminId = '';
  delete labState.syncError;
  labSyncChannels={};lastLabAck=0;calendarMemberFilter='';calendarStageFilter='';calendarFiltersOpen=false;
  manuscriptMigrationMessage = '';
  clearTimeout(syncTimer);
  driveSession = null;
  localStorage.removeItem('academic-desk-lab-admin');
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  updateLabNotices();
  renderNav();
  refreshSyncIndicators();
}

async function signOutLab() {
  try {
    await labSdk.authApi.signOut(labSdk.auth);
    clearLabSession();
    location.hash = 'lab';
    render();
  } catch { alert('Sign-out failed. Please try again.'); }
}

function showLabUnavailable() {
  view.innerHTML = '<section class="panel"><h2>Shared lab unavailable</h2><p>The lab connection could not be opened. Your personal calendar and saved events are available on this device.</p><div class="actions"><button id="retryLab" class="secondary">Retry lab connection</button><a href="#events">Open personal events</a></div></section>';
  $('#retryLab').onclick = labWorkspace;
}

function privacyPage() {
  view.innerHTML = `<section class="panel privacy-panel"><h2>Privacy & data</h2>
    <h3>On this device</h3><p>This browser profile stores your personal events, local manuscript copies, Bin, and preferences. Manuscripts published to the lab are visible in the author’s academic portfolio. Anyone using the same browser profile can open the personal calendar. Use a separate browser profile on a shared computer.</p>
    <h3>Shared lab</h3><p>Google sign-in identifies rostered members. Firebase stores your display name, account ID, and the activities you share. Lab members can read shared records. Previously viewed lab data can stay cached on this device after sign-out. Clear this site's browser storage to remove cached lab data. Export your personal records first.</p>
    <p>Use your profile to change your display name. Signed-in members with linked accounts can delete their lab profile and app sign-in below. The administrator can help with older guest profiles. The workspace owner must transfer ownership first. Move shared records to the Bin and permanently delete them there if you want them removed.</p>
    <h3>Optional services</h3><p>Google Drive sync sends your personal records, including notes and Bin entries, to the connected account’s private app-data folder. Basic image recognition runs on this device and downloads recognition software. Lab members’ AI imports send the chosen image or public link to Google Gemini. Your Gemini key is saved for your lab sign-in on this browser. Use a trusted browser profile. Use the Calendar key control to remove it.</p>
    <p>Gmail decision tracking is optional. Google grants read-only Gmail access. TROG Desk searches the TROG-Desk label and reads matching message headers in browser memory. The sender and submission IDs you configure are saved on this device. The shared manuscript receives only its decision, source and dates. Use Disconnect under My submissions to stop checks, or remove the app’s access in your Google Account.</p>
    <p>Your browser contacts GitHub Pages for app files and Google services for lab sign-in and synchronization. Browser notifications require your permission and an open app. Your profile photo stays on this device.</p>
    <h3>Manage personal records</h3><p>Download your JSON backup before erasing personal data. Erasing clears this device’s personal database, including its Bin, and disconnects automatic Drive sync. Shared lab records and existing cloud backups are separate.</p>
    <div class="actions"><button class="secondary" id="privacyExport">Download personal backup</button><button class="secondary" id="privacyRestore">Restore personal backup</button><button class="secondary danger" id="erasePersonal">Erase personal data on this device</button></div><p role="status" id="privacyStatus"></p></section>`;
  if (labSdk?.auth.currentUser && !labSdk.auth.currentUser.isAnonymous && !labAdmin) {
    const accountButton = document.createElement('button');
    accountButton.className = 'secondary danger';
    accountButton.textContent = 'Delete my lab account';
    $('#privacyStatus').before(accountButton);
    accountButton.onclick = async () => {
      if (!confirm('Delete your lab profile and TROG Desk sign-in? Shared contributions keep their saved attribution. Your Google account and personal calendar remain available.')) return;
      accountButton.disabled = true;
      const user = labSdk.auth.currentUser;
      let removed = false;
      try {
        if (!navigator.onLine) throw Error('Connect to the internet to delete your lab account.');
        const member = labSdk.doc(labSdk.db,'labMembers',currentMemberId() || user.uid);
        await labSdk.authApi.reauthenticateWithPopup(user,new labSdk.authApi.GoogleAuthProvider());
        if ((await labSdk.getDocFromServer(member)).exists()) {
          const admin = await labSdk.getDocFromServer(labSdk.doc(labSdk.db,'labSettings','admin'));
          if (!admin.exists() || admin.data().uid === user.uid) throw Error('Ask the project owner to transfer administrator access first.');
          await labSdk.deleteDoc(member);
          removed = true;
        }
        await labSdk.authApi.deleteUser(user);
        clearLabSession();
        if(typeof paintAccessGate==='function'){appAccessError='Your lab account was deleted.';paintAccessGate();}
        else {privacyPage();$('#privacyStatus').textContent='Your lab account was deleted.';}
      } catch (error) {
        const message = removed ? 'Your roster entry was removed. Retry to finish deleting the sign-in account, or contact the administrator.' : error.message || 'Account deletion could not finish.';
        const status = $('#privacyStatus');
        if (status) status.textContent = message;
        else alert(message);
      } finally { accountButton.disabled = false; }
    };
  }
  $('#privacyExport').onclick = exportJson;
  $('#privacyRestore').onclick = () => $('#importDialog').showModal();
  $('#erasePersonal').onclick = async event => {
    if (!confirm('Permanently erase all personal events, manuscripts and Bin entries on this device and disconnect Drive?')) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      autoDriveSync = false;
      clearTimeout(syncTimer);
      localStorage.removeItem('academic-desk-auto-drive-sync');
      await driveSyncQueue;
      driveSession = null;
      stopGmailDecisions();
      for(const key of Object.keys(localStorage))if(key.startsWith('trog-gmail-decisions:'))localStorage.removeItem(key);
      await erasePersonalRecords();
      eventDrafts.clear();
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('trog-event-draft:')) sessionStorage.removeItem(key);
      googleClientId = '';
      for (const key of ['google-client-id','deleted-submissions','reminder-delivery','last-google-sync','gemini-key']) localStorage.removeItem('academic-desk-' + key);
      localStorage.setItem('academic-desk-demo-dismissed','true');
      localStorage.setItem('academic-desk-personal-erased', String(Date.now()));
      await reloadPersonalRecords();
      $('#privacyStatus').textContent = 'Personal data erased on this device.';
    } catch { $('#privacyStatus').textContent = 'Could not erase personal data. Close other app tabs and try again.'; }
    finally { button.disabled = false; }
  };
}

let deliveringReminders = false;
async function checkBrowserReminders() {
  if (deliveringReminders || !('Notification' in window) || Notification.permission !== 'granted' ||
      localStorage.getItem('academic-desk-browser-reminders') !== 'on') return;
  deliveringReminders = true;
  try {
    const rows = duePersonalReminders();
    if (!rows.length) return;
    const date = dateIso(new Date());
    const key = 'academic-desk-reminder-delivery';
    let last;
    try { last = JSON.parse(localStorage.getItem(key)); } catch {}
    const seen = new Set(last?.date === date && Array.isArray(last.ids) ? last.ids : []);
    const fresh = rows.map(row => JSON.stringify([row.event.id,row.type,row.date])).filter(id => !seen.has(id));
    if (!fresh.length) return;
    const registration = await navigator.serviceWorker?.getRegistration();
    if (!registration?.active) return;
    await registration.showNotification('TROG Desk reminders', {body: fresh.length + ' personal calendar reminder' + (fresh.length === 1 ? '' : 's') + ' today. Open Personal reminders for details.', tag:'academic-desk-' + date, icon:'./logo-192.png'});
    localStorage.setItem(key,JSON.stringify({date,ids:[...seen,...fresh]}));
  } catch { /* Personal reminders remain available in the app. */ }
  finally { deliveringReminders = false; }
}

function bindReminderPermission() {
  const button = $('#permission');
  const supported = 'Notification' in window && 'serviceWorker' in navigator;
  const enabled = () => supported && Notification.permission === 'granted' && localStorage.getItem('academic-desk-browser-reminders') === 'on';
  const update = () => {
    button.disabled = !supported || Notification.permission === 'denied';
    button.textContent = !supported ? 'Browser notifications unavailable' : Notification.permission === 'denied' ? 'Notifications blocked in browser settings' : enabled() ? 'Turn off browser notifications' : 'Enable browser notifications';
  };
  update();
  button.onclick = async () => {
    try {
      if (enabled()) localStorage.removeItem('academic-desk-browser-reminders');
      else if (await Notification.requestPermission() === 'granted') {
        localStorage.setItem('academic-desk-browser-reminders','on');
        await checkBrowserReminders();
      }
    } catch { alert('This browser could not change notification permission. Check its site settings.'); }
    update();
  };
}

let manuscriptMigration;
let manuscriptMigrationMessage = '';
function publishLocalManuscripts() {
  if (manuscriptMigration || !navigator.onLine || !labSdk || !labUser || !labUnsubscribers.length) return;
  const uid = currentMemberId(), sdk = labSdk;
  if (!labState.members.some(member => member.id === uid)) return;
  const pending = submissions.filter(record => !record.sharedRecordId && !record.sharedProfileId);
  if (!pending.length) return;
  manuscriptMigration = (async () => {
    manuscriptMigrationMessage = 'Sharing saved manuscripts with the lab…';
    for (const record of pending) {
      if (currentMemberId() !== uid) break;
      const sharedRecordId = 'manuscript:' + encodeURIComponent(uid) + ':' + encodeURIComponent(record.id);
      const ref = sdk.doc(sdk.db,'labUpdates',sharedRecordId);
      await sdk.runTransaction(sdk.db,async transaction => {
        const existing = await transaction.get(ref);
        // Stable IDs make retries safe. Existing shared edits and Bin state win.
        if (!existing.exists()) transaction.set(ref,{
          kind:'manuscript',title:record.title,eventTitle:record.eventTitle || '',stage:record.stage || 'Interested',
          notes:typeof record.notes === 'string' ? record.notes : '',
          authorId:uid,authorName:sharedMemberName(uid),sourceSubmissionId:record.id,
          createdAt:record.createdAt || record.updatedAt || Date.now(),updatedAt:record.updatedAt || Date.now(),editRevision:0,
        });
      });
      const linked = {...record,sharedRecordId,sharedProfileId:uid};
      await put('submissions',linked);
      submissions = submissions.map(item => item.id === record.id ? linked : item);
    }
    manuscriptMigrationMessage = '';
  })().catch(() => {
    manuscriptMigrationMessage = 'Some local manuscripts have not synced yet. Reconnect or use Retry sharing.';
  }).finally(() => {
    manuscriptMigration = null;
    if (route === 'submissions') render();
    if (route === 'members') refreshMemberProfile();
  });
}
window.addEventListener('online',publishLocalManuscripts);
function manuscriptMilestoneLabel(record) {
  if(record.stage==='Conference Paper Published' && record.presentationStatus==='Presented') {
    const month=/^\d{4}-(0[1-9]|1[0-2])$/.test(record.publicationMonth || '')
      ? new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric'}).format(new Date(record.publicationMonth+'-01T12:00:00')) : '';
    return 'Conference Paper Presented & Published' + (month ? ' · '+month : '');
  }
  if(record.stage==='Completed' && record.workflowType)return record.workflowType+' Completed';
  return record.stage==='Targeting' ? 'Targeted' : submissionLabel(record.stage);
}
const editorialStatuses=['Submitted','Under review','Revision required','Revision submitted','Accepted','Rejected','Withdrawn'];
const editorialParts=[['abstract','Abstract'],['fullPaper','Full paper']];
function editorialStatusMarkup(record, detailed = false) {
  const tracking=record.editorialTracking;
  const statuses=editorialParts.flatMap(([key,label])=>{
    const entry=tracking?.[key];
    if(!editorialStatuses.includes(entry?.status))return [];
    return submissionStageBadge(label+' · '+entry.status)
      +(detailed&&recordedTime(entry.checkedAt)?' <small class="muted">'+
        (entry.source==='gmail'?'From Gmail · '+esc(recordedDate(entry.decisionAt)):'Recorded '+esc(recordedDate(entry.checkedAt)))+'</small>':'');
  });
  if(!detailed)return statuses.length?'<div class="editorial-statuses">'+statuses.join('')+'</div>':'';
  const portal=webLink(tracking?.portal);
  return '<section class="paper-plan"><h3>Publisher status</h3>'+
    (statuses.length?'<ul class="editorial-decisions"><li>'+statuses.join('</li><li>')+'</li></ul>':'<p class="muted">No publisher decisions recorded.</p>')+
    (portal?'<a class="workflow-portfolio-link" href="'+esc(portal)+'" target="_blank" rel="noopener noreferrer">Open submission portal (new tab)</a>':'')+'</section>';
}
const gmailSettingsKey=uid=>'trog-gmail-decisions:'+uid;
let gmailDecisionSession=null, gmailDecisionCheck=null, gmailDecisionMessage='', gmailDecisionEpoch=0;
function gmailSettings(uid) {
  try{return JSON.parse(localStorage.getItem(gmailSettingsKey(uid)))||{};}catch{return {};}
}
function gmailDecisionStatus(message) {
  gmailDecisionMessage=message;
  const status=$('#gmailDecisionStatus');
  if(status)status.textContent=message;
}
function stopGmailDecisions() {
  gmailDecisionEpoch++;
  gmailDecisionSession=null;
  gmailDecisionStatus('');
}
async function connectGmailDecisions(clientId) {
  const uid=currentMemberId(),email=labUser?.email?.toLowerCase();
  const epoch=++gmailDecisionEpoch;
  if(!email||!uid)throw Error('Sign in with your approved lab Google account first.');
  await loadGoogleScript();
  const token=await new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({
      client_id:clientId,scope:gmailDecisionScope,include_granted_scopes:false,login_hint:email,
      error_callback:()=>reject(Error('Google authorization was closed or blocked.')),
      callback:result=>result.access_token&&!result.error?resolve(result):reject(Error('Gmail permission was declined or blocked.')),
    });
    client.requestAccessToken({prompt:''});
  });
  const profile=await gmailDecisionRequest(token.access_token,'profile',{fields:'emailAddress'});
  if(epoch!==gmailDecisionEpoch)return;
  if(profile.emailAddress?.toLowerCase()!==email||uid!==currentMemberId()||email!==labUser?.email?.toLowerCase())
    throw Error('Connect the same Gmail address that you use to sign in to the lab.');
  gmailDecisionSession={uid,email,token:token.access_token,until:Date.now()+Number(token.expires_in||0)*1000,headers:new Map()};
  return checkGmailDecisions();
}
function checkGmailDecisions() {
  const session=gmailDecisionSession;
  if(gmailDecisionCheck)return gmailDecisionCheck;
  if(!session||session.uid!==currentMemberId()||session.email!==labUser?.email?.toLowerCase()||!navigator.onLine)return;
  if(session.until<=Date.now()){
    stopGmailDecisions();
    gmailDecisionStatus('Gmail permission expired. Connect again to resume.');
    return;
  }
  const isCurrent=()=>gmailDecisionSession===session&&session.uid===currentMemberId()&&session.email===labUser?.email?.toLowerCase();
  gmailDecisionCheck=(async()=>{
    const settings=gmailSettings(session.uid);
    const senders=new Map();
    for(const record of labState.manuscripts){
      const rule=settings.rules?.[record.id];
      if(!rule||record.authorId!==session.uid)continue;
      if(!senders.has(rule.sender))senders.set(rule.sender,[]);
      senders.get(rule.sender).push({record,rule});
    }
    if(!senders.size){gmailDecisionStatus('Gmail connected. Save a publisher email and submission ID to start checking.');return;}
    gmailDecisionStatus('Checking labeled Gmail decisions…');
    let changes=0, failed=0, failureMessage='';
    const updates=new Map();
    for(const [sender,targets] of senders){
      if(!isCurrent())return;
      try{
        const messages=await gmailDecisionMessages(session.token,sender);
        for(const {id} of messages){
          if(!isCurrent())return;
          if(!session.headers.has(id)){
            if(session.headers.size>=600)session.headers.delete(session.headers.keys().next().value);
            session.headers.set(id,await gmailDecisionHeaders(session.token,id));
          }
          const matches=targets.flatMap(({record,rule})=>{
            const decision=matchGmailDecision(session.headers.get(id),rule);
            return decision?[{record,decision}]:[];
          });
          if(matches.length!==1)continue;
          const [{record,decision}]=matches;
          if(!updates.has(record.id))updates.set(record.id,new Map());
          const parts=updates.get(record.id),previous=parts.get(decision.part);
          if(!previous||decision.receivedAt>previous.receivedAt)parts.set(decision.part,decision);
          else if(decision.receivedAt===previous.receivedAt&&decision.status!==previous.status)parts.set(decision.part,{...previous,ambiguous:true});
        }
      }catch(error){
        if(error.status===401||error.status===403)throw error;
        failed++;failureMessage=error.message;
      }
    }
    for(const [recordId,parts] of updates){
      if(!isCurrent())return;
      try{
        changes+=await labSdk.runTransaction(labSdk.db,async transaction=>{
          const ref=labSdk.doc(labSdk.db,'labUpdates',recordId),snapshot=await transaction.get(ref),saved=snapshot.data();
          if(!isCurrent()||!saved||saved.bin||saved.kind!=='manuscript'||saved.authorId!==session.uid||
              JSON.stringify(settings.rules[recordId])!==JSON.stringify(gmailSettings(session.uid).rules?.[recordId]))return 0;
          const tracking={...saved.editorialTracking};
          let updated=false, outcomes=0;
          for(const [part,decision] of parts){
            const current=tracking[part];
            if(decision.ambiguous||decision.receivedAt<=Number(current?.decisionAt||current?.checkedAt||0))continue;
            const changed=current?.status!==decision.status;
            tracking[part]={...current,status:decision.status,decisionAt:decision.receivedAt};
            if(changed){tracking[part].checkedAt=Date.now();tracking[part].source='gmail';outcomes++;}
            updated=true;
          }
          if(updated)transaction.update(ref,{editorialTracking:tracking,updatedAt:Date.now(),editRevision:(saved.editRevision||0)+1});
          return outcomes;
        });
      }catch{failed++;failureMessage='Some manuscript updates could not be saved.';}
    }
    if(!isCurrent())return;
    if(changes>0&&window.Notification?.permission==='granted'){
      navigator.serviceWorker?.getRegistration().then(registration=>registration?.showNotification('TROG Desk publisher decision',{
        body:'Open TROG Desk to view your updated submission status.',tag:'trog-publisher-decision',icon:'./logo-192.png',data:{page:'submissions'},
      })).catch(()=>{});
    }
    const detail=changes?itemCount(changes,'publisher status update')+' saved.':'No new matched decisions.';
    gmailDecisionStatus(failed?detail+' '+failureMessage:detail+' Gmail checking is active.');
  })().catch(error=>{
    if(!isCurrent())return;
    if(error.status===401||error.status===403)stopGmailDecisions();
    gmailDecisionStatus(error.message||'Gmail check could not finish.');
  }).finally(()=>{gmailDecisionCheck=null;});
  return gmailDecisionCheck;
}
setInterval(()=>{if(!document.hidden)checkGmailDecisions();},180000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkGmailDecisions();});
window.addEventListener('online',checkGmailDecisions);

function openGmailDecisionSettings() {
  const uid=currentMemberId(),settings=gmailSettings(uid);
  const manuscripts=labState.manuscripts.filter(record=>record.authorId===uid);
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','gmailDecisionsTitle');
  dialog.innerHTML='<form class="modal"><div class="modal-head"><h2 id="gmailDecisionsTitle">Publisher decision emails</h2>'+
    '<button type="button" class="icon" aria-label="Close Gmail settings">×</button></div>'+
    '<p class="muted">In Gmail, label official decision messages <b>TROG-Desk</b> or create a filter to label them automatically. Include the exact publisher sender and submission ID below. Only authenticated messages with a clear decision and a matching ID in the subject can update a status.</p>'+
    '<p class="muted">Gmail checks run on this device while the app is open and connected. Only the decision and its dates are shared with the lab. Message headers stay in memory during the connection.</p>'+
    '<label>Google OAuth web client ID<input name="clientId" placeholder="…apps.googleusercontent.com"></label>'+
    '<div class="actions"><button type="button" class="secondary" data-connect>Connect Gmail</button><button type="button" class="secondary" data-disconnect>Disconnect</button><button type="button" class="secondary" data-check>Check now</button><button type="button" class="secondary" data-device-alerts>Allow device alerts</button></div>'+
    '<p class="muted" role="status" id="gmailDecisionStatus"></p>'+
    '<fieldset class="paper-plan"><legend>Match a manuscript</legend><label>Manuscript<select name="manuscript" aria-label="Manuscript"></select></label>'+
    '<label>Publisher sender email<input name="sender" type="email"></label>'+
    '<label>Abstract submission ID<input name="abstract" maxlength="80"></label>'+
    '<label>Full paper submission ID<input name="fullPaper" maxlength="80"></label>'+
    '<p class="muted">To remove a match, clear the sender and both IDs, then save.</p>'+
    '<button type="submit" class="primary">Save match</button></fieldset></form>';
  const form=dialog.querySelector('form'), fields=form.elements;
  fields.clientId.value=settings.clientId||googleClientId;
  form.querySelector('[role=status]').textContent=gmailDecisionMessage;
  fields.manuscript.replaceChildren(...manuscripts.map(record=>new Option(record.title,record.id)));
  form.querySelector('fieldset').disabled=!manuscripts.length;
  const fill=()=>{
    const rule=gmailSettings(uid).rules?.[fields.manuscript.value];
    for(const field of ['sender',...decisionParts])fields[field].value=rule?.[field]||'';
  };
  fields.manuscript.onchange=fill;fill();
  form.querySelector('.icon').onclick=()=>dialog.close();
  const deviceAlerts=form.querySelector('[data-device-alerts]');
  deviceAlerts.hidden=!window.Notification||!navigator.serviceWorker||Notification.permission==='granted';
  deviceAlerts.onclick=async()=>{
    try{
      const allowed=await Notification.requestPermission()==='granted';
      deviceAlerts.hidden=allowed;
      gmailDecisionStatus(allowed?'Device alerts enabled.':'Publisher updates will appear in the app bell.');
    }catch{gmailDecisionStatus('Device alerts are unavailable. Publisher updates will appear in the app bell.');}
  };
  form.querySelector('[data-disconnect]').onclick=()=>{stopGmailDecisions();gmailDecisionStatus('Gmail disconnected on this device.');};
  form.querySelector('[data-check]').onclick=()=>{
    if(!navigator.onLine){gmailDecisionStatus('Connect to the internet to check Gmail.');return;}
    if(!gmailDecisionSession){gmailDecisionStatus('Connect Gmail to start checking.');return;}
    checkGmailDecisions();
  };
  form.querySelector('[data-connect]').onclick=async event=>{
    const button=event.currentTarget,clientId=fields.clientId.value.trim();
    if(!/^[a-z0-9.-]+\.apps\.googleusercontent\.com$/i.test(clientId)){gmailDecisionStatus('Enter a valid OAuth web client ID with Gmail API enabled.');return;}
    button.disabled=true;
    try{
      localStorage.setItem(gmailSettingsKey(uid),JSON.stringify({...gmailSettings(uid),clientId}));
      await connectGmailDecisions(clientId);
    }catch(error){gmailDecisionStatus(error.message);}
    finally{button.disabled=false;}
  };
  form.onsubmit=event=>{
    event.preventDefault();
    try{
      const rule=gmailDecisionRule(fields.sender.value,fields.abstract.value.trim(),fields.fullPaper.value.trim());
      const old=gmailSettings(uid),rules={...old.rules};
      if(rule)rules[fields.manuscript.value]=rule;
      else delete rules[fields.manuscript.value];
      localStorage.setItem(gmailSettingsKey(uid),JSON.stringify({...old,rules}));
      gmailDecisionStatus(rule?'Manuscript match saved on this device.':'Manuscript match removed.');
      checkGmailDecisions();
    }catch(error){gmailDecisionStatus(error.message);}
  };
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
}
function manuscriptRows(records, showAuthor = false, showStageBadge = false) {
  return records.length ? '<div class="pipeline">' + [...records].sort((a,b)=>(b.updatedAt || 0)-(a.updatedAt || 0)).map(record =>
    '<div class="pipeline-row"><div>' + (showAuthor || record.coauthorIds?.length ? '<p class="muted research-attribution">By ' + esc(manuscriptAuthors(record)) + '</p>' : '') +
    '<button type="button" class="research-title-button" title="View details" data-manuscript-view="' + esc(record.id) + '">' + esc(record.title) + '</button><p class="muted">' + esc(record.eventTitle || 'Standalone manuscript') +
    (showStageBadge?'</p>'+submissionStageBadge(manuscriptMilestoneLabel(record)):' · '+esc(manuscriptMilestoneLabel(record))+'</p>')+editorialStatusMarkup(record)+(record.paperPlan?'<p class="muted paper-plan-summary">'+esc((record.paperPlan.nextAction?'Next: '+record.paperPlan.nextAction+' · ':'')+sharedMemberName(record.paperPlan.responsibleId)+' · '+record.paperPlan.tasks.filter(task=>task.done).length+'/'+record.paperPlan.tasks.length+' tasks')+'</p>':'')+'</div>' + (canManageLabRecord(record) ? '<div class="actions"><button type="button" class="secondary record-action-icon" aria-label="Edit" title="Edit" data-manuscript-edit="' + esc(record.id) +
    '">' + recordActionIcon('edit') + '</button><button type="button" class="secondary danger record-action-icon" aria-label="Move to Bin" title="Move to Bin" data-manuscript-bin="' + esc(record.id) + '">' + recordActionIcon('bin') + '</button></div>' : '') + '</div>').join('') + '</div>' :
    '<p class="empty">No shared manuscripts yet.</p>';
}
function bindManuscriptRows(root) {
  root.querySelectorAll('[data-manuscript-view]').forEach(button => button.onclick = () => {
    const record = labState.manuscripts.find(item => item.id === button.dataset.manuscriptView);
    if (record) openManuscriptForm(record,true);
  });
  root.querySelectorAll('[data-manuscript-edit]').forEach(button => button.onclick = () => {
    const record = labState.manuscripts.find(item => item.id === button.dataset.manuscriptEdit);
    if (record) openManuscriptForm(record);
  });
  root.querySelectorAll('[data-manuscript-bin]').forEach(button => button.onclick = async () => {
    const record = labState.manuscripts.find(item => item.id === button.dataset.manuscriptBin);
    if (!record || !canManageLabRecord(record)) return;
    button.disabled = true;
    try { await labSdk.updateDoc(labSdk.doc(labSdk.db,'labUpdates',record.id),{bin:{id:id(),deletedAt:Date.now(),deletedBy:currentMemberId()}}); }
    catch { alert('Could not move the manuscript to the shared Bin.'); button.disabled = false; }
  });
}
function paperPlanDetails(record) {
  const plan=record.paperPlan;if(!plan)return '';
  return '<section class="paper-plan"><h3>Next action & checklist</h3><p>'+esc(plan.nextAction||'No next action set')+'</p><p class="muted">Responsible · '+esc(sharedMemberName(plan.responsibleId))+'</p><ul>'+
    plan.tasks.map(task=>'<li>'+esc(task.done?'Complete · ':'Open · ')+esc(task.label)+'</li>').join('')+'</ul></section>';
}
function setupPaperPlan(form,record) {
  const authorId=record?.authorId||currentMemberId();
  const coauthors=form.elements.coauthorIds;
  const known=new Map(labState.members.map(member=>[member.id,member.displayName]));
  for(const uid of record?.coauthorIds||[])if(!known.has(uid))known.set(uid,'Former lab member');
  for(const [uid,name] of known)if(uid!==authorId)coauthors.add(new Option(name,uid,false,record?.coauthorIds?.includes(uid)));
  const section=form.querySelector('[data-paper-plan]'),enabled=form.elements.useChecklist,fields=section.querySelector('fieldset');
  const responsible=form.elements.responsibleId;
  let selectedResponsible=record?.paperPlan?.responsibleId||authorId;
  const refreshPeople=()=>{
    const ids=[authorId,...[...coauthors.selectedOptions].map(option=>option.value)];
    responsible.replaceChildren(...ids.map(uid=>new Option(sharedMemberName(uid),uid,false,uid===selectedResponsible)));
    if(!ids.includes(selectedResponsible))responsible.value=authorId;
    selectedResponsible=responsible.value;
  };
  coauthors.onchange=refreshPeople;responsible.onchange=()=>selectedResponsible=responsible.value;refreshPeople();
  enabled.checked=Boolean(record?.paperPlan);section.open=enabled.checked;
  const toggle=()=>{fields.hidden=fields.disabled=!enabled.checked;};enabled.onchange=toggle;toggle();
  form.elements.nextAction.value=record?.paperPlan?.nextAction||'';
  const tasks=section.querySelector('[data-plan-tasks]');
  const add=section.querySelector('[data-add-plan-task]');
  function refreshButtons(){add.disabled=tasks.children.length>=5;tasks.querySelectorAll('[data-remove-task]').forEach(button=>button.disabled=tasks.children.length<=3);}
  function addTask(task={}) {
    const row=document.createElement('div');row.className='paper-task';row.dataset.taskId=task.id||id();
    row.innerHTML='<input type="checkbox" aria-label="Task complete"'+(task.done?' checked':'')+'><input type="text" aria-label="Task description" maxlength="80" required><button type="button" class="secondary record-action-icon" aria-label="Remove task" data-remove-task>'+recordActionIcon('bin')+'</button>';
    row.querySelector('[type=text]').value=task.label||'';row.querySelector('button').onclick=()=>{row.remove();refreshButtons();};tasks.append(row);refreshButtons();
  }
  const defaults=['Abstract / draft','Supervisor review','Final file','Submission receipt'];
  (record?.paperPlan?.tasks||defaults.map(label=>({label}))).slice(0,5).forEach(addTask);
  while(tasks.children.length<3)addTask();
  add.onclick=()=>{if(tasks.children.length<5)addTask();};
  return ()=>enabled.checked?{nextAction:form.elements.nextAction.value.trim(),responsibleId:responsible.value,tasks:[...tasks.children].map(row=>({id:row.dataset.taskId,label:row.querySelector('[type=text]').value.trim(),done:row.querySelector('[type=checkbox]').checked}))}:null;
}
function openManuscriptForm(record, readOnly = false) {
  if (record && !canManageLabRecord(record)) readOnly = true;
  if (readOnly && record) {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby','manuscriptDetailsTitle');
    const fields = [['Conference, journal or opportunity',record.eventTitle || 'Standalone manuscript'],
      ['Lab authors',manuscriptAuthors(record)],['Work type',record.workflowType || 'Not specified'],
      ['Submission stage',manuscriptMilestoneLabel(record)],['Notes',record.notes || 'No notes added'],
      ['Added',record.createdAt ? new Date(record.createdAt).toLocaleString('en-IN') : 'Date unavailable'],
      ['Last updated',record.updatedAt ? new Date(record.updatedAt).toLocaleString('en-IN') : 'Date unavailable']];
    dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="manuscriptDetailsTitle">Manuscript details</h2>' +
      '<button type="button" class="icon" aria-label="Close manuscript">×</button></div><h3>' + esc(record.title) + '</h3>' +
      '<dl class="manuscript-detail-fields">' + fields.map(([label,value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') +
      '</dl>'+editorialStatusMarkup(record,true)+paperPlanDetails(record) + (canManageLabRecord(record) ? '<div class="modal-footer"><button type="button" class="primary" data-edit-manuscript>Edit manuscript</button></div>' : '') + '</div>';
    dialog.querySelector('.icon').onclick=()=>dialog.close();
    dialog.querySelector('[data-edit-manuscript]')?.addEventListener('click',()=>{
      dialog.close();
      const latest = labState.manuscripts.find(item=>item.id===record.id);
      if (latest) openManuscriptForm(latest);
    });
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);dialog.showModal();
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby','manuscriptFormTitle');
  dialog.innerHTML = '<form class="modal"><div class="modal-head"><h2 id="manuscriptFormTitle">' +
    (readOnly ? 'Manuscript details' : record ? 'Edit manuscript' : 'Add manuscript') + '</h2><button type="button" class="icon" aria-label="Close manuscript">×</button></div>' +
    '<p class="muted">Visible to everyone in the lab under the author’s portfolio.</p>' +
    '<label>Manuscript title<input name="title" required maxlength="500"></label>' +
    '<label>Conference, journal or opportunity<input name="eventTitle" maxlength="500"></label>' +
    '<label>Submission stage<select name="stage" aria-label="Submission stage"></select></label>' +
    '<details class="paper-plan" data-editorial-tracking><summary>Track publisher status (optional)</summary>'+
    '<p class="muted">Check the submission portal or decision email, then record the latest status. Use a public portal address. The link and statuses are visible to lab members.</p>'+
    '<label>Submission portal URL<input name="editorialPortal" type="url" maxlength="2048" placeholder="https://"></label>'+
    editorialParts.map(([key,label])=>'<label>'+label+' status<select name="'+key+'Status" aria-label="'+label+' status"></select></label>').join('')+'</details>'+
    '<label>Lab co-authors<select name="coauthorIds" multiple size="3"></select></label>'+
    '<details class="paper-plan" data-paper-plan><summary>Next action & checklist (optional)</summary><label class="check-label"><input type="checkbox" name="useChecklist">Use a paper checklist</label><fieldset><legend>Paper preparation</legend><label>Next action<input name="nextAction" maxlength="200"></label><label>Responsible lab author<select name="responsibleId"></select></label><div data-plan-tasks></div><button type="button" class="secondary" data-add-plan-task>Add task</button><p class="muted">Keep 3–5 short tasks. The responsible person must be a lab author.</p></fieldset></details>'+
    '<label>Notes<textarea name="notes" rows="4"></textarea></label><p role="status"></p>' +
    '<div class="modal-footer">' + (readOnly ? '' : '<button class="primary" type="submit">Save manuscript</button>') + '</div></form>';
  const form = dialog.querySelector('form');
  for (const key of ['title','eventTitle','notes']) form.elements[key].value = record?.[key] || '';
  configureWorkStages(form.elements.stage,record?.stage || '',record?.workflowType,'',false,false);
  const tracking=record?.editorialTracking;
  const editorialSection=form.querySelector('[data-editorial-tracking]');
  editorialSection.open=Boolean(tracking);
  form.elements.editorialPortal.value=tracking?.portal || '';
  for(const [key] of editorialParts){
    const select=form.elements[key+'Status'];
    select.replaceChildren(new Option('Not recorded',''),...editorialStatuses.map(value=>new Option(value,value)));
    if(editorialStatuses.includes(tracking?.[key]?.status))select.value=tracking[key].status;
  }
  const readPlan=setupPaperPlan(form,record);
  form.elements.stage.required=true;
  if (readOnly) form.querySelectorAll('input,textarea,select').forEach(field=>field.disabled=true);
  form.querySelector('.icon').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();
    if (readOnly || !form.reportValidity()) return;
    const submit=form.querySelector('[type=submit]'), status=form.querySelector('[role=status]');
    const data={title:form.elements.title.value.trim(),eventTitle:form.elements.eventTitle.value.trim(),stage:form.elements.stage.value,workflowType:form.elements.workflowType.value,notes:form.elements.notes.value.trim(),updatedAt:Date.now()};
    const portalInput=form.elements.editorialPortal.value.trim();
    const portal=webLink(portalInput);
    if(portalInput&&!portal){
      editorialSection.open=true;
      status.textContent='Enter a public submission portal URL starting with https:// or http://.';
      form.elements.editorialPortal.focus();
      return;
    }
    const editorial={};
    if(portal)editorial.portal=portal;
    for(const [key] of editorialParts){
      const value=form.elements[key+'Status'].value;
      const current=tracking?.[key];
      if(current&&value===(current.status||''))editorial[key]=current;
      else if(value)editorial[key]={status:value,checkedAt:data.updatedAt};
      else if(current)editorial[key]={checkedAt:data.updatedAt};
    }
    if(tracking||Object.keys(editorial).length)data.editorialTracking=Object.keys(editorial).length?editorial:null;
    data.coauthorIds=[...form.elements.coauthorIds.selectedOptions].map(option=>option.value);
    data.paperPlan=readPlan();
    if(data.paperPlan&&data.paperPlan.tasks.some(task=>!task.label)){status.textContent='Give each checklist task a short description.';return;}
    if (!data.title) {status.textContent='Enter a manuscript title.';return;}
    submit.disabled=true;
    status.textContent=navigator.onLine?'Saving…':'Saved changes are waiting for a connection. Keep this draft open until synchronization finishes.';
    try {
      if (record) {
        if(navigator.onLine)await labSdk.runTransaction(labSdk.db,async transaction=>{
          const ref=labSdk.doc(labSdk.db,'labUpdates',record.id), current=await transaction.get(ref), saved=current.data();
          if (!saved || saved.bin || (saved.updatedAt!==record.updatedAt || (saved.editRevision || 0)!==(record.editRevision || 0))) throw Error('This manuscript changed elsewhere. Reopen its latest version before saving.');
          transaction.update(ref,{...data,editRevision:(saved.editRevision || 0)+1});
        });
        else await labSdk.updateDoc(labSdk.doc(labSdk.db,'labUpdates',record.id),{...data,editRevision:(record.editRevision||0)+1});
      } else await labSdk.addDoc(labSdk.collection(labSdk.db,'labUpdates'),{...data,kind:'manuscript',authorId:currentMemberId(),authorName:sharedMemberName(currentMemberId()),createdAt:data.updatedAt,editRevision:0});
      dialog.close();
    } catch(error) {status.textContent=error.message || 'Could not save. Your draft is still here.';}
    finally {submit.disabled=false;}
  };
  dialog.addEventListener('cancel',event=>{if(form.querySelector('[type=submit]')?.disabled)event.preventDefault();});
  document.body.append(dialog);dialog.showModal();
}
const localManuscriptList = submissionList;
const submissionMetrics=[
  {key:'all',label:'All work',icon:'paper'},
  {key:'preparing',label:'Planning & drafting',icon:'abstract'},
  {key:'review',label:'Submitted & in review',icon:'week',tone:'attention'},
  {key:'outcomes',label:'Outcomes',icon:'completed',tone:'outcome'},
];
function submissionGroup(stage) {
  if(/accepted|rejected|withdrawn|published|completed|presented|award|delivered/i.test(stage))return 'outcomes';
  if(/submitted|under review|revision|applied/i.test(stage))return 'review';
  return 'preparing';
}
function submissionStageBadge(label) {
  const tone=/rejected|withdrawn/i.test(label)?'past':/accepted|published|presented|award|completed/i.test(label)?'positive':submissionGroup(label)==='review'?'attention':'neutral';
  return `<span class="submission-stage-badge" data-tone="${tone}">${esc(label)}</span>`;
}
submissionList = () => {
  if (!labUser || !labState.members.some(member=>member.id===currentMemberId())) {
    localManuscriptList();
    const panel=view.querySelector('.panel');
    panel.classList.add('workflow-list-panel');
    panel.querySelector('h2').innerHTML=workspaceHeading('paper','Manuscript tracker');
    panel.querySelector('.section-head').insertAdjacentHTML('beforeend','<span class="workspace-count">'+itemCount(submissions.length,'submission')+'</span>');
    panel.querySelector('.section-head').insertAdjacentHTML('beforeend','<button type="button" class="secondary" id="exportLocalSubmissions">Export CSV</button>');
    $('#exportLocalSubmissions').disabled = !submissions.length;
    $('#exportLocalSubmissions').onclick = () => exportCsv('personal-submissions',['Title','Venue or opportunity','Stage','Updated'],
      submissions.map(record=>[record.title,record.eventTitle,submissionLabel(record.stage),record.updated]));
    view.insertAdjacentHTML('afterbegin','<p class="muted workflow-context">Sign in to the lab to share manuscripts in your portfolio.</p>');
    return;
  }
  const uid=currentMemberId();
  const own=labState.manuscripts.filter(record=>manuscriptMemberIds(record).includes(uid));
  const linked=labState.events.flatMap(event=>sharedEventProgress(event).filter(progress=>progress.authorId===uid&&progress.status!=='Targeting').map(progress=>({event,progress})));
  const stages=[...own.map(record=>record.stage),...linked.map(({progress})=>progress.status)];
  const totals=submissionMetrics.map(metric=>({...metric,count:stages.filter(stage=>metric.key==='all'||submissionGroup(stage)===metric.key).length}));
  const saved=readWorkspaceView('submissions');let selected=submissionMetrics.some(metric=>metric.key===saved.filter)?saved.filter:'all';
  const helpOpen=$('#submissionViewHelp')?.open;
  view.innerHTML=`<div class="workflow-screen submission-screen"><div class="workflow-metrics" role="group" aria-label="Submission stage views">${totals.map(metric=>workflowMetric(metric,'data-submission-view')).join('')}</div>
    <div class="submission-overview"><p id="submissionViewContext" class="muted" role="status" aria-atomic="true"></p><details id="submissionViewHelp" class="workflow-disclosure" ${helpOpen?'open':''}><summary>About these views</summary><div class="workflow-disclosure-content muted">The counts include your manuscripts and stages you recorded on shared lab events. Outcomes include accepted, presented, published, rejected and withdrawn work. Your stage view is saved on this device.</div></details>
      ${stages.length?`<div class="submission-mix" aria-hidden="true">${totals.slice(1).filter(metric=>metric.count).map(metric=>`<span data-group="${metric.key}" style="flex-grow:${metric.count}"></span>`).join('')}</div>`:''}</div>
    <section class="panel workflow-list-panel" aria-labelledby="myManuscriptsTitle"><div class="section-head workflow-section-head"><div><h2 id="myManuscriptsTitle">${workspaceHeading('paper','My manuscripts')}</h2><p class="workflow-context muted">Visible to the lab in your academic portfolio.</p></div><div class="row-actions"><button class="secondary" id="exportSubmissions">Export CSV</button><button class="secondary" id="openGmailDecisions">Gmail decisions</button><button class="primary" id="addSharedManuscript">Add manuscript</button></div></div>
    <p role="status" id="manuscriptSyncStatus">${esc(manuscriptMigrationMessage)}</p><button class="secondary" id="retryManuscriptSharing">Retry sharing local manuscripts</button>
    <div id="myManuscriptsResults"></div><a class="workflow-portfolio-link" href="#members">Browse everyone’s portfolios</a></section>
    <section class="panel workflow-list-panel" aria-labelledby="myLinkedTitle"><div class="section-head workflow-section-head"><h2 id="myLinkedTitle">${workspaceHeading('events-upcoming','My shared lab submissions')}</h2><span class="workspace-count" id="myLinkedCount"></span></div><div class="pipeline" id="myLinkedResults"></div></section></div>`;
  const draw=()=>{
    const matches=stage=>selected==='all'||selected===submissionGroup(stage);
    const manuscripts=own.filter(record=>matches(record.stage)),linkedRows=linked.filter(({progress})=>matches(progress.status));
    view.querySelectorAll('[data-submission-view]').forEach(button=>setWorkflowSelection(button,button.dataset.submissionView===selected));
    $('#submissionViewContext').textContent=submissionMetrics.find(metric=>metric.key===selected).label+' · '+itemCount(manuscripts.length,'manuscript')+' · '+itemCount(linkedRows.length,'shared event');
    $('#myManuscriptsResults').innerHTML=manuscripts.length?manuscriptRows(manuscripts,false,true):'<p class="empty">'+(selected==='all'?'No shared manuscripts yet.':'No manuscripts match this stage view.')+'</p>';
    $('#myLinkedCount').textContent=itemCount(linkedRows.length,'event');
    $('#exportSubmissions').disabled = !manuscripts.length && !linkedRows.length;
    $('#exportSubmissions').onclick = () => exportCsv('submissions',['Title','Record type','Venue or opportunity','Stage','Authors'],
      [...manuscripts.map(record=>[record.title,'Manuscript',record.venue || record.eventTitle,submissionLabel(record.stage),manuscriptAuthors(record)]),
        ...linkedRows.map(({event,progress})=>[event.title,'Shared event',event.publication,submissionLabel(progress.status),sharedMemberName(progress.authorId)])]);
    $('#myLinkedResults').innerHTML=linkedRows.length?linkedRows.map(({event,progress})=>'<div class="pipeline-row"><div><button type="button" class="research-title-button" data-linked-event="'+esc(event.id)+'">'+esc(event.title)+'</button>'+submissionStageBadge(submissionLabel(progress.status))+'</div></div>').join(''):
      '<p class="empty">'+(selected==='all'?'Track a shared event to see your submission here.':'No shared events match this stage view.')+'</p>';
    bindManuscriptRows(view);
    view.querySelectorAll('[data-linked-event]').forEach(button=>button.onclick=()=>{const event=labState.events.find(event=>event.id===button.dataset.linkedEvent);if(event)showSharedDetails(event);});
  };
  view.querySelectorAll('[data-submission-view]').forEach(button=>button.onclick=()=>{selected=button.dataset.submissionView;saveWorkspaceView('submissions',{filter:selected});draw();});
  $('#addSharedManuscript').onclick=()=>openManuscriptForm();
  $('#openGmailDecisions').onclick=openGmailDecisionSettings;
  $('#retryManuscriptSharing').onclick=()=>publishLocalManuscripts();
  $('#retryManuscriptSharing').hidden=!submissions.some(record=>!record.sharedRecordId&&!record.sharedProfileId);
  draw();
};
document.addEventListener('click', event => {
  const button = event.target.closest('.member-deadline-open');
  if (button) {
    const record = labState.events.find(item => item.id === button.dataset.eventId);
    if (record) showSharedDetails(record);
  }
});
const mascotPreference = 'trog-desk-mascot';
function trogMarkup(state = 'ready') {
  return '<svg class="trog-character trog-' + state + '" viewBox="0 0 80 88" fill="none" aria-hidden="true" focusable="false">' +
    '<path d="M19 43v20a21 21 0 0 0 42 0V43" stroke="var(--trog-green)" stroke-width="7" stroke-linecap="round"/>' +
    '<circle cx="40" cy="48" r="23" fill="var(--panel)" stroke="var(--trog-terracotta)" stroke-width="7"/>' +
    '<path d="m29 48 8 8 15-17" stroke="var(--trog-gold)" stroke-width="6" stroke-linecap="square" stroke-linejoin="miter"/>' +
    '<path d="m5 17 35-14 35 14-35 14L5 17Z" fill="var(--trog-navy)"/>' +
    '<path d="M23 24v10c10-5 24-5 34 0V24" fill="var(--trog-navy)" stroke="var(--trog-navy)" stroke-width="3"/>' +
    '<path d="M67 21v16" stroke="var(--trog-gold)" stroke-width="3"/><path d="m67 33-4 9h8l-4-9Z" fill="var(--trog-gold)"/>' +
    '<g class="trog-reading-tool" stroke="var(--trog-navy)" stroke-width="3"><circle cx="59" cy="63" r="10" fill="var(--panel)"/><path d="m66 70 9 10"/></g>' +
    '<g class="trog-offline-tool"><path d="m58 57 13 5v10c0 6-8 11-13 13-5-2-13-7-13-13V62l13-5Z" fill="var(--panel)" stroke="var(--trog-green)" stroke-width="3"/><path d="m51 70 5 5 9-11" stroke="var(--trog-green)" stroke-width="3"/></g>' +
    '<g class="trog-focused-tool" stroke="var(--trog-terracotta)" stroke-width="3"><circle cx="61" cy="67" r="12" fill="var(--panel)"/><path d="M61 58v9l5 3M56 51h10M61 51v4"/></g></svg>';
}

const mascotButton = document.createElement('button');
mascotButton.id = 'trogMascot';
mascotButton.type = 'button';
mascotButton.className = 'trog-mascot';
mascotButton.setAttribute('aria-haspopup','dialog');
mascotButton.innerHTML = trogMarkup() + '<span class="mascot-help-mark" aria-hidden="true">?</span>';
function paintMascotPreference() {
  const minimized = localStorage.getItem(mascotPreference) === 'hidden';
  mascotButton.hidden = false;
  mascotButton.classList.toggle('mascot-minimized',minimized);
  mascotButton.setAttribute('aria-label',minimized ? 'Show TROG Guide' : 'Open TROG Guide');
  mascotButton.title = minimized ? 'Show TROG Guide' : 'TROG Guide';
}
function setMascotEnabled(enabled) {
  localStorage.setItem(mascotPreference,enabled ? 'shown' : 'hidden');
  paintMascotPreference();
  refreshDashboardEncouragement();
}
paintMascotPreference();
document.querySelector('.top-actions').insertBefore(mascotButton,$('#quickAdd'));
const encouragementLines = [
  'You can work on one task at a time.',
  'Your draft can improve with each revision.',
  'It is okay to pause and return with a clearer plan.',
  'One useful paragraph is progress for today.',
  'A rough draft gives you something to improve.',
  'You can ask a labmate to read the part you are unsure about.',
  'Taking a break is a reasonable part of your workday.',
  'You do not need to solve every research question today.',
  'Choose one small task you can finish in the next 15 minutes.',
  'Your careful checking is part of good research.',
  'A clear question can help you decide what to do next.',
  'You can celebrate submitting, whatever the decision later.',
  'Reviewer comments can help you choose your next revision.',
  'An unsuccessful submission does not define your research.',
  'Saving your notes today can make tomorrow easier.',
  'You can make time for rest as well as deadlines.',
  'Asking for feedback is a useful research skill.',
  'A small correction still improves your paper.',
  'You can start with the section you understand best.',
  'Checking one date now can save you a last-minute rush.',
  'Your effort deserves recognition before publication too.',
  'It is fine to revise your plan when you learn something new.',
  'You can take a moment to notice what you finished this week.',
  'Some research days are for reading and thinking. That counts too.',
];
let encouragementBag = [];
let lastEncouragement;
function nextEncouragement() {
  if (!encouragementBag.length) {
    encouragementBag = [...encouragementLines];
    for (let i=encouragementBag.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [encouragementBag[i],encouragementBag[j]]=[encouragementBag[j],encouragementBag[i]];
    }
    const end=encouragementBag.length-1;
    if (encouragementBag[end]===lastEncouragement) [encouragementBag[0],encouragementBag[end]]=[encouragementBag[end],encouragementBag[0]];
  }
  lastEncouragement=encouragementBag.pop();
  return lastEncouragement;
}
let dashboardEncouragement;
let dashboardEncouragementDismissed = false;
function refreshDashboardEncouragement() {
  const existing=document.getElementById('dashboardEncouragement');
  if(route!=='lab'||dashboardEncouragementDismissed||localStorage.getItem(mascotPreference)==='hidden') {
    existing?.remove();return;
  }
  const tools=view.querySelector('.lab-dashboard-tools');
  if(!tools||existing)return;
  dashboardEncouragement ||= nextEncouragement();
  const note=document.createElement('section');
  note.id='dashboardEncouragement';note.className='dashboard-encouragement';
  note.setAttribute('aria-label','Encouragement from TROG');
  note.innerHTML='<span class="encouragement-mascot" aria-hidden="true">'+trogMarkup()+'</span>' +
    '<p>'+esc(dashboardEncouragement)+'</p><button type="button" class="icon" aria-label="Dismiss encouragement">×</button>';
  note.querySelector('button').onclick=()=>{dashboardEncouragementDismissed=true;note.remove();};
  tools.after(note);
}
const paintLabBeforeEncouragement=paintLab;
paintLab=()=>{paintLabBeforeEncouragement();refreshDashboardEncouragement();};
window.addEventListener('hashchange',()=>{
  if(workspaceRoute()!=='lab'){dashboardEncouragement=undefined;dashboardEncouragementDismissed=false;}
});
mascotButton.onclick = () => {
  setMascotEnabled(true);
  const name = labState.members.find(member => member.id === currentMemberId())?.displayName;
  const tips = [
    'Open a shared event and set My event status to keep its deadlines in your personal tracker.',
    'Click a calendar date to see its events, then use Add event to create a record for that day.',
    'Open Lab members to see each person’s shared work, research progress and achievements.',
    'If you delete a record by mistake, open Bin and choose Restore.',
    'Use the theme menu to choose Light, Dark or System. Your browser remembers your choice.',
  ];
  const contextual = {calendar:1,members:2,bin:3};
  let tip = contextual[route] || 0;
  const next = memberDeadlines().find(deadline => validDate(deadline.date) && days(deadline.date) >= 0 &&
    !['Completed','Archived'].includes(deadline.status));
  const dialog = document.createElement('dialog');
  dialog.className = 'mascot-dialog';
  dialog.setAttribute('aria-labelledby','mascotGuideTitle');
  dialog.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="mascotGuideTitle">TROG Guide</h2>' +
    '<button type="button" class="icon" aria-label="Close guide">×</button></div>' +
    '<div class="mascot-welcome"><div class="mascot-character-badge">' + trogMarkup(next && days(next.date) <= 2 ? 'focused' : 'ready') + '</div><div><h3>' +
    esc(name ? 'Hello, ' + name + '!' : 'Hello!') + '</h3><p>What would you like to work on?</p></div></div>' +
    '<section class="mascot-tip"><p data-guide-tip role="status"></p><button type="button" class="secondary" data-next-tip>Another tip</button></section>' +
    '<section class="mascot-next"><h3>Your next deadline</h3>' +
    (next ? '<p><strong>' + esc(next.event.title) + '</strong></p><p class="muted">' + esc(next.type) + ' · ' + esc(fmt(next.date)) +
      '</p><button type="button" class="secondary" data-next-deadline>Open deadline</button>' :
      '<p class="muted">No upcoming deadlines in your tracker. Add an event or target a shared event to get started.</p>') + '</section>' +
    '<nav class="mascot-shortcuts" aria-label="Guide shortcuts"><a class="secondary" href="#calendar">Open calendar</a>' +
    '<a class="secondary" href="#deadlines">View my deadlines</a><a class="secondary" href="#members">Browse lab portfolios</a></nav>' +
    '<div class="mascot-friendly"><button type="button" class="secondary" data-encourage>A little encouragement</button><p role="status" data-encouragement></p></div>' +
    '<div class="modal-footer"><button type="button" class="secondary" data-hide-mascot>Minimize to Help icon</button></div>' +
    '<p class="muted">The ? icon stays here in the header. Click it to bring me back.</p></div>';
  const tipText = dialog.querySelector('[data-guide-tip]');
  tipText.textContent = tips[tip];
  dialog.querySelector('[data-next-tip]').onclick = () => { tip = (tip+1) % tips.length; tipText.textContent = tips[tip]; };
  dialog.querySelector('[data-encourage]').onclick = () => {
    dialog.querySelector('[data-encouragement]').textContent = nextEncouragement();
  };
  const nextButton = dialog.querySelector('[data-next-deadline]');
  if (nextButton) nextButton.onclick = () => { dialog.close(); (next.shared ? showSharedDetails : detail)(next.event); };
  dialog.querySelector('.icon').onclick = () => dialog.close();
  dialog.querySelectorAll('a').forEach(link => link.onclick = () => dialog.close());
  dialog.querySelector('[data-hide-mascot]').onclick = () => {
    setMascotEnabled(false);
    dialog.close();
    mascotButton.focus();
  };
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
};
const backupCompanion = document.createElement('div');
backupCompanion.className = 'trog-backup-hint';
backupCompanion.innerHTML = '<span>' + trogMarkup('offline') + '</span><p class="muted">Use a TROG Desk JSON backup from a source you trust. Review the restore result before continuing.</p>';
$('#importDialog .modal-head').after(backupCompanion);
const privacyWithMascot = privacyPage;
privacyPage = () => {
  privacyWithMascot();
  const section = document.createElement('section');
  section.className = 'panel mascot-preference';
  section.innerHTML = '<h2>Workspace companion</h2><label><input type="checkbox" id="showMascot">Show TROG Guide mascot in the header</label>';
  const control = section.querySelector('input');
  control.checked = !mascotButton.classList.contains('mascot-minimized');
  control.onchange = () => setMascotEnabled(control.checked);
  view.append(section);
};
const renderWithSyncStatus=render;
render=()=>{renderWithSyncStatus();refreshSyncIndicators();};

const journalDirectory = createJournalDirectory({
  view, esc, webLink, isOpen:() => route === 'journal-list',
  identity:() => typeof hasAppAccess === 'function' && hasAppAccess() ? {user:labUser, profileId:currentMemberId(), admin:labAdmin} : null,
  getKey:async interactive => {
    const uid = interactive ? await scanMember() : labUser?.uid;
    if (!uid || typeof hasAppAccess !== 'function' || !hasAppAccess() || labUser.uid !== uid) return '';
    return localStorage.getItem(memberKeyStorage(uid)) || (interactive ? enterGeminiKey(uid) : '');
  },
});
function renderJournalDirectory() {journalDirectory.render();}

// BEGIN VERIFIED ACCESS GATE
// This gate is always included in the deployed app. Offline access uses the
// persisted Google session and previously cached roster, never a local flag.
let authorizedGoogleUid='',appAccessCheck=null,appAccessError='',appAccessEpoch=0;
function hasAppAccess(){return Boolean(authorizedGoogleUid&&labUser?.uid===authorizedGoogleUid&&labUser.emailVerified&&!labUser.isAnonymous&&labUser.providerData?.some(provider=>provider.providerId==='google.com'));}
function lockAppAccess(){journalDirectory.clear();authorizedGoogleUid='';appAccessEpoch++;appAccessCheck=null;document.body.classList.add('access-locked');}
function paintAccessGate(){
  document.body.classList.add('access-locked');
  $('#pageTitle').textContent='Sign in to TROG Desk';
  $('.topbar .compact-profile')?.remove();
  view.innerHTML='<section class="panel access-gate"><h2>Lab member sign-in</h2><p>Use the verified Google account approved by your lab administrator.</p>'+
    '<button type="button" class="primary" id="googleLabSignIn">Sign in with Google</button><p id="labSignInStatus" role="status">'+esc(appAccessError)+'</p>'+
    '<p class="muted">Your administrator manages approved accounts and display names. Returning members can use cached records offline while their Google session remains signed in. A first sign-in needs an internet connection.</p></section>';
  $('#googleLabSignIn').onclick=async event=>{
    const button=event.currentTarget;button.disabled=true;
    lockAppAccess();
    try{
      if(!navigator.onLine)throw Error('Connect to the internet to sign in with your approved Google account.');
      const sdk=await loadLabSdk(),result=await sdk.authApi.signInWithPopup(sdk.auth,labGoogleProvider(sdk));
      const member=await resolveRosterProfile(sdk,result.user,true);
      if(!member.exists())throw Error(rosterMessage(result.user));
      if(sdk.auth.currentUser?.uid!==result.user.uid)throw Error('The account changed. Sign in again.');
      labUser=result.user;labProfileId=member.id;authorizedGoogleUid=labUser.uid;appAccessError='';
      events=events.filter(event=>!event.demo);document.body.classList.remove('access-locked');render();
    }catch(error){
      appAccessError=error.message||'Sign-in could not be verified. Try again.';authorizedGoogleUid='';labUser=null;
      if(labSdk?.auth.currentUser)await labSdk.authApi.signOut(labSdk.auth).catch(()=>{});
      paintAccessGate();
    }finally{button.disabled=false;}
  };
}
async function verifyAppAccess(){
  if(appAccessCheck)return appAccessCheck;
  const epoch=appAccessEpoch;
  const task=(async()=>{
    try{
      const sdk=await loadLabSdk(),user=sdk.auth.currentUser;
      if(epoch!==appAccessEpoch)return;
      if(!user){labUser=null;return;}
      const member=await resolveRosterProfile(sdk,user,navigator.onLine);
      if(epoch!==appAccessEpoch)return;
      if(!member.exists())throw Error(rosterMessage(user));
      if(sdk.auth.currentUser?.uid!==user.uid)throw Error('The account changed. Sign in again.');
      labUser=user;labProfileId=member.id;authorizedGoogleUid=user.uid;appAccessError='';
      events=events.filter(event=>!event.demo);
    }catch(error){if(epoch!==appAccessEpoch)return;clearLabSession();appAccessError=navigator.onLine?(error.message||'Sign-in could not be verified.'):'No verified lab session is available on this device. Connect once to sign in.';}
    finally{if(appAccessCheck===task)appAccessCheck=null;}
    render();
  })();appAccessCheck=task;return task;
}
const renderApprovedWorkspace=render;
render=()=>{
  if(!hasAppAccess()){
    paintAccessGate();
    if(!appAccessError&&!appAccessCheck)verifyAppAccess();
    return;
  }
  document.body.classList.remove('access-locked');journalDirectory.start();renderApprovedWorkspace();
};
document.body.classList.add('access-locked');
document.addEventListener('click',event=>{
  if(hasAppAccess()||!event.target.closest('#nav,.top-actions,#menuButton'))return;
  if(event.target.closest('#installApp,.theme-control'))return;
  event.preventDefault();event.stopImmediatePropagation();paintAccessGate();
},true);
window.addEventListener('online',()=>{lockAppAccess();appAccessError='';verifyAppAccess();});
// END VERIFIED ACCESS GATE
init().catch(() => {
  view.innerHTML = '<section class="panel"><span class="trog-empty-mark">' + trogMarkup('offline') + '</span><h2>Personal storage is unavailable</h2><p>Allow site storage in this browser and reopen TROG Desk.</p><button id="retryStorage" class="secondary">Retry</button></section>';
  $('#retryStorage').onclick = () => location.reload();
});

