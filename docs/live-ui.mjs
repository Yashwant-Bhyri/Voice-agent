import makeQr from './qrcode-lib.mjs';

const $ = id => document.getElementById('realtime-' + id);
const control = (id,on) => { const el=$(id); if(el) el.disabled=!on; };
const show = (id,visible) => { const el=$(id); if(el) el.hidden=!visible; };
const status = text => { if($('status')) $('status').textContent=text; };
const config = document.querySelector('meta[name="fair-relay-origin"]')?.content || '';
const errors = {
 access_required:'Private relay access code not accepted.',
 origin_not_allowed:'This GitHub Pages site is not authorized by the relay.',
 room_unavailable:'Room unavailable or expired. Ask the host for a new invite.',
 room_full:'Both seats in this room are already taken.',
 microphone_denied:'Microphone not available. Open in Safari or Chrome and allow access.',
 relay_unavailable:'Cannot reach the realtime relay.',
};
const phases = {
 idle:'Ready. Both people must consent and connect.',
 preparing_audio:'Preparing audio…',
 connecting:'Connecting to the realtime relay…',
 waiting_for_peer:'Waiting for the other phone and Alibaba…',
 requesting_microphone:'Allow microphone access when prompted.',
 live:'Streaming to your partner through Alibaba.',
 ended:'Conversation ended. Microphone is off.',
 error:'Connection stopped. Microphone is off.',
};
let lib, client, member, busy=false, generation=0, active=false, playbackMuted=false;
const rows = new Map();
function update() {
 control('create', !busy && !client);
 control('join', !busy && !client);
 control('start', Boolean(member && $('consent')?.checked && !busy && !client));
 control('mute', Boolean(client && active));
 control('stop', Boolean(client));
}
function describeError(error) {
 status(errors[error?.code] || 'Realtime failed ('+(typeof error?.code==='string' && /^[a-z_]{1,64}$/.test(error.code) ? error.code : 'connection')+'). Check relay and microphone, or use Phrases.');
}
function renderQr(value) {
 const target=$('qr');
 if (!target) return;
 target.replaceChildren();
 try {
  const code=makeQr(0,'M'); code.addData(value); code.make();
  const n=code.getModuleCount(), ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox',`-4 -4 ${n+8} ${n+8}`);
  svg.setAttribute('width','170'); svg.setAttribute('height','170');
  svg.setAttribute('aria-label','Realtime join QR code'); svg.setAttribute('role','img');
  const rect=document.createElementNS(ns,'rect');
  for(const [k,v] of Object.entries({x:-4,y:-4,width:n+8,height:n+8,fill:'#fff'})) rect.setAttribute(k,v);
  const ink=document.createElementNS(ns,'path'); let path='';
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(code.isDark(y,x)) path+=`M${x} ${y}h1v1h-1z`;
  ink.setAttribute('d',path);ink.setAttribute('fill','#111');
  svg.append(rect,ink);target.append(svg);
 } catch { /* Invite text is still available. */ }
}
async function setup(create) {
 if (busy || client) return;
 const value=create?$('access').value.trim():$('code').value.trim();
 if (!value) {status(create?'Enter the private relay code first.':'Enter the room code shown on the other phone.');return;}
 const attempt=++generation;
 busy=true; update();
 status(create?'Creating a private room…':'Joining the room…');
 try {
  const joined=create?await lib.createRealtimeRoom(config,{accessCode:value}):await lib.joinRealtimeRoom(config,value);
  if (attempt!==generation || !$('sheet').open) return;
  member=joined;
  $('access').value='';
  $('code').value=member.code;
  const invite=lib.realtimeInvite(location.href,member.code);
  if(create){$('invite').href=invite;show('invite',true);show('copy',true);renderQr(invite);}
  else {show('invite',false);show('copy',false);$('qr')?.replaceChildren();}
  show('controls',true);
  status((create?'Send this invite to the other phone. ':'Joined. ')+'Consent and connect the mic on each phone.');
 } catch(error) {if(attempt===generation)describeError(error);}
 finally {if(attempt===generation){busy=false;update();}}
}
function caption(frame) {
 if(!frame || !['source','translation'].includes(frame.kind) || !['en','zh'].includes(frame.source) ||
    typeof frame.text!=='string' || !frame.text || !$('caption')) return;
 const id=frame.source+':'+frame.kind+':'+String(frame.turnId??'latest');
 let line=rows.get(id);
 if(!line) {
  if(rows.size>=40){const [old,el]=rows.entries().next().value;el.remove();rows.delete(old);}
  line=document.createElement('p');rows.set(id,line);$('caption').append(line);
 }
 const target=frame.source==='en'?'zh':'en';
 line.lang=(frame.kind==='translation'?target:frame.source)==='zh'?'zh-Hans':'en';
 line.textContent=(frame.kind==='translation'?'Translation · ':'Original · ')+frame.text.slice(0,1800);
}
function clearClient(releaseMember=false) {
 const current=client;
 ++generation;client=null;active=false;busy=false;playbackMuted=false;
 try {current?.stop();} catch {}
 if(releaseMember) {
  member=null;$('consent').checked=false;
  show('controls',false);show('invite',false);show('copy',false);
  $('qr')?.replaceChildren();$('caption')?.replaceChildren();rows.clear();
 }
 update();
}
function start() {
 if(!member || !$('consent').checked || client) return;
 const mine=++generation;
 try {
  const streaming=lib.createRealtimeClient({
   relay:config, member, echoGuard:!$('headphones')?.checked,
   onState(state) {
    if(mine!==generation)return;
    active=state.phase==='live';
    status(state.phase==='live' && state.mode!=='alibaba' ? 'Mock test stream. Not connected to Alibaba.' :
      phases[state.phase]||'Connecting…');
    update();
    if(state.phase==='ended'||state.phase==='error') {
     // The client reports terminal onState before its typed onError. Let that
     // callback show a safe reason before discarding the old generation.
     queueMicrotask(()=>{if(mine===generation)clearClient(true);});
    }
   },
   onTranscript:frame=>{ if(mine===generation)caption(frame); },
   onError:error=>{ if(mine===generation)describeError(error); },
  });
  client=streaming;
  update();
  // Invoked directly in the tap handler for browser audio playback permission.
  Promise.resolve(streaming.start()).catch(error=>{
   if(mine===generation){clearClient(true);describeError(error);}
  });
 } catch(error) {clearClient(true);describeError(error);}
}
async function initialize() {
 if(!$('sheet')) return;
 if(!config){status('Practice only. The secure realtime relay has not been deployed or configured for this page.');return;}
 try { lib=await import('./realtime-client.mjs'); }
 catch {status('Realtime browser module unavailable. Use Phrases or practice turns.');return;}
 show('setup',true);
 status('Start a room or join from the other phone. Neither microphone starts until both people agree.');
 $('create').addEventListener('click',()=>void setup(true));
 $('join').addEventListener('click',()=>void setup(false));
 $('consent').addEventListener('change',()=>{
  if(!$('consent').checked && client){clearClient(true);status('Consent withdrawn. Microphone off.');}
  update();
 });
 $('start').addEventListener('click',start);
 $('mute').addEventListener('click',()=>{
  if(!client) return;playbackMuted=!playbackMuted;
  client.setMuted(playbackMuted);$('mute').textContent=playbackMuted?'Unmute · 取消静音':'Mute · 静音';
 });
 $('stop').addEventListener('click',()=>{
  clearClient(true);status('Conversation ended. Microphone is off.');
 });
 $('copy').addEventListener('click',async ()=>{
  try {await navigator.clipboard.writeText($('invite').href);status('Invite copied, not sent.');}
  catch {status('Copy the room code or use the QR instead.');}
 });
 $('sheet').addEventListener('close',()=>{
  if(client || busy){clearClient(true);status('Conversation ended. Microphone is off.');}
 });
 window.addEventListener('pagehide',()=>clearClient(true));
 const code=lib.realtimeRoomFromInvite(location.href);
 if(code){$('code').value=code;if(typeof $('sheet').showModal==='function'&&!$('sheet').open)$('sheet').showModal();}
 update();
}
void initialize();
