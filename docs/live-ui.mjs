import makeQr from './qrcode-lib.mjs';
import * as lib from './realtime-client.mjs';
import {checkRelay} from './check.mjs';
const $=id=>document.getElementById('realtime-'+id);
const show=(id,visible)=>{if($(id))$(id).hidden=!visible;};
const status=(text,error=false)=>{ $('status').textContent=text;$('status').dataset.error=String(error); };
const base=document.querySelector('meta[name="fair-relay-origin"]').content;
const bridge='https://fair-voice-bridge.pages.dev';
const local=['localhost','127.0.0.1'].includes(location.hostname);
const routes=local?[location.origin]:location.origin===base?[base,bridge]:[bridge,base];
let origin=routes[0], probing, replayText='';
const names={cloud:'Cloudflare AI',omni:'Qwen Omni',translate:'Qwen LiveTranslate'};
let health={},member,client,invite,busy=false,epoch=0,active=false,muted=false,voiceCount=0;
const rows=new Map();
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
const errors={
  configuration:'Provider unavailable. Choose Cloudflare AI. 请选择其他服务。',
  access_required:'Check the private host code. 请检查主持人代码。',
  access_code_required:'Use the separate host code from Worker settings.',
  room_full:'This invite is already in use. 请创建新房间。',
  room_code_invalid:'Check the 20-character room code. 请检查房间代码。',
  room_unavailable:'Invite expired or invalid. 请重新扫码。',
  provider_access:'Check Beijing key, workspace and model permissions.',
  provider_timeout:'Alibaba timed out. Try Cloudflare AI. 连接超时。',
  provider_error:'Alibaba rejected the stream. Check model access or try the free mode.',
  cloud_error:'Cloudflare could not translate. Check the free quota or try again. 翻译失败，请重试。',
  microphone_unavailable:'Allow the mic in Safari or Chrome, or join a new room with keyboard only. 请允许麦克风权限。',
  realtime_not_supported:'Open in Safari or Chrome. 请使用系统浏览器。',
  quota:'Daily limit reached. 已达每日上限。',
  busy:'Service busy. Try again shortly. 请稍后重试。',
  peer_closed:'The other phone disconnected. 对方已断开。',
  session_expired:'10 minutes elapsed. Start another room. 请重新创建房间。',
};
function problem(e){
  status(errors[e?.code]||'Connection failed · 连接失败 ('+(e?.code||'network')+'). Reopen the room or use offline phrases.',true);
}
function update(){
  show('alternate',!health.cloud&&location.origin!==bridge&&!member);
  const mode=$('engine').value, paid=mode!=='cloud';
  const ok=paid?health.qwen:health.cloud;
  show('private',paid&&ok);
  $('create').disabled=busy||!ok;
  for(const id of ['join','check','sample'])if($(id))$(id).disabled=busy;
  $('engine').disabled=busy;
  $('code').disabled=busy;
  $('start').disabled=!member||!$('consent').checked||!!client;
  show('setup',!member);show('controls',!!member);
  show('choices',!client);
  show('mute',active&&!$('keyboard').checked);
  show('form',active&&member?.mode==='cloud');
  show('invitation',member?.role==='en'&&!active);
  $('mute').textContent=muted?'Unmute · 取消静音':'Mute · 静音';
}
function info(){
  const mode=$('engine').value;
  if($('code').value)status('邀请已就绪，请点击加入房间。 Tap Join room.');
  else if(mode==='cloud')status(health.cloud?'Translate after each pause. Phone voice + captions · 停顿后自动翻译，语音朗读并显示字幕。':'Free translator unavailable. Check your network. 请检查网络。',!health.cloud);
  else if(!health.qwen)status('Qwen needs three Cloudflare secrets. Select Cloudflare AI to talk now. 请选择免费模式。',true);
  else status(names[mode]+' · Continuous audio. Alibaba usage charges apply. 阿里云实时口译，按量计费。');
  update();
}
async function refresh(){
  if(probing)return probing;
  probing=Promise.any(routes.map(async url=>{
    const res=await fetch(url+'/rt/health',{cache:'no-store',signal:AbortSignal.timeout(8500)});
    if(!res.ok)throw Error();
    const result=await res.json();
    if(result.version!==2)throw Error();
    return {url,result};
  })).then(({url,result})=>{
    if(!member){origin=url;health=result;if(!busy)info();}
  }).catch(()=>{if(!member&&!busy){health={};update();problem();}}).finally(()=>{probing=null;});
  return probing;
}
function reset(){
  ++epoch;
  const old=client; client=null;member=null;busy=active=muted=false;
  old?.stop();
  if(voiceCount)window.speechSynthesis?.cancel();
  voiceCount=0;replayText='';show('replay',false);
  if($('alternate'))$('alternate').href=bridge+'/#talk';
  $('access').value=$('text').value=$('code').value='';
  $('headphones').checked=$('keyboard').checked=$('consent').checked=false;
  $('qr').replaceChildren();$('caption').replaceChildren();rows.clear();
  show('host',true);update();
}
async function setup(host){
  if(busy||member)return;
  const mine=++epoch;busy=true;update();status('Connecting… 正在连接…');
  try{
    await probing;
    if(mine!==epoch)return;
    const mode=$('engine').value;
    const m=host?await lib.createRealtimeRoom(origin,{mode,accessCode:$('access').value.trim()}):
      await lib.joinRealtimeRoom(origin,$('code').value.trim());
    if(mine!==epoch)return;
    if(!Object.hasOwn(names,m.mode))throw Error();
    member=m;
    $('access').value='';
    if(host){
      // Prefer an invite on the reachable endpoint, including when the host
      // used a cache-busted GitHub Pages URL.
      invite=lib.realtimeInvite(origin,m.code);
      renderQr(invite);$('number').textContent=m.code;
    }
    const cloud=m.mode==='cloud';
    $('keyboard').parentElement.hidden=!cloud;
    $('disclosure').textContent=cloud?
      'I agree to Cloudflare processing speech or text and sharing captions and translation with my partner. 我同意由 Cloudflare 处理语音或文字，并与对方共享字幕和译文。':
      'I agree to stream via Cloudflare to Alibaba and share captions and translation. 我同意通过 Cloudflare 向阿里云发送语音，并与对方共享字幕和译文。';
    status(names[m.mode]+(host?' · Scan within 3 min. Both tap Connect. 请扫码，双方点击连接。':' · 我说普通话。请同意后连接。'));
    $('sheet').scrollTop=0;
  }catch(e){if(mine===epoch)problem(e);}
  finally{if(mine===epoch){busy=false;update();}}
}
function speak(text){
  replayText=text;show('replay',true);
  if(!window.speechSynthesis||!client){status('System voice unavailable · 请查看字幕。',true);return;}
  const mine=epoch,utterance=new SpeechSynthesisUtterance(text);
  utterance.lang=member.role==='zh'?'zh-CN':'en-US';
  const voices=speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===member.role);
  const voice=voices.find(v=>v.lang===utterance.lang&&v.localService)||voices.find(v=>v.lang===utterance.lang)||voices[0];
  if(voice)utterance.voice=voice;
  voiceCount++;client.setSpeaking(true);
  let done=false;
  const finish=()=>{
    if(done||epoch!==mine)return;
    done=true;
    if(--voiceCount===0)client?.setSpeaking(false);
  };
  utterance.onend=finish;
  utterance.onerror=()=>{finish();if(epoch===mine)status('Voice unavailable. Read captions below. 请查看字幕。',true);};
  setTimeout(finish,20000);
  try{speechSynthesis.speak(utterance);}catch{finish();}
}
function caption(f){
  const key=f.source+f.kind+f.turnId;
  let p=rows.get(key);
  if(!p){
    if(rows.size>=40){const [id,first]=rows.entries().next().value;rows.delete(id);first.remove();}
    p=document.createElement('p');rows.set(key,p);$('caption').append(p);
  }
  p.dataset.peer=String(f.source!==member.role);p.dataset.kind=f.kind;
  p.lang=(f.kind==='source')===(f.source==='zh')?'zh-Hans':'en';
  p.textContent=f.text;
  $('caption').scrollTop=$('caption').scrollHeight;
  if(member.mode==='cloud'&&f.final&&f.kind==='translation'&&f.source!==member.role)speak(f.text);
}
function start(){
  if(client||!member||!$('consent').checked)return;
  const mine=++epoch;
  const textOnly=$('keyboard').checked;
  if(member.mode==='cloud'&&window.speechSynthesis){
    try{speechSynthesis.speak(new SpeechSynthesisUtterance(' '));}catch{}
  }
  client=lib.createRealtimeClient({
    relay:origin,member,textOnly,echoGuard:!$('headphones').checked,
    onState(s){
      if(mine!==epoch)return;
      if(s.phase==='ended'){reset();status('Room closed · 已结束');return;}
      if(s.phase==='error')return;
      active=s.phase==='live';
      const label=active?(textOnly?'Keyboard · 键盘':muted?'Muted · 已静音':s.capturing?'Listening · 正在聆听':'Playing · 正在播放'):
        s.phase==='waiting_for_peer'?'Waiting for both phones · 等待双方连接':s.phase==='requesting_microphone'?'Allow microphone · 请允许麦克风':'Connecting… 正在连接…';
      status(names[member.mode]+' · '+label);
      update();
    },
    onTranscript:f=>{if(mine===epoch)caption(f);},
    onError:e=>{if(mine===epoch){reset();problem(e);}},
  });
  update();void client.start();
}
// An older cached shell can predate all realtime controls.
if(!$('engine')||!$('form')){
  const next=new URL(location.href);
  if(next.searchParams.get('v')!=='4'){
    next.searchParams.set('v','4');
    location.replace(next.href);
  }else status('Refresh to load the new app. 请刷新。',true);
}else{
if($('replay'))$('replay').onclick=()=>{if(replayText)speak(replayText);};
$('engine').onchange=info;
$('create').onclick=()=>setup(true);
$('join').onclick=()=>setup(false);
$('consent').onchange=update;
$('start').onclick=start;
$('stop').onclick=()=>{reset();status('Room closed · 已结束');};
$('mute').onclick=()=>{muted=!muted;client?.setMuted(muted);update();};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(invite);status('Invite copied · 邀请已复制');}
  catch{status('Scan the QR or use the code. 请扫码或输入代码。');}
};
$('form').onsubmit=e=>{
  e.preventDefault();
  if(!$('send').disabled&&$('text').value.trim()&&client?.sendText($('text').value.trim())){
    $('text').value='';$('send').disabled=true;
    setTimeout(()=>$('send').disabled=false,1100);
  }
};
if($('sample'))$('sample').onclick=async()=>{
  if(busy||member)return;
  const mine=++epoch;busy=true;update();status('Translating a synthetic English recording through Cloudflare. Mic off. 正在翻译示例，未开启麦克风。');
  try{
    await probing;
    const {checkSpeech}=await import('./voice-check.mjs');
    if(mine!==epoch)return;
    const result=await checkSpeech(origin);
    if(mine===epoch)status(result);
  }catch(e){if(mine===epoch)problem(e);}
  finally{if(mine===epoch){busy=false;update();}}
};
$('check').onclick=async()=>{
  if(busy||member)return;
  const mine=++epoch;busy=true;update();status('Testing two sockets without a mic… 正在测试…');
  try{await probing;await checkRelay(origin);if(mine===epoch)status('Passed · Audio data crossed both ways. No microphone or AI used. 双向音频传输正常。');}
  catch{if(mine===epoch)problem();}
  finally{if(mine===epoch){busy=false;update();}}
};
$('sheet').addEventListener('close',()=>{reset();info();});
window.addEventListener('pagehide',reset);
const code=lib.realtimeRoomFromInvite(location.href);
if(code){
  if($('alternate'))$('alternate').href=lib.realtimeInvite(bridge,code);
  $('code').value=code;show('host',false);
  history.replaceState(null,'',location.pathname+location.search);
  $('sheet').showModal();
}else if(location.hash==='#talk')$('sheet').showModal();
document.querySelectorAll('[data-sheet="realtime-sheet"]').forEach(b=>b.addEventListener('click',refresh));
update();void refresh();
}
