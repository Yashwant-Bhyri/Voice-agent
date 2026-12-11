// Private to this browser profile. No network, invites, credentials or recorded voices.
import {recap} from './buddy.mjs?v=16';
const $=id=>document.getElementById(id);
const status=text=>$('notes-status').textContent=text;
let database,selected,resumeUrl,version=0,dirty=false;
const discard=()=>!dirty||confirm('Discard unsaved notebook changes?');
function changed(){dirty=true;status('Unsaved changes · Choose Save notes to keep them.');}
function open(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('fair-private-v1',1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('meetings',{keyPath:'id'});
      req.result.createObjectStore('profile');
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  return database;
}
async function query(store,action,...args){
  const db=await open();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,action.startsWith('get')?'readonly':'readwrite');
    const request=tx.objectStore(store)[action](...args);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
  });
}
const fields=['company','role','points','privateNotes','summary','wechat','email','phone'];
const list=$('notes-list');
function contacts(){
  for(const k of ['wechat','email','phone']){
    const field=$('notes-'+k);
    field.disabled=!$('notes-ok').checked;
    if(field.disabled)field.value='';
  }
}
function clearDraft(){
  $('notes-copy').hidden=$('notes-draft').hidden=true;
  $('notes-draft').value='';
}
function show(m){
  selected=m;dirty=false;
  clearDraft();
  $('notes-detail').hidden=!m;
  $('notes-history').replaceChildren();
  for(const k of fields)$('notes-'+k).value=m?.[k]||'';
  $('notes-ok').checked=!!(m?.email||m?.wechat||m?.phone);contacts();
  if(!m)return;
  list.value=m.id;
  $('notes-summary').value=m.summary??recap(m.lines);
  if(!m.lines.length)$('notes-history').textContent='No captions saved.';
  for(const row of m.lines){
    const p=document.createElement('p');
    const label=document.createElement('strong');
    label.textContent=(row.source==='en'?'You':'HR')+(row.kind==='message'?' · Message':row.kind==='source'?' · Original':' · Interpretation');
    p.append(label,document.createTextNode(row.text));
    p.dataset.peer=String(row.source==='zh');
    $('notes-history').append(p);
  }
}
function title(m){
  return [new Date(m.date).toLocaleString(),m.company,m.role].filter(Boolean).join(' · ');
}
async function refresh(prefer){
  const ticket=++version;
  const [history,resume]=await Promise.all([query('meetings','getAll'),query('profile','get','resume')]);
  if(ticket!==version)return;
  history.sort((a,b)=>b.date-a.date);
  list.replaceChildren(...history.map(m=>new Option(title(m),m.id)));
  if(!history.length)list.add(new Option('No saved meetings',''));
  list.disabled=!history.length;
  show(history.find(m=>m.id===prefer)||history[0]);
  list.onchange=()=>{
    if(!discard()){list.value=selected.id;return;}
    status('');show(history.find(m=>m.id===list.value));
  };
  displayResume(resume);
}
function displayResume(resume){
  if(resumeUrl)URL.revokeObjectURL(resumeUrl);
  $('resume-actions').hidden=!resume;
  $('resume-view').removeAttribute('href');
  if(resume){
    resumeUrl=URL.createObjectURL(resume);
    $('resume-view').href=resumeUrl;
    $('resume-view').textContent='Open résumé · '+resume.name;
  }
}
const fail=()=>status('Could not access local storage. Check browser settings and available space.');
const panel=$('realtime-notes');
export async function openNotebook(prefer){
  panel.showModal();
  panel.scrollTop=0;
  try{await refresh(prefer);}catch{fail();}
}
$('notes-close').onclick=()=>{if(discard())panel.close();};
panel.oncancel=e=>{if(!discard())e.preventDefault();};
panel.onclose=()=>{version++;show(null);status('');};
$('notes-new').onclick=async()=>{
  if(!discard())return;
  status('');
  const entry={date:Date.now(),id:crypto.randomUUID(),lines:[]};
  try{await query('meetings','put',entry);await refresh(entry.id);$('notes-summary').focus();}catch{fail();}
};
$('notes-pdf').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  try{
    if(file.type!=='application/pdf'||file.size>8388608||await file.slice(0,5).text()!=='%PDF-'){
      status('Choose a PDF up to 8 MB.');return;
    }
    await query('profile','put',file,'resume');displayResume(file);status('Résumé saved on this device.');
  }catch{fail();}
};
$('resume-remove').onclick=async()=>{
  if(!confirm('Remove your résumé from this browser?'))return;
  try{await query('profile','delete','resume');displayResume(null);status('Résumé removed.');}catch{fail();}
};
$('notes-delete').onclick=async()=>{
  if(!selected||!confirm('Delete this transcript and its contacts from this browser?'))return;
  try{await query('meetings','delete',selected.id);await refresh();status('Meeting deleted.');}catch{fail();}
};
$('notes-ok').onchange=()=>{contacts();changed();};
for(const k of fields)$('notes-'+k).oninput=()=>{
  changed();
  if(['role','points','company'].includes(k))clearDraft();
};
$('notes-store').onclick=()=>save(false);
$('notes-save').onclick=()=>save(true);
async function save(draft){
  if(!selected||!$('notes-email').reportValidity())return;
  const m={...selected};
  for(const k of fields)m[k]=$('notes-'+k).value.trim();
  try{
    await query('meetings','put',m);
    if(selected?.id!==m.id)return;
    Object.assign(selected,m);
    dirty=fields.some(k=>$('notes-'+k).value.trim()!==m[k]);
    if(dirty){changed();return;}
    list.selectedOptions[0].textContent=title(m);
    if(!draft){status('Notes saved on this device.');return;}
    const topic=m.role?'the '+m.role+' role':'the opportunity';
    const company=m.company?' at '+m.company:'';
    const date=new Date(m.date).toLocaleDateString('en-US',{month:'long',day:'numeric'});
    $('notes-draft').value=['Hello,','Thank you for speaking with me at the job fair on '+date+' about '+topic+company+'.',m.points,'I would be glad to share my résumé and discuss next steps.','Best regards,\nYashwant Bhyri'].filter(Boolean).join('\n\n');
    $('notes-copy').hidden=$('notes-draft').hidden=false;
    status('Details saved. Review and edit the draft before sharing. Nothing sent.');
  }catch{fail();}
};
$('notes-copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('notes-draft').value);status('Copied. Nothing sent.');}
  catch{$('notes-draft').select();status('Copy the selected text.');}
};
export function notebook(){
  const entry={date:Date.now(),id:crypto.randomUUID(),lines:[]};
  const seen=new Set();
  let chain=Promise.resolve(),saved=false,queued=false;
  function persist(){
    if(queued)return;
    queued=true;
    chain=chain.then(()=>{queued=false;return query('meetings','put',entry);}).then(()=>{saved=true;}).catch(()=>{
      saved=false;fail();$('realtime-retention').textContent='Unable to save. Check local storage.';
    });
  }
  return {
    caption(row){
      const key=row.kind+row.turnId+row.source;
      if(!row.final||seen.has(key))return;
      seen.add(key);
      entry.lines.push({source:row.source,kind:row.turnId.startsWith('msg.')?'message':row.kind,text:row.text});
      persist();
    },
    note(text){entry.privateNotes=text;persist();},
    summary(){return recap(entry.lines);},
    async finish(){await chain;return saved?entry.id:null;}
  };
}
