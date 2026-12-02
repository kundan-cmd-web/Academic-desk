const DB='academic-desk',VERSION=1;
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,VERSION);r.onupgradeneeded=()=>{const d=r.result;['events','submissions','queue','settings'].forEach(n=>d.objectStoreNames.contains(n)||d.createObjectStore(n,{keyPath:'id'}))};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function store(name,mode='readonly'){const db=await open();const tx=db.transaction(name,mode);return [tx.objectStore(name),tx]}
export async function all(name){const[s,t]=await store(name);return new Promise((res,rej)=>{const r=s.getAll();r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);t.oncomplete=()=>t.db.close()})}
export async function put(name, value, expectedVersion) {
  const [records, transaction] = await store(name, 'readwrite');
  return finishWrite(transaction, () => value, fail => {
    if (!personalStores.includes(name)) {
      records.put(value);
      return;
    }
    const read = records.get(value.id);
    read.onsuccess = () => {
      if (isBinned(read.result)) return fail('This item is in the Bin or has been permanently deleted.');
      if (expectedVersion !== undefined && (!read.result || (read.result.updatedAt || 0) !== expectedVersion)) {
        return fail('Another tab or sync changed this item. Reopen it before editing.');
      }
      records.put({...value, binUpdatedAt: read.result?.binUpdatedAt || value.binUpdatedAt || 0});
    };
  });
}
export async function remove(name,id){const[s,t]=await store(name,'readwrite');s.delete(id);return new Promise((res,rej)=>{t.oncomplete=()=>{t.db.close();res()};t.onerror=()=>rej(t.error)})}
export async function clear(name){const[s,t]=await store(name,'readwrite');s.clear();return new Promise((res,rej)=>{t.oncomplete=()=>{t.db.close();res()};t.onerror=()=>rej(t.error)})}

const personalStores = ['events', 'submissions'];
export const isBinned = record => Boolean(record?.deletedAt || record?.purged);

function finishWrite(transaction, result, write) {
  return new Promise((resolve, reject) => {
    let failure;
    transaction.oncomplete = () => { transaction.db.close(); resolve(result()); };
    transaction.onabort = () => { transaction.db.close(); reject(failure || transaction.error || Error('Could not save changes.')); };
    write(message => { failure = Error(message); transaction.abort(); });
  });
}

export async function changePersonalBin(name, id, action, expectedBinUpdate) {
  const [records, transaction] = await store(name, 'readwrite');
  return finishWrite(transaction, () => undefined, fail => {
    const read = records.get(id);
    read.onsuccess = () => {
      const item = read.result;
      if (!item || item.purged || (action === 'move' ? item.deletedAt : !item.deletedAt || item.binUpdatedAt !== expectedBinUpdate)) {
        return fail('This item has changed. Refresh the list and try again.');
      }
      const binUpdatedAt = Math.max(Date.now(), (item.binUpdatedAt || 0) + 1);
      // Preserve merged record IDs so an older backup cannot resurrect a merged copy.
      if (action === 'purge') records.put({id, purged:true, binUpdatedAt, ...(item.mergedFrom ? {mergedFrom:item.mergedFrom} : {})});
      else records.put({...item, deletedAt: action === 'move' ? binUpdatedAt : 0, binUpdatedAt});
    };
  });
}

function chooseRecord(local, incoming) {
  if (!local || incoming.purged) return incoming;
  if (local.purged) return local;
  const binDifference = (incoming.binUpdatedAt || 0) - (local.binUpdatedAt || 0);
  if (binDifference) return binDifference > 0 ? incoming : local;
  if (isBinned(incoming) !== isBinned(local)) return isBinned(incoming) ? incoming : local;
  return (incoming.updatedAt || incoming.updated || 0) > (local.updatedAt || local.updated || 0) ? incoming : local;
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function validateBackupRecord(name, record) {
  if (typeof record?.id !== 'string' || !record.id.trim()) throw Error('A backup record is missing its ID.');
  if (record.purged === true) return;
  if (typeof record.title !== 'string' || !record.title.trim()) throw Error('A backup record is missing its title.');
  const invalid = message => { throw Error(record.title.slice(0, 80) + ': ' + message); };
  if (name === 'submissions') {
    if (record.updated && !validDate(record.updated)) invalid('invalid manuscript update date.');
    return;
  }
  for (const field of ['startDate','endDate']) {
    if (record[field] && !validDate(record[field])) invalid('invalid event date.');
  }
  if (record.startDate && record.endDate && record.endDate < record.startDate) invalid('end date precedes the start date.');
  if (record.deadlines != null && (!Array.isArray(record.deadlines) ||
      record.deadlines.some(d => !validDate(d?.date) || typeof d.type !== 'string'))) invalid('invalid deadline.');
  if (record.mergedFrom != null && (!Array.isArray(record.mergedFrom) || record.mergedFrom.some(id => typeof id !== 'string'))) invalid('invalid merged event IDs.');
}

export async function erasePersonalRecords() {
  const database = await open();
  const stores = ['events', 'submissions', 'settings', 'queue'];
  const transaction = database.transaction(stores, 'readwrite');
  await finishWrite(transaction, () => undefined, () => {
    for (const name of stores) transaction.objectStore(name).clear();
  });
}

export async function applyPersonalBackup(backup, {replace = false, excludeDemo = false} = {}) {
  const incoming = new Map(personalStores.map(name => [name, [...(backup[name] || []), ...(backup.bin?.[name] || [])]]));
  for (const [name, records] of incoming) records.forEach(record => validateBackupRecord(name, record));
  const database = await open();
  const transaction = database.transaction(personalStores, 'readwrite');
  return finishWrite(transaction, () => undefined, () => {
    for (const [name, imported] of incoming) {
      const store = transaction.objectStore(name);
      const read = store.getAll();
      read.onsuccess = () => {
        const stored = new Map(read.result.map(record => [record.id, record]));
        const combined = new Map(replace ? [...stored].filter(([, record]) => isBinned(record)) : stored);
        for (const record of imported) {
          if (excludeDemo && record.demo && !isBinned(record)) continue;
          const local = stored.get(record.id);
          const prior = combined.get(record.id) || (local?.binUpdatedAt ? local : undefined);
          combined.set(record.id, chooseRecord(prior, record));
        }
        if (replace) store.clear();
        for (const record of combined.values()) store.put(record);
      };
    }
  });
}

export async function saveMergedEvent(event, keep, duplicate) {
  if (keep.id !== event.id || keep.id === duplicate.id) throw Error('Choose two different events.');
  const [events, transaction] = await store('events', 'readwrite');
  return new Promise((resolve, reject) => {
    let failure;
    transaction.oncomplete = () => { transaction.db.close(); resolve(); };
    transaction.onabort = () => {
      transaction.db.close();
      reject(failure || transaction.error || Error('Event merge was interrupted.'));
    };
    const sources = [keep, duplicate];
    const reads = sources.map(source => events.get(source.id));
    for (const read of reads) read.onsuccess = () => {
      if (reads.some(request => request.readyState !== 'done')) return;
      if (reads.some((request, i) => !request.result || isBinned(request.result) ||
        request.result.updatedAt !== sources[i].updatedAt || (request.result.binUpdatedAt || 0) !== (sources[i].binUpdatedAt || 0))) {
        failure = Error('An event changed since you opened this dialog. Reopen the merge and try again.');
        transaction.abort();
        return;
      }
      events.put(event);
      events.delete(duplicate.id);
    };
  });
}
