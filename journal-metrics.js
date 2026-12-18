export const refreshFields = [
  ['impactFactor', 'Journal Impact Factor'], ['citeScore', 'CiteScore'],
  ['quartile', 'Scopus quartile'], ['wosQuartile', 'Web of Science quartile'],
  ['scopusIndexing', 'Scopus indexing'], ['wosIndexing', 'Web of Science indexing'],
];
const wosCode = /^(?:SCI|SCIE|SSCI|ESCI)$/i;
const wosGroup = /^(?:SCI|SCIE|SSCI|ESCI|AHCI|WoS|Web of Science(?: Core Collection)?)$/i;
const splitIndexes = value => String(value || '').split(/[,;|/]/).map(value=>value.trim()).filter(Boolean);
const numberFormat = new Intl.NumberFormat('en',{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false});

export function metricTitle(value) {
  return String(value || '').normalize('NFKC').toLowerCase().replace(/&/g,' and ')
    .match(/[\p{L}\p{N}]+/gu)?.join(' ') || '';
}

export function metricIdentity(journal) {
  const scopusIds = new Set();
  for (const source of Object.values(journal.sources || {})) {
    for (const value of [source?.url,source?.publisherUrl]) {
      const id = /^https:\/\/(?:www\.)?scopus\.com\/sourceid\/(\d+)(?:[/?#]|$)/i.exec(value || '')?.[1];
      if (id) scopusIds.add(id);
    }
  }
  const edition = scopusIds.size===1 ? 'Scopus '+[...scopusIds][0] : 'Publisher '+metricTitle(journal.publisher);
  return metricTitle(journal.name)+'\n'+edition;
}

export function cleanMetricValue(field,value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (field.endsWith('Indexing') && /^not indexed$/i.test(text)) return 'Not indexed';
  if (field==='scopusIndexing') return /^scopus$/i.test(text) ? 'Scopus' : '';
  if (field==='wosIndexing') {
    const labels = splitIndexes(text);
    if (!labels.length || labels.some(label=>!wosCode.test(label))) return '';
    return [...new Set(labels.map(label=>label.toUpperCase()))].sort().join(', ');
  }
  if (field.endsWith('uartile')) return /^Q[1-4]$/.test(text) ? text : '';
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? numberFormat.format(Number(text)) : '';
}

function currentValue(journal,field) {
  if (field==='scopusIndexing') return splitIndexes(journal.indexing).find(label=>/^Scopus$/i.test(label)) || journal.sources?.[field]?.status || '';
  if (field==='wosIndexing') return splitIndexes(journal.indexing).filter(label=>wosCode.test(label)).sort().join(', ') || journal.sources?.[field]?.status || '';
  return cleanMetricValue(field,journal[field]) || journal[field] || '';
}

export function storedMetricEvidence(journal,field) {
  const source = journal.sources?.[field];
  const value = currentValue(journal,field);
  if (!value || !source?.url || !/^20\d{2}$/.test(source.year || '')) return null;
  return {...source,value};
}

export function metricChanges(journal,findings) {
  const changes = [];
  for (const [field,label] of refreshFields) {
    const proposed = findings?.[field];
    if (!proposed) continue;
    const current = currentValue(journal,field);
    const previous = journal.sources?.[field];
    const previousYear = Number(previous?.year || (field.endsWith('Indexing') && journal.sources?.indexing?.year) || 0);
    const same = proposed.value===current;
    if (previousYear>Number(proposed.year)) continue;
    if (same && previousYear===Number(proposed.year) && previous?.url) continue;
    changes.push({field,label,current,previousYear:previousYear || '',proposed,
      recommended:same || !current || (previousYear>0 && previousYear<Number(proposed.year))});
  }
  return changes;
}

export function updateJournalMetrics(journal,findings) {
  const result = {...journal,sources:{...journal.sources}};
  for (const [field, evidence] of Object.entries(findings)) {
    const {value,...source} = evidence;
    if (field==='scopusIndexing' || field==='wosIndexing') {
      const belongsToGroup = field==='scopusIndexing' ? label=>/^Scopus$/i.test(label) : label=>wosGroup.test(label);
      const labels = splitIndexes(result.indexing).filter(label=>!belongsToGroup(label));
      result.indexing = [...new Set([...(value==='Not indexed'?[]:splitIndexes(value)),...labels])].join(', ');
      source.status = value;
    } else {
      result[field] = value;
    }
    result.sources[field] = source;
  }
  return result;
}
