export const gmailDecisionScope = 'https://www.googleapis.com/auth/gmail.readonly';
export const decisionParts = ['abstract','fullPaper'];

const decisions = [
  ['Rejected', /\b(rejected|unable to accept)\b/i],
  ['Accepted', /\baccepted\b/i],
  ['Revision submitted', /\b(revision submitted|revised (?:paper|manuscript) received)\b/i],
  ['Revision required', /\b(revision required|major revision|minor revision|revise and resubmit)\b/i],
  ['Under review', /\b(under (?:peer )?review|sent for (?:peer )?review)\b/i],
  ['Withdrawn', /\b(withdrawn)\b/i],
  ['Submitted', /\b(submission (?:received|confirmation)|successfully submitted)\b/i],
];

export function gmailDecisionRule(sender, abstract, fullPaper) {
  sender = sender.trim().toLowerCase();
  const validId = value => !value || /^[a-z0-9][a-z0-9./_-]{3,79}$/i.test(value);
  if (!sender && !abstract && !fullPaper) return null;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(sender) ||
    !validId(abstract) || !validId(fullPaper) || (!abstract && !fullPaper)) {
    throw Error('Enter the exact publisher email address and at least one submission ID (4–80 letters, numbers or . / _ -).');
  }
  return {sender,abstract,fullPaper};
}

export function matchGmailDecision(message, rule) {
  const headers = message.payload?.headers || [];
  const header = name => headers.find(item => item.name.toLowerCase() === name)?.value || '';
  const from = header('from').trim();
  if ((from.match(/<([^<>]+)>$/)?.[1] || from).toLowerCase() !== rule.sender) return;
  const domain = rule.sender.split('@')[1];
  const authentication = headers.filter(item => item.name.toLowerCase()==='authentication-results' &&
    /^mx\.google\.com\s*;/i.test(item.value));
  if (authentication.length !== 1 || !authentication[0].value.split(';').some(part =>
    /\bdmarc=pass\b/i.test(part) && part.match(/\bheader\.from=([\w.-]+)/i)?.[1]?.toLowerCase() === domain)) return;
  const subject = header('subject');
  if (!subject || /^\s*(re|fw|fwd):|\b(if|conditional(?:ly)?|invitation|invited|reviewer|payment|invoice|reminder|withdrawal request|not yet|pending|provisional(?:ly)?)\b/i.test(subject)) return;
  const tokens = subject.toLowerCase().match(/[a-z0-9]+(?:[./_-][a-z0-9]+)*/g) || [];
  let parts = decisionParts.filter(key => rule[key] && tokens.includes(rule[key].toLowerCase()));
  const abstract = /\babstract\b/i.test(subject);
  const fullPaper = /\bfull[- ]paper\b/i.test(subject);
  if (abstract || fullPaper) parts = parts.filter(key => key==='abstract' ? abstract : fullPaper);
  if (parts.length !== 1) return;
  const cleanSubject = subject.replace(/\bnot accepted\b/gi,'rejected');
  const results = decisions.filter(([,pattern])=>pattern.test(cleanSubject));
  const receivedAt = Number(message.internalDate);
  if (results.length !== 1 || !Number.isSafeInteger(receivedAt) || receivedAt <= 0) return;
  return {part:parts[0],status:results[0][0],receivedAt};
}

export async function gmailDecisionRequest(token, path, params) {
  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/' + path);
  url.search = new URLSearchParams(params);
  const result = await fetch(url,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
  if (!result.ok) {
    const error = Error(result.status===401?'Reconnect Gmail to continue.':
      result.status===403?'Gmail access was blocked. Check Gmail API and OAuth consent in Google Cloud, or ask your Workspace administrator.':
      'Gmail check failed. Try again later.');
    error.status = result.status;
    throw error;
  }
  return result.json();
}

export async function gmailDecisionMessages(token, sender) {
  const messages = [];
  let pageToken;
  do {
    const params = {q:'label:TROG-Desk newer_than:180d from:'+sender,maxResults:'100',fields:'messages(id),nextPageToken'};
    if(pageToken) params.pageToken = pageToken;
    const page = await gmailDecisionRequest(token,'messages',params);
    messages.push(...(page.messages || []));
    pageToken = page.nextPageToken;
    if(pageToken && messages.length>=300) throw Error('More than 300 labeled messages for a sender. Keep the TROG-Desk label on recent publisher decisions only.');
  } while(pageToken);
  return messages;
}

export function gmailDecisionHeaders(token, id) {
  return gmailDecisionRequest(token,'messages/'+encodeURIComponent(id),[
    ['format','metadata'],['metadataHeaders','From'],['metadataHeaders','Subject'],['metadataHeaders','Authentication-Results'],
    ['fields','internalDate,payload(headers)'],
  ]);
}
