const labels = {
  title: 'Event title', type: 'Event type', priority: 'Priority',
  organizer: 'Organizer', publication: 'Conference or journal',
  country: 'Country', city: 'City', mode: 'Mode', scope: 'Scope',
  startDate: 'Event start', endDate: 'Event end',
  website: 'Website', registrationUrl: 'Registration link', cfpUrl: 'Submission link',
  indexing: 'Indexing', fee: 'Fee',
};

function present(value) {
  return typeof value === 'string' && value.trim() && value.trim() !== 'Not specified';
}

export function deadlineKey(row) {
  return String(row?.type || '').trim().toLowerCase().replace(/\s+/g,' ') + ':' + row?.date;
}

export function mergeDeadlineRows(primary = [], secondary = []) {
  const unique = new Map();
  const ids = new Set();
  for (const row of [...primary, ...secondary]) {
    if (!row?.type || !row.date) continue;
    const key = deadlineKey(row);
    if (unique.has(key)) continue;
    const copy = {...row};
    if (ids.has(copy.id)) delete copy.id;
    if (copy.id) ids.add(copy.id);
    unique.set(key, copy);
  }
  return [...unique.values()];
}

// Keep explicitly chosen values and record alternatives for review.
export function combineEventDetails(primary, secondary) {
  const details = {...primary};
  const alternatives = [];
  for (const [field, label] of Object.entries(labels)) {
    if (!present(secondary[field])) continue;
    if (!present(primary[field])) details[field] = secondary[field];
    else if (primary[field] !== secondary[field]) alternatives.push(label + ': ' + secondary[field]);
  }
  if (details.startDate && details.endDate && details.endDate < details.startDate) {
    if (primary.endDate === details.endDate && !primary.startDate) {
      alternatives.push('Event start: ' + details.startDate);
      details.startDate = '';
    } else {
      alternatives.push('Event end: ' + details.endDate);
      details.endDate = '';
    }
  }
  const tags = new Map();
  for (const tag of [primary.tags, secondary.tags].filter(Boolean).join(',').split(',')) {
    const value = tag.trim();
    if (value && !tags.has(value.toLowerCase())) tags.set(value.toLowerCase(), value);
  }
  details.tags = [...tags.values()].join(', ');
  const notes = primary.notes?.trim() || '';
  const more = secondary.notes?.trim() || '';
  const extra = alternatives.filter(text => !notes.includes(text) && !more.includes(text));
  details.notes = [
    notes,
    more && !notes.includes(more) ? more : '',
    extra.length ? 'Other source details for review:\n' + extra.join('\n') : '',
  ].filter(Boolean).join('\n\n');
  details.deadlines = mergeDeadlineRows(primary.deadlines, secondary.deadlines);
  return details;
}

const mergedIdsOf = event => Array.isArray(event?.mergedFrom) ? event.mergedFrom : [];

export function mergePersonalEvents(keep, duplicate, now) {
  const event = combineEventDetails(keep, duplicate);
  event.mergedFrom = [...new Set([...mergedIdsOf(keep), duplicate.id, ...mergedIdsOf(duplicate)])]
    .filter(id => id !== keep.id);
  event.demo = Boolean(keep.demo && duplicate.demo);
  event.updatedAt = now;
  return event;
}

export function omitMergedCopies(events) {
  // If two devices made competing merges, keep both survivors for review.
  const byId = new Map(events.map(event => [event.id, event]));
  const keptFor = new Map();
  for (const event of events) {
    for (const id of mergedIdsOf(event)) {
      if (id === event.id) continue;
      if (!keptFor.has(id)) keptFor.set(id, []);
      keptFor.get(id).push(event.id);
    }
  }
  const reaches = (event, id) => {
    const pending = [...mergedIdsOf(event)];
    const seen = new Set();
    while (pending.length) {
      const next = pending.pop();
      if (next === id) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...mergedIdsOf(byId.get(next)));
    }
    return false;
  };
  return events.filter(event => !(keptFor.get(event.id) || []).some(keptId => !reaches(event, keptId)));
}
