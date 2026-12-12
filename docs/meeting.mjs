import {setupCues} from "./cues.mjs?v=21";
import {notebook,openNotebook} from './notebook.mjs?v=16';
import {meetingTones} from './buddy.mjs?v=16';
import makeQr from './qrcode-lib.mjs';
import * as lib from './realtime-client.mjs?v=21';
import {checkRelay} from './check.mjs?v=14';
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
async function syncIntroduction(parts){
  const info=$('import-status');
  const code=$('access').value.trim();
  if(!/^[!-~]{8,128}$/.test(code)||/^sk-/i.test(code)){
    info.textContent='Select Qwen and enter your private host code above first.';return;
  }
  if(!parts&&!confirm('Delete the synced introduction? The copy on this device will remain.'))return;
  $('sync').disabled=$('unsync').disabled=true;
  try{
    const res=await fetch(origin+'/rt/introduction',{method:'POST',credentials:'omit',
      redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000),
      headers:{'Content-Type':'application/json','X-Fair-Access-Code':code},
      body:JSON.stringify(parts?{parts}:{remove:true})});
    if(!res.ok)throw Error();
    info.textContent=parts?'Saved. Your next Qwen host sign-in will load these parts.':'Synced introduction deleted.';
  }catch{info.textContent='Could not sync. Check your code and connection. Your local copy is unchanged.';}
  finally{$('sync').disabled=$('unsync').disabled=false;}
}
$('unsync').onclick=()=>syncIntroduction(null);
const deliveries=new Map();
const preloadIntroduction=setupCues($,syncIntroduction,sendPart);
const preview=/^#intro=([A-Za-z0-9_-]{1,12000})$/.exec(location.hash);
if(preview){
  history.replaceState(null,'',location.pathname+location.search+'#talk');
  void preloadIntroduction(preview[1],true);
}
const rows=new Map();
let book=null,saveLine=false,pad=false,localClip,stopMicTest,reviewId,chimes=true;
const tones=meetingTones();
$('chimes').onclick=()=>{chimes=!chimes;$('chimes').setAttribute('aria-pressed',String(chimes));};
$('library').onclick=()=>openNotebook();
$('review').onclick=()=>openNotebook(reviewId);
$('buddy').onclick=()=>{
  pad=!pad;
  $('highlights').textContent=book?.summary()||'';
  update();
  if(pad)$('jot').focus();
  else if(cc)$('caption').scrollTop=$('caption').scrollHeight;
};
$('jot').oninput=()=>{
  if(!active||member?.role!=='en')return;
  book??=notebook();book.note($('jot').value);
};
function selectGuest(guest){
  if(member||busy)return;
  show('checkstatus',false);
  show('host',!guest);
  if(guest){$('access').value=$('expected').value='';$('tests').open=false;}
  else $('code').value='';
  info();
}
$('hosttab').onclick=()=>selectGuest(false);
$('guesttab').onclick=()=>selectGuest(true);
function clearTest(){
  stopMicTest?.();
  const audio=$('playtest');
  audio.pause();audio.hidden=true;
  audio.removeAttribute('src');
  if(localClip)URL.revokeObjectURL(localClip);
  localClip=null;
}
function playClip(blob){
  const audio=$('playtest');
  localClip=URL.createObjectURL(blob);
  audio.src=localClip;audio.hidden=false;
}
$('mictest').onclick=async()=>{
  if(busy||member)return;
  const mine=++epoch,result=$('result');
  clearTest();busy=true;update();result.dataset.error='false';
  result.textContent='Allow microphone access for a local four-second test.';
  let stream,timeout;
  const release=()=>{clearTimeout(timeout);stream?.getTracks().forEach(t=>t.stop());};
  stopMicTest=release;
  try{
    if(!window.MediaRecorder)throw Error();
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
    if(epoch!==mine)return;
    const recorder=new MediaRecorder(stream);
    const chunks=[];
    result.textContent='Speak now · Recording locally for 4 seconds…';
    await new Promise((resolve,reject)=>{
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onstop=resolve;recorder.onerror=reject;
      recorder.start();timeout=setTimeout(()=>{if(recorder.state==='recording')recorder.stop();release();},4000);
    });
    if(epoch!==mine)return;
    if(!chunks.length)throw Error();
    playClip(new Blob(chunks,{type:recorder.mimeType||chunks[0].type}));
    result.textContent='Listen for clear speech. Close tests to discard the recording.';
    await $('playtest').play().catch(()=>{});
  }catch{
    if(epoch===mine){result.textContent='Check microphone permission and try Safari or Chrome.';result.dataset.error='true';}
  }finally{
    release();
    if(epoch===mine){busy=false;stopMicTest=null;update();}
  }
};
$('tests').ontoggle=()=>{
  if(!$('tests').open){
    if(stopMicTest){++epoch;busy=false;stopMicTest();stopMicTest=null;update();}
    if(localClip)$('result').textContent='';
    clearTest();
  }
};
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
  sample_timeout:'No complete translation and audio received. Check provider access and try again.',
  provider_closed:'Qwen closed the voice socket. Run Check Qwen connection.',
  provider_transport:'The voice connection dropped. Run Check Qwen connection.',
  provider_finished:'Qwen ended the voice session. Run Check Qwen connection.',
  provider_policy:'Qwen refused this connection. Check access and usage limits in Model Studio.',
  provider_model_request:'HTTP 400 · The response mentions the model. Confirm access to the selected realtime model in Beijing.',
  provider_ws_headers:'HTTP 400 · The gateway rejected the WebSocket handshake headers. Report this to the relay maintainer.',
  provider_gateway_400:'HTTP 400 · The gateway returned an HTML error page. Compare the Beijing API Host before another meeting.',
  provider_request_400:'HTTP 400 · The endpoint rejected the request without a recognized cause. Compare the Beijing API Host in Audio & connection tests.',
  provider_unavailable:'Run Check Qwen connection to diagnose the relay.',
  provider_network:'The relay could not reach Beijing. Compare the API Host in the connection test.',
  provider_tls:'Secure connection to Beijing failed. Check the workspace host and try later.',
  provider_dns:'Beijing host could not be resolved. Compare the API Host in the connection test.',
  provider_session_timeout:'WebSocket connected, but Qwen did not confirm the session in time.',
  provider_settings:'Qwen rejected the session settings. Check the selected model and audio options.',
  provider_key:'Alibaba returned 401. Check the Beijing API key in the Worker.',
  provider_forbidden:'Alibaba returned 403. Check model permissions, service activation and IP restrictions.',
  provider_missing:'Alibaba returned 404. Check the Beijing workspace host and model availability.',
  provider_workspace:'The gateway reported a workspace issue. Check the Beijing key and model permissions.',
  provider_workspace_hint:'HTTP 400 · The response mentions the workspace without identifying the cause.',
  provider_workspace_missing:'Alibaba could not find the workspace. Check that it is active in Beijing.',
  provider_workspace_denied:'Workspace access denied. Verify that the Worker key has access to this Beijing workspace.',
  provider_endpoint_denied:'Endpoint access denied. Verify the Beijing workspace and access to the selected realtime model.',
  provider_endpoint_invalid:'Alibaba rejected the endpoint. Verify the Beijing API Host and realtime route.',
  provider_model_denied:'Model access denied. Check the selected realtime model permission for the Beijing API key.',
  provider_model:'Model unavailable. Check access to the selected realtime model in Beijing.',
  provider_runtime:'The Worker could not start the upstream socket. Check the Worker deployment.',
  provider_upgrade:'The Beijing endpoint did not accept a WebSocket connection.',
  provider_protocol:'The relay received an invalid Qwen event.',
  workspace_mismatch:'The API Host differs from the deployed workspace. Update DASHSCOPE_WORKSPACE_ID in Cloudflare.',
  workspace_format:'Use the Beijing Base URL or its first label (ws-… or llm-…). Never enter an API key.',
  check_quota:'Daily connection checks used up. Meeting quota is separate.',
  room_request_failed:'Cannot reach the meeting service. Check both directions or reload.',
  room_request_timeout:'The meeting service timed out. Check your network and try again.',
  relay_timeout:'This phone could not reconnect in 60 seconds. Check your network and create a new room. 本机重连超时，请重新建会。',
  phone_timeout:'The other phone did not return within 60 seconds. Create a new room. 对方重连超时，请重新建会。',
  room_lost:'The relay no longer has this room. Start a new meeting. 房间已失效，请重新建会。',
  relay_disconnected:'Meeting socket disconnected. Run Check both directions.',
  input_limit:'Audio arrived too fast. Reload both phones and start a new room. 音频数据过快，请双方刷新并重新建会。',
  invite_expired:'Invite expired after 3 minutes. Create another room. 邀请已过期。',
  provider_quota:'Check Alibaba balance, quota and rate limits.',
  audio_context_closed:'The phone closed audio. Start a new room. 手机已关闭音频，请重新创建房间。',
  realtime_audio_unavailable:'Open in Safari or Chrome and enable audio. 请允许音频权限。',
  configuration:'Provider unavailable. Choose Cloudflare AI. 请选择其他服务。',
  host_cooldown:'Too many incorrect host codes. Try again in 10 minutes, or use free mode.',
  access_required:'Check the private host code. 请检查主持人代码。',
  access_code_required:'Enter your Cloudflare host code (8 characters minimum). No spaces or API keys.',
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
  session_expired:'Session expired. Start another room. 请重新创建房间。',
};
function message(e){
  const recovery=/^recovery_(en|zh)_provider_([a-z0-9_]+)$/.exec(e?.code);
  if(recovery){
    const direction=recovery[1]==='en'?'EN → 中文':'中文 → EN';
    return direction+' · Could not restore audio ('+recovery[2]+'). Start a new meeting. 语音恢复失败，请重新建会。';
  }
  if(e?.code==='provider_http_400')return 'HTTP 400 · WebSocket rejected before audio. Compare the Beijing API Host in Audio & connection tests. 请检查北京业务空间。';
  const http=/^provider_http_([1-5]\d\d)$/.exec(e?.code);
  if(http)return 'Beijing WebSocket returned HTTP '+http[1]+'. '+(http[1][0]==='5'?'Retry later or choose Cloudflare AI.':'Check the selected model and API Host.');
  return Object.hasOwn(errors,e?.code)?errors[e.code]:null;
}
function problem(e){
  status(message(e)||'Connection failed · 连接失败 ('+(e?.code||'network')+'). Reopen the room or use offline phrases.',true);
}
let sound=true,cc=true,timer,checkController,voiceGeneration=0,checked=false,manual=false;
const activities={},hot={};
const pausedStreams=new Set();
let recoveryTimer,linkPaused=false,routeStats;
function displayRoute(){
  if(!routeStats)return;
  const r=routeStats;
  $('stats').textContent=[
    r.route+' · '+r.phase,
    'Mic frames sent: '+r.sentFrames+' · skipped: '+r.droppedInput,
    r.mode==='cloud'?'Cloud translation uses device speech.':'Audio chunks queued for playback: '+r.receivedChunks+' · skipped: '+r.droppedOutput,
    r.lossReason?'Last socket interruption: '+r.lossReason:''
  ].filter(Boolean).join('\n');
}
$('route').ontoggle=displayRoute;
function recovery({role,paused}){
  clearTimeout(recoveryTimer);
  if(paused)pausedStreams.add(role);else pausedStreams.delete(role);
  const banner=$('checkstatus');
  show('checkstatus',true);
  banner.dataset.error=String(!!pausedStreams.size);
  if(pausedStreams.size){
    const route=pausedStreams.size===2?'EN ⇄ 中文':pausedStreams.has('en')?'EN → 中文':'中文 → EN';
    banner.textContent=route+' · Reconnecting audio. Pause this direction. 语音重连中，请稍候。';
  }else{
    banner.textContent='Audio restored. Please repeat anything that cut out. 语音已恢复，请重复中断的内容。';
    recoveryTimer=setTimeout(()=>show('checkstatus',false),7000);
  }
  update();
}
const labels={
  en:{joined:'Connected',listening:'Mic on',typing:'Keyboard',muted:'Muted',speaking:'Speaking',writing:'Message sent'},
  zh:{joined:'已连接',listening:'麦克风已开',typing:'键盘',muted:'已静音',speaking:'正在说话',writing:'已发送'}
};
function person(role){
  const self=role===(member?.role||($('host').hidden?'zh':'en'));
  show(role+'-self',self);
  if(pausedStreams.has(role)){
    $(role).dataset.hot='false';
    $(role+'-state').textContent=role==='en'?'Reconnecting…':'重连中…';
    return;
  }
  const state=hot[role]?.action||activities[role];
  $(role).dataset.hot=String(!!hot[role]);
  $(role+'-state').textContent=labels[role][state]||
    (member&&!self?(role==='zh'?'等待加入':'Waiting'):(role==='zh'?'Guest · 嘉宾':'Host'));
}
function presence({role,activity}){
  if(activity==='joined'&&role!==member?.role)tones.join(chimes&&sound);
  clearTimeout(hot[role]?.timeout);
  delete hot[role];
  if(activity==='speaking'||activity==='writing'){
    hot[role]={action:activity,timeout:setTimeout(()=>{delete hot[role];person(role);},activity==='speaking'?650:1400)};
  }else activities[role]=activity;
  person(role);
}
function startClock(){
  const start=Date.now();
  const tick=()=>{
    const t=Math.floor((Date.now()-start)/1000);
    if($('route').open)displayRoute();
    $('clock').textContent=[Math.floor(t/60),t%60].map(x=>String(x).padStart(2,'0')).join(':');
  };
  tick();timer=setInterval(tick,1000);
  $('sheet').scrollTop=0;
}
function toggle(id,value,text){
  $(id).setAttribute('aria-pressed',String(value));
  $(id).querySelector('span').textContent=text;
}
function update(){
  const mode=member?.mode||$('engine').value, paid=mode!=='cloud';
  const ok=paid?health.qwen:health.cloud;
  const guest=member?member.role==='zh':$('host').hidden;
  const online=!!health.version;
  show('joinbox',guest);
  $('hosttab').setAttribute('aria-pressed',String(!guest));
  $('guesttab').setAttribute('aria-pressed',String(guest));
  $('hosttab').disabled=$('guesttab').disabled=busy;
  show('preflight',paid&&health.qwenCheck);
  show('quickcheck',paid&&health.qwenCheck&&ok);
  show('checkhint',paid&&health.qwenCheck&&ok);
  $('quickcheck').disabled=busy||!ok;
  $('probe').disabled=busy||!ok;
  $('expected').disabled=busy;
  $('library').disabled=busy;
  show('review',!!reviewId&&!member&&!guest);
  show('buddy',active&&!guest);
  show('pad',active&&pad&&!guest);
  $('buddy').setAttribute('aria-pressed',String(pad));
  $('sheet').dataset.stage=active?'active':member?'joining':'lobby';
  $('network').dataset.ok=String(online&&!linkPaused);
  $('network').textContent=linkPaused||pausedStreams.size?'Reconnecting · 重连中':active?'Live · 通话中':online?'Online':checked?'Offline':'Connecting';
  $('panel-title').textContent=active?(pad?'Meeting notes':cc?'Captions · 字幕':'Voice meeting · 语音会议'):
    member?(guest?'准备加入会议':'Invite your guest'):guest?'加入会议':'Start a meeting';
  $('eyebrow').textContent=active?'IN MEETING':member?'GET READY':'VOICE MEETING';
  $('model').textContent=guest&&!member?'Two participants':names[mode];
  person('en');person('zh');
  show('alternate',!online&&checked&&location.origin!==bridge&&!member);
  show('config',paid&&!ok);
  for(const [id,key] of Object.entries({workspace:'workspace',key:'key',hostflag:'host'})){
    const set=health.settings?.[key];
    $(id).textContent=set?'Set':set===false?(key==='host'&&health.hostEntered?'Check format':'Missing or invalid'):'Unknown';
    $(id).dataset.ok=String(!!set);
  }
  show('private',paid&&ok);
  if(!ok&&paid)$('access').value='';
  $('create').disabled=busy||!ok;
  for(const id of ['join','check','engine','code','recheck','access','mictest'])$(id).disabled=busy;
  $('sample').disabled=busy||!ok;
  $('sample').textContent=paid?'Test both Qwen voices · Billable':'Test sample speech';
  $('samplehint').textContent=paid?'Generated English → Mandarin → English. Uses one billable Alibaba meeting. Mic stays off.':'Uses a generated voice. Your mic stays off.';
  $('start').disabled=!member||!$('consent').checked||!!client;
  show('setup',!member);show('controls',!!member);
  show('bar',!!member);show('practice',!member);show('tests',!guest);show('library',!guest);
  show('retention',active);
  show('duplex',!$('keyboard').checked);
  show('audiohint',!$('keyboard').checked);
  show('choices',!client);
  show('mute',active&&!$('keyboard').checked);
  show('cc',active);show('sound',active);show('clock',active);
  show('dialogue',active&&cc&&!pad);show('replay',!!replayText&&sound);
  show('profile',!guest&&!member);
  const stock=$('stock');
  if(member&&stock.parentNode!==$('controls'))$('controls').append(stock);
  if(!member&&stock.parentNode!==$('setup'))$('profile').before(stock);
  show('stock',!guest&&!active);
  show('parts',active&&!guest&&$('cues').dataset.loaded==='true');
  for(const button of $('parts-buttons').children)button.disabled=linkPaused||button.dataset.state==='pending';
  show('load',active&&!guest&&!pad&&$('cues').dataset.loaded!=='true');
  $('send').disabled=linkPaused;
  if(linkPaused)$('hint').textContent='Reconnecting. Draft kept. · 重连中，草稿已保留。';
  show('form',active&&!pad);
  show('hint',active&&!pad);
  show('cues',active&&!guest&&!pad);
  show('translate',active&&!pad&&mode==='cloud');
  $('send').textContent=guest?'发送':'Send';
  show('invitation',member?.role==='en'&&!active);
  toggle('mute',muted,guest?(muted?'取消静音':'静音'):(muted?'Unmute':'Mute'));
  toggle('sound',sound,guest?(sound?'扬声器':'声音已关'):(sound?'Speaker':'Sound off'));
  toggle('cc',cc&&!pad,guest?(cc?'字幕':'字幕已关'):(cc?'Captions':'CC off'));
  $('stop').querySelector('span').textContent=guest?'离开':'Leave';
}
function info(){
  const mode=$('engine').value;
  if($('host').hidden&&!$('code').value)status('输入邀请代码。 Enter the invitation code from your host.');
  else if($('code').value)status('请点击加入会议。 Tap Join meeting.');
  else if(mode==='cloud')status(health.cloud?'Speak naturally. You’ll hear a translation after each pause.':'Check your network or use the offline phrases.',!health.cloud);
  else if(!health.qwen)status(health.hostEntered&&!health.settings?.host?'Replace FAIR_ACCESS_CODE with 8 random characters, deploy, then check again.':'Finish setup below or choose Cloudflare AI for free.',true);
  else status(mode==='omni'?'Speak English. Your guest hears Mandarin, and you hear their replies in English.':'Continuous translation. Alibaba usage charges apply.');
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
    if(!member){origin=url;health=result;checked=true;if(!manual&&!busy)$('engine').value=health.qwen?'omni':'cloud';if(!busy)info();}
  }).catch(()=>{if(!member&&!busy){checked=true;health={};update();problem();}}).finally(()=>{probing=null;});
  return probing;
}
function reset(){
  ++epoch;linkPaused=false;
  for(const item of deliveries.values())clearTimeout(item.timer);
  deliveries.clear();
  $('parts-label').textContent='Tap to send to HR';
  for(const [index,button] of [...$('parts-buttons').children].entries()){
    delete button.dataset.state;button.textContent='Send Part '+(index+1);
  }
  clearTimeout(recoveryTimer);pausedStreams.clear();
  show('resume',false);
  $('resume').disabled=false;
  $('resume').textContent='Resume audio · 恢复音频';
  tones.leave(chimes&&sound);
  show('checkstatus',false);
  const finished=book,at=epoch;
  book=null;pad=false;
  $('text').rows=2;$('translate').disabled=false;
  $('jot').value=$('highlights').textContent=$('expected').value='';
  $('length').textContent='No time limit · 不限时';$('length').dataset.warn='false';
  if(finished)finished.finish().then(id=>{
    if(at!==epoch||member)return;
    reviewId=id;update();
    if(!id&&$('status').dataset.error!=='true')status('No notes saved. Check local storage or caption consent.');
  });
  const old=client; client=null;member=null;busy=active=muted=false;
  old?.stop();
  clearInterval(timer);timer=null;
  checkController?.abort();clearTest();saveLine=null;
  $('save').checked=false;
  for(const role of ['en','zh']){
    clearTimeout(hot[role]?.timeout);delete hot[role];delete activities[role];
  }
  $('tests').open=false;
  $('result').textContent=$('number').textContent=invite='';
  $('sheet').scrollTop=0;
  cc=sound=true;voiceGeneration++;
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
  show('checkstatus',false);
  const mine=++epoch;busy=true;update();status('Connecting… 正在连接…');
  try{
    await probing;
    if(mine!==epoch)return;
    const mode=$('engine').value;
    const workspace=host&&mode!=='cloud'?$('expected').value:'';
    const m=host?await lib.createRealtimeRoom(origin,{mode,accessCode:$('access').value.trim(),workspace,onIntroduction:preloadIntroduction}):
      await lib.joinRealtimeRoom(origin,$('code').value.trim());
    if(mine!==epoch)return;
    if(!Object.hasOwn(names,m.mode))throw Error();
    $('expected').value='';
    member=m;reviewId=null;clearTest();$('tests').open=false;
    $('headphones').checked=m.mode==='omni';
    $('savehint').textContent=host?'Save both sides’ captions and messages if my guest agrees':'允许主持人在其设备保存双方字幕和消息（可选）';
    $('retention').textContent='';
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
      'I agree to Cloudflare processing speech or text and sharing messages, captions and translation with my partner. 我同意由 Cloudflare 处理语音或文字，并与对方共享消息、字幕和译文。':
      'I agree to stream via Cloudflare to Alibaba and share messages, captions and translation. 我同意通过 Cloudflare 向阿里云发送语音，并与对方共享消息、字幕和译文。';
    status(names[m.mode]+(host?' · Scan within 3 min. Both tap Connect. 请扫码，双方点击连接。':' · 我说普通话。请同意后连接。'));
    $('sheet').scrollTop=0;
  }catch(e){if(mine===epoch)problem(e);}
  finally{if(mine===epoch){busy=false;update();}}
}
function speak(text){
  replayText=text;show('replay',sound);
  if(!sound||linkPaused||client?.state().audioPaused)return;
  const generation=voiceGeneration;
  if(!window.speechSynthesis||!client){status('System voice unavailable · 请查看字幕。',true);return;}
  const mine=epoch,utterance=new SpeechSynthesisUtterance(text);
  utterance.lang=member.role==='zh'?'zh-CN':'en-US';
  const voices=speechSynthesis.getVoices().filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===member.role);
  const voice=voices.find(v=>v.lang===utterance.lang&&v.localService)||voices.find(v=>v.lang===utterance.lang)||voices[0];
  if(voice)utterance.voice=voice;
  voiceCount++;client.setSpeaking(true);
  let done=false;
  const finish=()=>{
    if(done||epoch!==mine||voiceGeneration!==generation)return;
    done=true;
    if(--voiceCount===0)client?.setSpeaking(false);
  };
  utterance.onend=finish;
  utterance.onerror=()=>{finish();if(epoch===mine&&voiceGeneration===generation)status('Voice unavailable. Read captions below. 请查看字幕。',true);};
  setTimeout(finish,20000);
  try{speechSynthesis.speak(utterance);}catch{finish();}
}
function caption(f){
  if(saveLine){
    book.caption(f);
    if(pad&&f.final)$('highlights').textContent=book.summary();
  }
  const message=f.turnId.startsWith('msg.');
  if(message&&!cc&&!pad){cc=true;update();}
  const key=f.source+f.kind+f.turnId;
  let p=rows.get(key);
  if(!p){
    if(rows.size>=40){const [id,first]=rows.entries().next().value;rows.delete(id);first.remove();}
    p=document.createElement('p');rows.set(key,p);$('caption').append(p);
  }
  p.dataset.peer=String(f.source!==member.role);p.dataset.kind=message?'message':f.kind;
  p.lang=(f.kind==='source')===(f.source==='zh')?'zh-Hans':'en';
  const who=f.source===member.role?(member.role==='zh'?'你':'You'):(f.source==='zh'?'普通话':'English');
  p.dataset.label=who+' · '+(f.kind==='translation'?(member.role==='zh'?'译文':'Translation'):(member.role==='zh'?'原文':'Original'));
  if(message)p.dataset.label=who+' · '+(member.role==='zh'?'消息':'Message');
  const intro=/^msg\.intro\.([123])\./.exec(f.turnId);
  p.textContent=f.text;
  if(intro&&member.role==='zh'&&f.source==='en'){
    p.dataset.label='自我介绍 · 第 '+intro[1]+' 部分';
    p.lang='zh-Hans';
    const split=f.text.indexOf('\n');
    if(split>0){
      const english=document.createElement('details'),label=document.createElement('summary');
      label.textContent='查看英文 · English';
      english.lang='en';
      english.append(label,document.createTextNode(f.text.slice(0,split)));
      p.replaceChildren(document.createTextNode(f.text.slice(split+1)),english);
    }
    $('caption').scrollTop+=$('caption').lastElementChild.getBoundingClientRect().top-$('caption').getBoundingClientRect().top;
    client.acknowledge(f.turnId);
  }else $('caption').scrollTop=$('caption').scrollHeight;
  if(member.mode==='cloud'&&f.final&&f.kind==='translation'&&f.source!==member.role)speak(f.text);
}
function start(){
  if(client||!member||!$('consent').checked)return;
  const mine=++epoch;
  const textOnly=$('keyboard').checked;
  if(member.mode==='cloud'&&window.speechSynthesis){
    try{speechSynthesis.speak(new SpeechSynthesisUtterance(' '));}catch{}
  }
  tones.unlock();
  routeStats={route:'Connecting',phase:'starting',sentFrames:0,droppedInput:0,receivedChunks:0,droppedOutput:0,mode:member.mode};
  show('route',true);
  client=lib.createRealtimeClient({
    onMetrics:m=>{if(mine===epoch)Object.assign(routeStats,m);},
    relay:origin,member,textOnly,echoGuard:!$('headphones').checked,
    saveCaptions:$('save').checked,
    onStorageConsent:allowed=>{
      if(mine!==epoch)return;
      if(allowed){saveLine=true;book=notebook();}
      messageHint();
      startClock();
      const duplex=$('headphones').checked&&!textOnly;
      $('retention').textContent=member.role==='en'?
        [(duplex?'Full duplex':textOnly?'Keyboard':'Echo protection'),allowed?'Saving on this device':'Captions unsaved'].join(' · '):
        (duplex?'双向通话':'')+($('save').checked?' 已允许主持人保存字幕':' 未开启字幕保存');
    },
    onState(s){
      if(mine!==epoch)return;
      const wasPaused=linkPaused;
      linkPaused=s.reconnecting||s.peerOffline;
      Object.assign(routeStats,{phase:linkPaused?'reconnecting':s.phase,route:s.route,lossReason:s.lossReason});
      displayRoute();
      if(s.phase==='ended'){leave();return;}
      if(s.phase==='error')return;
      active=s.phase==='live';
      if(active&&!timer)startClock();
      show('resume',active&&s.audioPaused);
      if((s.audioPaused||linkPaused)&&voiceCount){
        voiceGeneration++;voiceCount=0;window.speechSynthesis?.cancel();client?.setSpeaking(false);
      }
      if(wasPaused&&!linkPaused&&active){
        messageHint();
        if(!pausedStreams.size){
          clearTimeout(recoveryTimer);
          show('checkstatus',true);
          $('checkstatus').dataset.error='false';
          $('checkstatus').textContent='Reconnected. Repeat anything missed. 已重新连接，请重复中断的内容。';
          recoveryTimer=setTimeout(()=>show('checkstatus',false),7000);
        }
      }
      const label=s.reconnecting?'Reconnecting this phone · 本机重连中':s.peerOffline?'Waiting for the other phone · 等待对方重连':s.audioPaused?'Audio paused · 音频已暂停':active?(textOnly?'Keyboard · 键盘':muted?'Muted · 已静音':s.recovering?'Mic paused · 麦克风已暂停':s.capturing?'Listening · 正在聆听':'Playing · 正在播放'):
        s.phase==='waiting_for_peer'?'Waiting for both phones · 等待双方连接':s.phase==='requesting_microphone'?'Allow microphone · 请允许麦克风':'Connecting… 正在连接…';
      status(names[member.mode]+' · '+label);
      update();
    },
    onPresence:p=>{if(epoch===mine)presence(p);},
    onRecovery:p=>{if(epoch===mine)recovery(p);},
    onDisplayed:id=>{if(mine===epoch)markPart(id,'delivered');},
    onTranscript:f=>{if(mine===epoch)caption(f);},
    onError:e=>{if(mine===epoch){reset();problem(e);}},
  });
  update();void client.start();
}
$('replay').onclick=()=>{if(replayText&&sound)speak(replayText);};
$('engine').onchange=()=>{
  show('checkstatus',false);clearTest();manual=true;$('result').textContent='';$('access').value='';info();
};
$('recheck').onclick=async()=>{
  $('recheck').disabled=true;status('Checking configuration…');await refresh();
};
$('sound').onclick=()=>{
  sound=!sound;
  client?.setPlaybackPaused(!sound);
  if(!sound&&voiceCount){
    voiceGeneration++;voiceCount=0;window.speechSynthesis?.cancel();client?.setSpeaking(false);
  }
  update();
};
$('cc').onclick=()=>{
  cc=pad||!cc;pad=false;update();
  if(cc)$('caption').scrollTop=$('caption').scrollHeight;
};
$('create').onclick=()=>setup(true);
$('join').onclick=()=>setup(false);
$('consent').onchange=update;
$('keyboard').onchange=update;
$('start').onclick=start;
function leave(){
  const saved=!!book;
  reset();
  status(saved?'Meeting ended. Check your notebook for saved notes.':'Meeting ended · 会议已结束');
}
$('stop').onclick=leave;
$('resume').onclick=async()=>{
  const current=client,button=$('resume');
  if(!current||button.disabled)return;
  button.disabled=true;
  button.textContent='Resuming… · 正在恢复…';
  const ok=await current.resumeAudio();
  if(current!==client)return;
  button.disabled=false;
  button.textContent='Resume audio · 恢复音频';
  if(!ok)status('Finish any phone call, then tap Resume audio again. 请结束电话后重试。',true);
};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)client?.checkAudio();
});
$('mute').onclick=()=>{muted=!muted;client?.setMuted(muted);update();};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(invite);status('Invite copied · 邀请已复制');}
  catch{status('Scan the QR or use the code. 请扫码或输入代码。');}
};
function markPart(id,state){
  const item=deliveries.get(id);
  if(!item)return;
  clearTimeout(item.timer);
  const {button,part}=item;
  button.dataset.state=state;
  button.textContent=(state==='delivered'?'Part ':'Send Part ')+part;
  button.disabled=linkPaused||state==='pending';
  const label={pending:'Sending…',delivered:'Delivered to HR’s phone',unknown:'Delivery unconfirmed',sent:'Sent · receipt unavailable'}[state];
  $('parts-label').textContent='Part '+part+' · '+label;
}
function sendPart(part,text,button){
  if(!active||member?.role!=='en'||linkPaused||button.disabled)return;
  if(button.dataset.state&&!confirm('Send Part '+part+' again?'))return;
  const id='msg.intro.'+part+'.'+crypto.randomUUID();
  if(!client.sendMessage(text,id)){
    $('parts-label').textContent='Not sent. Check both phones are connected.';
    return;
  }
  for(const [prior,item] of deliveries)if(item.part===part)deliveries.delete(prior);
  const item={button,part};
  deliveries.set(id,item);
  markPart(id,'pending');
  const receipts=client.state().receipts;
  item.timer=setTimeout(()=>markPart(id,receipts?'unknown':'sent'),receipts?10000:1000);
}
function messageHint(){
  $('hint').textContent=member?.role==='zh'?'消息按原文发送。':'Tap a phrase below the captions to edit it before sending.';
}
$('text').oninput=()=>{
  const box=$('text');
  box.rows=box.value.length>90||box.value.includes('\n')?6:2;
  messageHint();
};
function sendDraft(translate){
  const box=$('text'),text=box.value.trim();
  if(!text)return;
  if(linkPaused){$('hint').textContent='Draft kept. Send after reconnection. · 重连后请重新发送。';return;}
  if(translate&&text.length>300){$('hint').textContent='300 characters max · 最多 300 字';return;}
  if(!(translate?client?.sendText(text):client?.sendMessage(text))){
    $('hint').textContent='Unsent. Both phones need v16. · 未发送，请双方更新版本。';return;
  }
  if(translate){
    const at=epoch;
    $('translate').disabled=true;
    setTimeout(()=>{if(epoch===at)$('translate').disabled=false;},1100);
  }
  box.value='';box.rows=2;cc=true;update();messageHint();
}
$('translate').onclick=()=>sendDraft(true);
$('form').onsubmit=e=>{e.preventDefault();sendDraft(false);};
async function testConnection(sample,probe=false,quick=false){
  if(busy||member)return;
  const mine=++epoch,mode=$('engine').value;
  clearTest();checkController=new AbortController();
  show('checkstatus',quick);
  $('result').textContent='';
  const result=quick?$('checkstatus'):$('result');
  let compared=false;
  if(probe)info();
  busy=true;update();result.dataset.error='false';
  result.textContent=probe?'Checking the Beijing session…':sample?'Testing sample speech with '+names[mode]+'…':'Testing both directions…';
  try{
    await probing;
    if(mine!==epoch)return;
    if(probe){
      const workspace=$('expected').value;
      compared=!!workspace.trim();
      if(!quick&&!compared)throw new lib.RealtimeError('workspace_format');
      if(/^sk-/i.test(workspace.trim()))$('expected').value='';
      await lib.checkQwenConnection(origin,{mode,onIntroduction:preloadIntroduction,accessCode:$('access').value.trim(),workspace,signal:checkController.signal});
      if(mine===epoch)result.textContent=(compared?'Workspace matches. ':'')+names[mode]+' accepted the session settings. Test both voices next.';
    }else if(sample){
      const {checkSpeech}=await import('./voice-check.mjs?v=10');
      if(mine!==epoch)return;
      const outcome=await checkSpeech(origin,{mode,accessCode:$('access').value.trim(),signal:checkController.signal});
      if(mine===epoch){
        result.textContent=outcome.text;
        if(outcome.clip&&$('tests').open)playClip(outcome.clip);
      }
    }else{
      const count=await checkRelay(origin,{signal:checkController.signal});
      if(mine===epoch)result.textContent='Passed · '+count+' frames each way, including delayed audio. No mic or AI used.';
    }
  }catch(e){
    if(mine===epoch){
      result.dataset.error='true';
      const matched=compared&&/^provider_/.test(e?.code);
      const alreadyCompared={
        provider_workspace:'Verify the Beijing API key and workspace access in Model Studio.',
        provider_workspace_missing:'Alibaba could not find that workspace. Check its status in Beijing Model Studio.',
        provider_workspace_hint:'HTTP 400 · The gateway mentioned the workspace. Verify the API key’s region and realtime permissions.',
        provider_endpoint_invalid:'Alibaba rejected the realtime route for that host. Check its availability in Beijing.',
        provider_network:'The Worker could not reach Beijing. Check network availability.',
        provider_dns:'The Worker could not resolve that Beijing hostname.',
        provider_tls:'The secure connection to the Beijing host failed.'
      };
      const advice=matched&&Object.hasOwn(alreadyCompared,e.code)?alreadyCompared[e.code]:
        matched&&['provider_http_400','provider_gateway_400','provider_request_400'].includes(e?.code)
        ?'HTTP 400 · '+({provider_gateway_400:'HTML response',provider_request_400:'Unrecognized provider response',provider_http_400:'No specific reason returned'})[e.code]+'. Confirm the key and realtime model access in this Beijing workspace.'
        :null;
      result.textContent=(matched?'Workspace matches. ':'')+(advice||message(e)||(sample?'Sample interrupted. Check both directions before retrying.':'Unable to complete the relay check. Try another network.'));
    }
  }finally{if(mine===epoch){
    busy=false;update();
    if(quick||$('tests').open)result.scrollIntoView({block:'nearest'});
  }}
}
$('quickcheck').onclick=()=>testConnection(false,true,true);
$('probe').onclick=()=>testConnection(false,true);
$('check').onclick=()=>testConnection(false);
$('sample').onclick=()=>testConnection(true);
$('sheet').addEventListener('close',()=>{
  reset();info();history.replaceState(null,'','#practice');
});
window.addEventListener('pagehide',reset);
for(const container of document.querySelectorAll('.waves')){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 320 240');svg.setAttribute('preserveAspectRatio','none');
  for(let i=0;i<15;i++){
    const p=document.createElementNS(ns,'path');
    p.setAttribute('d',`M-5 ${72+i*6} C82 ${180-i*8} 115 ${26+i*8} 172 115 S252 ${92+i*7} 325 ${75+i*5}`);
    p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','.8');p.setAttribute('fill','none');
    svg.append(p);
  }
  container.append(svg);
}
const code=lib.realtimeRoomFromInvite(location.href);
if(code){
  $('alternate').href=lib.realtimeInvite(bridge,code);
  $('code').value=code;show('host',false);
  history.replaceState(null,'',location.pathname+location.search+'#talk');
}
if(code||!location.hash||location.hash==='#talk')$('sheet').showModal();
document.querySelectorAll('[data-sheet="realtime-sheet"]').forEach(b=>b.addEventListener('click',()=>{
  history.replaceState(null,'','#talk');void refresh();
}));
update();void refresh();
