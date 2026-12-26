const assert=require('node:assert/strict');
(async()=>{
  const {buildResearchCitation}=await import('../research-citations.js');
  const record={title:'Flood & resilience: {A study}',citationAuthors:[{given:'Asha',family:'Singh'},{name:'Research Group'}],
    authors:'Asha Singh, Research Group',year:2026,venue:'Journal of Research',citationType:'journal-article',
    publisher:'Example Press',volume:'12',issue:'3',pages:'14-22',doi:'10.0000/example',source:'https://doi.org/10.0000/example'};
  const bib=buildResearchCitation(record,'bib');
  assert.match(bib.text,/@article\{Singh2026/);
  assert.ok(bib.text.includes('Flood \\& resilience: \\{A study\\}'));
  assert.ok(bib.text.includes('Singh, Asha and {Research Group}'));
  assert.ok(bib.text.includes('pages = {14--22}'));
  const ris=buildResearchCitation(record,'ris');
  for(const field of ['TY  - JOUR','AU  - Singh, Asha','PY  - 2026','SP  - 14','EP  - 22','DO  - 10.0000/example'])assert.ok(ris.text.includes(field));
  assert.ok(ris.text.endsWith('ER  - \r\n'));
  assert.ok(buildResearchCitation(record,'text').text.includes('https://doi.org/10.0000/example'));
  const event=buildResearchCitation({title:'Lab conference',citationType:'event',organization:'Test Lab'},'bib').text;
  assert.ok(event.includes('organization = {Test Lab}'));
  assert.doesNotMatch(event,/\bauthor\s*=|\byear\s*=/);
  const key=value=>buildResearchCitation(value,'bib').text.match(/^@\w+\{([^,]+)/)[1];
  assert.notEqual(key(record),key({...record,title:'Another paper',doi:'10.0000/another'}),'Different papers must have distinct citation keys');
  assert.equal(key(record),key({...record,title:'Corrected title'}),'A DOI keeps the citation key stable across metadata corrections');
  const undated={title:'First paper',citationAuthors:[{name:'Kundan'}]};
  assert.notEqual(key(undated),key({...undated,title:'Second paper'}),'Undated papers must not share a citation key');
  assert.match(key({title:'शोध',citationAuthors:[{name:'शोधकर्ता'}]}),/^trogundated_[a-z0-9]+$/);
  assert.throws(()=>buildResearchCitation(record,'invalid'));
  console.log('PASS citation formats, author names, BibTeX escaping, RIS fields, and missing metadata');
})().catch(error=>{console.error(error);process.exitCode=1;});
