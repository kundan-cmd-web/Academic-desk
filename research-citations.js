const clean=value=>String(value??'').replace(/[\r\n\t]+/g,' ').trim();
const bibEscape=value=>clean(value).replace(/[\\{}%$#&_~^]/g,char=>({
  '\\':'\\textbackslash{}','{':'\\{','}':'\\}','%':'\\%','$':'\\$','#':'\\#','&':'\\&','_':'\\_','~':'\\textasciitilde{}','^':'\\textasciicircum{}',
}[char]));
const citationFormats={bib:{label:'BibTeX',extension:'bib',mime:'application/x-bibtex'},ris:{label:'RIS',extension:'ris',mime:'application/x-research-info-systems'},text:{label:'Text',extension:'txt',mime:'text/plain'}};

export function buildResearchCitation(record,format='bib') {
  if(!citationFormats[format])throw Error('Choose a supported citation format.');
  const contributors=(record.citationAuthors||[]).filter(author=>clean(author.family)||clean(author.name));
  const authors=contributors.map(author=>author.family?
    [clean(author.family),clean(author.given)].filter(Boolean).join(', '):clean(author.name)).filter(Boolean);
  const title=clean(record.title)||'Untitled work',year=/^\d{4}$/.test(String(record.year))?String(record.year):'';
  const types={'journal-article':['article','JOUR'],'proceedings-article':['inproceedings','CPAPER'],'book-chapter':['incollection','CHAP'],unpublished:['unpublished','UNPB'],event:['misc','CONF']};
  const [bibType,risType]=types[record.citationType||record.type]||['misc','GEN'];
  let text='';
  if(format==='bib'){
    const first=contributors[0];
    // Author + year alone collides for multiple papers by the same lab member.
    // Keep a stable suffix, including for titles without Latin characters.
    const identity=clean(record.doi).toLowerCase()||[title,clean(record.venue)].join('|').normalize('NFKC');
    let fingerprint=2166136261;
    for(const char of identity)fingerprint=Math.imul(fingerprint^char.codePointAt(0),16777619)>>>0;
    const key=(clean(first?.family||first?.name||'trog').normalize('NFKD').replace(/[^a-zA-Z0-9]/g,'').slice(0,30)||'trog')+(year||'undated')+'_'+fingerprint.toString(36);
    const venueKey=bibType==='article'?'journal':bibType==='incollection'||bibType==='inproceedings'?'booktitle':'howpublished';
    const fields=[
      ['title',title],
      ['author',authors.map((author,index)=>contributors[index]?.family?bibEscape(author):'{'+bibEscape(author)+'}').join(' and '),true],
      ['year',year],[venueKey,record.venue],['publisher',record.publisher],['organization',record.organization],['volume',record.volume],['number',record.issue],
      ['pages',clean(record.pages).replace(/(\d)-(\d)/g,'$1--$2')],['doi',record.doi],['url',record.source],['note',record.citationNote],
    ].filter(([,value])=>clean(value));
    text='@'+bibType+'{'+key+',\n'+fields.map(([field,value,escaped])=>'  '+field+' = {'+(escaped?value:bibEscape(value))+'}').join(',\n')+'\n}\n';
  }else if(format==='ris'){
    const pageParts=clean(record.pages).split(/[-–]/);
    const fields=[
      ['TY',risType],...authors.map(name=>['AU',name]),['TI',title],['PY',year],['T2',record.venue],
      ['PB',record.publisher],['VL',record.volume],['IS',record.issue],['SP',pageParts[0]],['EP',pageParts.length===2?pageParts[1]:''],
      ['DO',record.doi],['UR',record.source],['N1',[record.organization,record.citationNote].filter(Boolean).join(' · ')],['ER',''],
    ].filter(([field,value])=>field==='ER'||clean(value));
    text=fields.map(([field,value])=>field+'  - '+clean(value)).join('\r\n')+'\r\n';
  }else{
    const names=record.authors||authors.join('; ');
    text=[names,year?'('+year+').':'',title+'.',record.venue,record.publisher,
      [record.volume,record.issue?'('+record.issue+')':'',record.pages].filter(Boolean).join(' '),
      record.organization,record.citationNote,record.doi?'https://doi.org/'+record.doi:record.source].filter(Boolean).map(clean).join(' ')+'\n';
  }
  return {...citationFormats[format],text};
}

export function createCitationDownload(record,notify) {
  const group=document.createElement('div');
  group.className='research-citation-download';
  const label=document.createElement('label');label.textContent='Citation format';
  const select=document.createElement('select');select.setAttribute('aria-label','Citation format');
  for(const [value,format]of Object.entries(citationFormats))select.add(new Option(format.label+' (.'+format.extension+')',value));
  label.append(select);
  const missing=[];
  const scholarly=(record.citationType||record.type)!=='event';
  if(scholarly&&!(record.citationAuthors||[]).some(author=>clean(author.family)||clean(author.name)))missing.push('authors');
  if(!/^\d{4}$/.test(String(record.year)))missing.push(scholarly?'publication year':'event year');
  const metadata=document.createElement('small');metadata.className='muted research-citation-metadata';
  metadata.textContent=missing.length?'Incomplete citation: '+missing.join(' and ')+'. Only available details will be exported.':'Citation uses the details saved for this work.';
  const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Download citation';
  button.title='Uses the available metadata for this entry.';
  const feedback=document.createElement('small');feedback.className='muted research-citation-feedback';feedback.setAttribute('aria-live','polite');feedback.hidden=true;
  const announce=message=>{
    if(notify)notify(message);
    else{feedback.hidden=false;feedback.textContent=message;}
  };
  button.onclick=()=>{
    try{
      const citation=buildResearchCitation(record,select.value);
      const blob=new Blob([citation.text],{type:citation.mime+';charset=utf-8'}),url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;link.download=(clean(record.title).replace(/[^\p{L}\p{N}]+/gu,'-').slice(0,75)||'trog-citation')+'.'+citation.extension;
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      announce(citation.label+' download started. Check your browser’s downloads.');
    }catch{announce('Could not download the citation. Try again.');}
  };
  group.append(label,button,metadata,feedback);return group;
}
