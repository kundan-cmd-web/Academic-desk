function copyUrl(value) {
  try {
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.origin===location.origin||
      !url.hostname.includes('.')||/^\d+(?:\.\d+){3}$/.test(url.hostname)||
      /(^|\.)(localhost|local|internal)\.?$/i.test(url.hostname))return '';
    return url.href;
  }catch{return '';}
}

export async function findOpenAccessCopies(doi,signal) {
  if(!/^10\.\d{4,9}\/\S+$/i.test(doi||''))throw Error('This result has no supported DOI for an open-access lookup.');
  const url=new URL('https://api.openalex.org/works/'+encodeURIComponent('https://doi.org/'+doi));
  url.searchParams.set('select','doi,best_oa_location,locations');
  const response=await fetch(url,{signal,credentials:'omit'});
  if(!response.ok)throw Error(response.status===404?'An open-access record was not found for this DOI.':
    response.status===429?'Open-access lookup is busy. Wait a moment and try again.':
    'Open-access lookup is unavailable. You can still read the abstract.');
  const record=await response.json();
  if(typeof record.doi!=='string'||record.doi.toLowerCase()!==('https://doi.org/'+doi).toLowerCase())
    throw Error('The open-access record did not match this paper’s DOI.');
  const copies=[],seen=new Set();
  for(const entry of [record.best_oa_location,...(Array.isArray(record.locations)?record.locations:[])]){
    if(entry?.is_oa!==true)continue;
    for(const [field,format] of [['pdf_url','pdf'],['landing_page_url','article']]){
      const link=copyUrl(entry[field]);
      if(!link||seen.has(link))continue;
      seen.add(link);
      copies.push({
        url:link,format,repository:entry.source?.display_name||new URL(link).hostname,
        license:typeof entry.license==='string'?entry.license:'',
        version:({publishedVersion:'Published version',acceptedVersion:'Accepted manuscript',submittedVersion:'Submitted manuscript'})[entry.version]||'',
      });
    }
  }
  return copies.sort((a,b)=>Number(b.format==='pdf')-Number(a.format==='pdf')).slice(0,12);
}
