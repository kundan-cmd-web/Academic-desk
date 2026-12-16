// Shared workflow calculations use calendar dates, independent of UTC offsets.
export function moveDate(date, offset) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  const [year,month,day]=date.split('-').map(Number);
  return new Date(Date.UTC(year,month-1,day+offset)).toISOString().slice(0,10);
}
export const openDeadline = row => !['Completed','Archived'].includes(row.status);
export const submissionDeadline = row => /submission|application|extended abstract|special issue deadline/i.test(row.type || '');
export const hasUpcomingDeadline = (event,today) => (event.deadlines || []).some(row=>openDeadline(row)&&row.date>=today);

export function stageGroup(value = '') {
  const text=value.toLowerCase();
  if (/target/.test(text)) return 'Targeting';
  if (/revision required/.test(text)) return 'Revision required';
  if (/under review|in review/.test(text)) return 'Under review';
  if (/published/.test(text)) return 'Published';
  if (/rejected/.test(text)) return 'Rejected';
  if (/accepted/.test(text)) return 'Accepted';
  if (/submitted|applied/.test(text)) return 'Submitted';
  if (/draft|research in progress/.test(text)) return 'Drafting';
  return '';
}
export function matchesMemberStage(event,progress,memberId,stage) {
  const own=memberId ? progress.filter(item=>item.authorId===memberId) : progress;
  if (memberId && event.authorId!==memberId && !own.length) return false;
  return !stage || own.some(item=>stageGroup(item.status)===stage);
}
export function resolveReminder(record,events) {
  if (!record.sourceEventId) return {...record,linked:false};
  const event=events.find(item=>item.id===record.sourceEventId&&!item.bin);
  let source;
  if (record.sourceKind==='event') source=event&&{date:event.startDate || event.date};
  else if (event) {
    source=(event.deadlines || []).find(row=>record.sourceDeadlineId && row.id===record.sourceDeadlineId);
    if (!source && !record.sourceDeadlineId) {
      const matches=(event.deadlines || []).filter(row=>row.type===record.sourceDeadlineType);
      source=matches.find(row=>row.date===record.sourceDate) || (matches.length===1 ? matches[0] : null);
    }
  }
  const paused=!source?.date || !openDeadline(source) || ['Completed','Archived'].includes(event?.status);
  return {...record,linked:true,sourceTitle:event?.title || '',sourceDate:source?.date || '',
    sourceUnavailable:!source?.date,paused,dueDate:paused?'':moveDate(source.date,-(Number(record.leadDays)||0))};
}
export function syncSummary(channels,online) {
  const rows=Object.values(channels);
  const pending=rows.reduce((sum,row)=>sum+(row.pending || 0),0);
  const error=rows.find(row=>row.error)?.error;
  const confirmed=rows.length===5&&rows.every(row=>!row.cached&&!row.pending&&!row.error);
  const state=pending?'Waiting to sync':!online?'Offline · cached lab data':error?'Lab sync needs attention':confirmed?'Synced':rows.length?'On this device':'Connecting';
  return {state,pending,confirmed:confirmed&&online,error};
}
export function sharedCopyFingerprint(event) {
  const fields=['title','type','priority','organizer','publication','country','city','venue','mode','scope','startDate','endDate','website','registrationUrl','cfpUrl','indexing','fee','tags','notes','status'];
  return JSON.stringify([fields.map(key=>event[key] || ''),(event.deadlines || []).map(row=>[row.type,row.date,row.status || 'Pending']).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
}
