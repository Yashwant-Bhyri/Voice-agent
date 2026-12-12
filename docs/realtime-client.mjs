// Browser transport for a TLS realtime relay. A static Pages frontend does not
// connect directly to Alibaba; the provider key never exists in this module.
export const CAPTURE_RATE = 16000;
export const PLAYBACK_RATE = 24000;
const FRAME_BYTES = 640;
const MAX_AUDIO_CHUNK = PLAYBACK_RATE * 2;
const MAX_QUEUED_MS = 1200;
const MAX_SOCKET_BACKLOG = 16 * 1024;
const WARMUP_LEAD = 0.07;
const ECHO_TAIL = 0.17;
const CODE = /^[2-9A-HJ-NP-Z]{20}$/;
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const ROLES = new Set(['en','zh']);
const LOCAL = new Set(['localhost','127.0.0.1','[::1]']);
const CONTROL = /^[a-z_0-9]{1,64}$/;
const WORKLET_URL = new URL('./pcm-worklet.mjs',import.meta.url);

export class RealtimeError extends Error {
  constructor(code) { super(code); this.name = 'RealtimeError'; this.code = code; }
}

function relayOrigin(value) {
  let url;
  try { url = new URL(value); } catch { throw new RealtimeError('relay_url_invalid'); }
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.has(url.hostname))) ||
    url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new RealtimeError('relay_url_invalid');
  }
  return url;
}

function memberOf(data) {
  if (!data || !CODE.test(data.code ?? '') || !TOKEN.test(data.token ?? '') || !ROLES.has(data.role)) {
    throw new RealtimeError('invalid_room_response');
  }
  return Object.freeze({code:data.code,token:data.token,role:data.role,...(data.mode?{mode:data.mode}:{})});
}

async function postRoom(relay,path,{accessCode,mode,roomCode,expected,signal,onIntroduction,fetchImpl=globalThis.fetch}={}) {
  const base = relayOrigin(relay);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort',abort,{once:true});
  const timer = setTimeout(abort,path==='/rt/qwen-check'?25000:18000);
  try {
    const headers = {'Content-Type':'application/json','Accept':'application/json'};
    if (mode) headers['X-Fair-Mode']=mode;
    if(expected)headers['X-Fair-Workspace']=expected;
    if (roomCode) headers['X-Fair-Room']=roomCode;
    if (accessCode) headers['X-Fair-Access-Code'] = accessCode;
    const response = await fetchImpl(new URL(path,base),{
      method:'POST', headers, body:'{}', credentials:'omit', redirect:'error',
      cache:'no-store', referrerPolicy:'no-referrer',signal:controller.signal,
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new RealtimeError(CONTROL.test(payload?.error ?? '') ? payload.error : 'room_request_failed');
    }
    if(accessCode&&['omni','translate'].includes(mode)&&typeof payload.intro==='string'){
      notify(onIntroduction,payload.intro);
    }
    if(path==='/rt/qwen-check'){
      if(payload.ready!==true)throw new RealtimeError('room_request_failed');
      return true;
    }
    return memberOf(payload);
  } catch (error) {
    throw error instanceof RealtimeError ? error :
      new RealtimeError(controller.signal.aborted ? 'room_request_timeout' : 'room_request_failed');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
  }
}

function postHost(relay,path,{workspace='',...options}){
  const value=workspace.trim();
  const expected=value.match(/^(?:https:\/\/)?((?:ws|llm)-[a-z0-9-]{1,59})(?:\.cn-beijing\.maas\.aliyuncs\.com(?:\/[^?#\s]*)?)?$/i)?.[1];
  if(value&&!expected)return Promise.reject(new RealtimeError('workspace_format'));
  return postRoom(relay,path,{...options,expected});
}

export function checkQwenConnection(relay,{mode,accessCode,workspace='',signal,onIntroduction,fetchImpl}){
  if(!['omni','translate'].includes(mode)||typeof accessCode!=='string'||/^sk-/i.test(accessCode)||!/^[!-~]{8,128}$/.test(accessCode))
    return Promise.reject(new RealtimeError('access_code_required'));
  return postHost(relay,'/rt/qwen-check',{mode,accessCode,workspace,signal,onIntroduction,fetchImpl});
}
export function createRealtimeRoom(relay,{accessCode,...options}={}) {
  if(['cloud','check'].includes(options.mode))return postRoom(relay,'/rt/rooms',{...options});
  if (typeof accessCode !== 'string' || /^sk-/i.test(accessCode) || !/^[!-~]{8,128}$/.test(accessCode)) {
    return Promise.reject(new RealtimeError('access_code_required'));
  }
  return postHost(relay,'/rt/rooms',{...options,accessCode});
}

export function joinRealtimeRoom(relay,code,options={}) {
  if (typeof code !== 'string' || !CODE.test(code.toUpperCase())) {
    return Promise.reject(new RealtimeError('room_code_invalid'));
  }
  return postRoom(relay,'/rt/join',{roomCode:code.toUpperCase(),
    signal:options.signal,fetchImpl:options.fetchImpl,
  });
}

export function realtimeRoomFromInvite(href) {
  // Only the public room code is in a user's invitation; a member token is
  // never copied into a URL by this module.
  let url;
  try { url = new URL(href); } catch { return null; }
  const match = /^#rt=([2-9a-hj-np-z]{20})$/i.exec(url.hash);
  return match ? match[1].toUpperCase() : null;
}

export function realtimeInvite(href,code) {
  if (!CODE.test(code)) throw new RealtimeError('room_code_invalid');
  const url = new URL(href);
  url.username = url.password = url.search = '';
  url.hash = 'rt=' + code;
  return url.href;
}

function notify(handler,data) {
  try { handler?.(data); } catch { /* A UI callback must not leave the microphone active. */ }
}

export class Pcm24Player {
  constructor(context,{onActivity,maxQueue=MAX_QUEUED_MS}={}) {
    this.context = context; this.maxQueue=maxQueue;
    this.onActivity = onActivity;
    this.cursor = 0;
    this.echoUntil = 0;
    this.suspended = false;
    this.nodes = new Set();
    this.output=context.createGain();
    this.output.connect(context.destination);
  }

  duck(lower) {
    const gain=this.output.gain;
    const to=lower?0.22:1;
    if(gain.setTargetAtTime)gain.setTargetAtTime(to,this.context.currentTime,lower?0.023:0.10);
    else gain.value=to;
  }

  enqueue(data) {
    if (!(data instanceof ArrayBuffer) || !data.byteLength || data.byteLength % 2 ||
        data.byteLength > MAX_AUDIO_CHUNK || this.suspended || this.context.state !== 'running') return false;
    const count = data.byteLength / 2;
    const now = this.context.currentTime;
    const duration = count / PLAYBACK_RATE;
    if (Math.max(this.cursor-now,0)*1000 + duration*1000 > this.maxQueue) return false;
    const cursor = Math.max(this.cursor,now + (this.cursor <= now ? WARMUP_LEAD : 0));
    const source = this.context.createBufferSource();
    const buffer = this.context.createBuffer(1,count,PLAYBACK_RATE);
    const samples = buffer.getChannelData(0);
    const view = new DataView(data);
    for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2,true) / 32768;
    source.buffer = buffer;
    source.connect(this.output);
    this.nodes.add(source);
    source.onended = () => {
      this.nodes.delete(source);
      source.disconnect();
    };
    try { source.start(cursor); } catch {
      this.nodes.delete(source);
      source.disconnect();
      return false;
    }
    this.cursor = cursor + duration;
    this.echoUntil = this.cursor + ECHO_TAIL;
    notify(this.onActivity,this.echoUntil);
    return true;
  }

  isAudible() {
    return !this.suspended && this.context.currentTime < this.echoUntil;
  }

  silence() {
    for (const source of this.nodes) {
      source.onended = null;
      try { source.stop(); } catch {}
      try { source.disconnect(); } catch {}
    }
    this.nodes.clear();
    this.cursor = this.echoUntil = 0;
  }

  setSuspended(value) {
    this.suspended = value === true;
    if (this.suspended) this.silence();
  }
}

/**
 * One browser participant per instance. Recreate a room rather than trying to
 * reconnect a partial session. Invoke start from an explicit user gesture:
 * it first unlocks sound and sends the user's affirmative consent, then mics
 * are opened only after both members are ready.
 */
export function createRealtimeClient({
  relay,member,onState,onTranscript,onDisplayed,onError,onMetrics,onPresence,onRecovery,
  saveCaptions=false, onStorageConsent, textOnly=false, echoGuard = true, websocket = globalThis.WebSocket,
  audioContext = globalThis.AudioContext || globalThis.webkitAudioContext,
  mediaDevices = globalThis.navigator?.mediaDevices,
  AudioWorkletNodeImpl = globalThis.AudioWorkletNode,
}={}) {
  const origin = relayOrigin(relay);
  const auth = memberOf(member);
  let socket, context, player, stream, input, capture, sink, echoTimer, readyTimer, sessionTimer;
  let requested, up, muted, listening, playbackPaused, forwardGate, epoch;
  let phase = 'idle', mode = null;
  // Only these two production entry points route to the same meeting hub.
  const pages='https://fair-voice-bridge.pages.dev';
  const direct='https://fair-interpreter.123040005.workers.dev';
  const alternate=origin.origin===pages?direct:origin.origin===direct?pages:null;
  const canRetry=['cloud','omni','translate'].includes(auth.mode);
  let retryTimer,limitTimer,openTimer,attempts=0,route=origin.origin;
  let reconnecting=false,peerOffline=false,lossReason='';
  let receipts=false,messages=false, audioPaused=false, resumeAttempt=0;
  let speaking=false, watchdog, duckTimer, voicedFrames=0, softened=false;
  // Use local PCM before the network round-trip. Never stop the opposite
  // stream or discard its captions when a participant talks over playback.
  function restoreVolume(){
    clearTimeout(duckTimer);
    voicedFrames=0;
    if(softened)player.duck(false);
    softened=false;
  }
  function listenForInterruption(frame){
    if(echoGuard)return;
    const samples=new Int16Array(frame);
    let sum=0;
    for(let i=0;i<samples.length;i+=4)sum+=samples[i]*samples[i];
    if(sum<80*620*620){voicedFrames=0;return;}
    if(++voicedFrames<3)return;
    if(!softened){player.duck(true);softened=true;}
    clearTimeout(duckTimer);
    duckTimer=setTimeout(restoreVolume,420);
  }
  let closed = false, gateGeneration = 0, recovering = false;
  let requests = 0, received = 0, droppedInput = 0, droppedOutput = 0;
  requested = up = muted = listening = playbackPaused = forwardGate = false;
  epoch = 0;

  function snapshot() {
    return {phase,route:route===pages?'Pages':route===direct?'Worker':'Local',role:auth.role,receipts,peerReady:up&&!reconnecting&&!peerOffline,reconnecting,peerOffline,lossReason,muted,receiving:listening,
      capturing:forwardGate,audioPaused,recovering,playbackPaused,code:auth.code,mode};
  }
  function transition(next) {
    phase = next;
    notify(onState,snapshot());
  }
  function say(data) {
    if (socket?.readyState !== 1) return false;
    try { socket.send(JSON.stringify(data)); return true; } catch { return false; }
  }
  function metrics() {
    notify(onMetrics,{sentFrames:requests,receivedChunks:received,droppedInput,droppedOutput});
  }
  function canCapture() {
    return !closed && up && !reconnecting && !peerOffline && !audioPaused && !recovering && !(echoGuard&&speaking) && !muted && !!capture && context?.state === 'running' &&
      !(echoGuard && player?.isAudible());
  }
  function updateGate() {
    const next = canCapture();
    if (next === forwardGate) return;
    forwardGate = next;
    try { capture?.port.postMessage({type:'gate',open:forwardGate,generation:++gateGeneration}); } catch {}
    notify(onState,snapshot());
  }
  function echoActivity(until) {
    listening = true;
    updateGate();
    notify(onState,snapshot());
    clearTimeout(echoTimer);
    echoTimer = setTimeout(() => {
      if (closed) return;
      if (player?.isAudible()) { echoActivity(player.echoUntil); return; }
      listening = false;
      updateGate();
      notify(onState,snapshot());
    },Math.max(0,(until-context.currentTime)*1000) + 5);
  }
  function finish(reason,{signal=false}={}) {
    if (closed) return;
    closed = true;
    if(context)context.onstatechange=null;
    epoch++;
    up = false;
    listening = false;
    forwardGate = false;
    clearTimeout(echoTimer);
    clearTimeout(readyTimer);
    clearTimeout(sessionTimer); clearTimeout(watchdog);
    clearTimeout(openTimer); clearTimeout(retryTimer); clearTimeout(limitTimer);
    if (signal) say({type:'stop'});
    if (capture) {
      try { capture.port.postMessage({type:'gate',open:false,generation:++gateGeneration}); } catch {}
      capture.port.onmessage = null;
      try { capture.disconnect(); capture.port.close(); } catch {}
    }
    try { input?.disconnect(); sink?.disconnect(); } catch {}
    for (const track of stream?.getTracks() ?? []) track.stop();
    restoreVolume();player?.silence();
    try { if (socket?.readyState < 2) socket.close(1000,'ended'); } catch {}
    void context?.close().catch(() => {});
    transition(reason === 'stopped' ? 'ended' : 'error');
    if (reason !== 'stopped') notify(onError,new RealtimeError(reason));
  }
  async function receiveReady(data) {
    if (closed || up) return;
    if (data.role !== auth.role || data.audioMode !== 'pcm16' ||
      data.inputRate !== CAPTURE_RATE || data.outputRate !== PLAYBACK_RATE ||
      (auth.mode ? auth.mode!==data.mode : !['mock','alibaba'].includes(data.mode))) {
      finish('relay_audio_format_invalid'); return;
    }
    mode = data.mode;
    receipts=data.receipts===true;
    messages=data.messages===true;
    if(Number.isInteger(data.seconds)&&data.seconds>0)
      sessionTimer=setTimeout(()=>finish('session_expired',{signal:true}),data.seconds*1000+1500);
    notify(onStorageConsent,saveCaptions===true&&data.saveCaptions===true&&auth.role==='en');
    up = true;
    if(auth.mode)armWatchdog();
    if(textOnly && mode==='cloud'){clearTimeout(readyTimer);say({type:'mic_ready'});transition('live');return;}
    // The connect deadline also bounds any outstanding capture grant. When
    // teardown wins the race, the late permission result is stopped below.
    const current = epoch;
    transition('requesting_microphone');
    try {
      const obtained = await mediaDevices.getUserMedia({audio:{
        echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1,
      },video:false});
      if (closed || epoch !== current) {
        for (const track of obtained.getTracks()) track.stop();
        return;
      }
      stream = obtained;
      const tracks = stream.getAudioTracks();
      if (!tracks.length) throw new Error('no audio track');
      for (const track of tracks) {
        track.enabled = !muted && !audioPaused;
        track.addEventListener('ended',() => finish('microphone_stopped',{signal:true}),{once:true});
      }
      capture = new AudioWorkletNodeImpl(context,'fair-realtime-capture',{
        numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,
        channelCountMode:'explicit',channelInterpretation:'speakers',
      });
      capture.onprocessorerror = () => finish('audio_capture_failed',{signal:true});
      capture.port.onmessage = event => {
        const {frame,generation} = event.data ?? {};
        if (!canCapture() || socket?.readyState !== 1 || generation !== gateGeneration ||
          !(frame instanceof ArrayBuffer) || frame.byteLength !== FRAME_BYTES) return;
        if (socket.bufferedAmount > MAX_SOCKET_BACKLOG) {
          droppedInput++;
          metrics();
          return;
        }
        try {
          listenForInterruption(frame);
          socket.send(frame);
          requests++;
          if(requests===1||requests%25===0)metrics();
        } catch { lost('write'); }
      };
      input = context.createMediaStreamSource(stream);
      sink = context.createGain();
      sink.gain.value = 0;
      input.connect(capture);
      capture.connect(sink);
      sink.connect(context.destination);
      clearTimeout(readyTimer);
      if(auth.mode)say({type:'mic_ready'});
      transition('live');
      checkAudio();
    } catch {
      if (closed || epoch !== current) return;
      finish('microphone_unavailable',{signal:true});
    }
  }
  function armWatchdog(){
    clearTimeout(watchdog);
    watchdog=setTimeout(()=>lost('heartbeat'),28000);
  }
  function receive(event) {
    if (closed) return;
    if(auth.mode&&up)armWatchdog();
    const data = event.data;
    if (data instanceof ArrayBuffer) {
      // Nothing audible until the relay verifies both members and the sender
      // has actually landed in this authenticated room.
      if (!up || reconnecting || peerOffline || audioPaused || playbackPaused) return;
      if (player.enqueue(data)) received++; else droppedOutput++;
      metrics();
      return;
    }
    if (typeof data !== 'string' || data.length > 24576) return;
    let packet;
    try { packet = JSON.parse(data); } catch { return; }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) return;
    if (packet.type === 'ping') {if(!say({type:'pong'}))lost('write');return;}
    if(packet.type==='link' && typeof packet.paused==='boolean'){
      peerOffline=packet.paused;
      refreshLink();
      return;
    }
    if(up && packet.type==='recovery' && ROLES.has(packet.role) && typeof packet.paused==='boolean'){
      if(packet.role===auth.role){
        recovering=packet.paused;
        if(recovering)restoreVolume();
        updateGate();
      }
      notify(onRecovery,{role:packet.role,paused:packet.paused});
      return;
    }
    if(packet.type==='presence' && ROLES.has(packet.role) &&
       ['speaking','writing','muted','listening','joined','typing'].includes(packet.activity)){
      notify(onPresence,{role:packet.role,activity:packet.activity});return;
    }
    if (packet.type === 'ready') {
      peerOffline=packet.paused===true;
      connected();
      void receiveReady(packet);
      return;
    }
    if (packet.type === 'peer') {
      if (packet.ready === false) {
        if (up) finish('peer_disconnected',{signal:true});
        else {connected();transition('waiting_for_peer');}
      }
      return;
    }
    if (packet.type === 'error') {
      if(reconnecting&&packet.code==='room_unavailable'){finish('room_lost');return;}
      finish(CONTROL.test(packet.code ?? '') ? packet.code : 'relay_error'); return;
    }
    if (packet.type === 'ended' || packet.type === 'stopped' || packet.type === 'stop') {
      finish('stopped'); return;
    }
    if(up&&receipts&&auth.role==='en'&&packet.type==='displayed'&&typeof packet.turnId==='string'){
      notify(onDisplayed,packet.turnId);
      return;
    }
    if (up && packet.type === 'transcript' && ['source','translation'].includes(packet.kind) &&
      ROLES.has(packet.source) && typeof packet.text === 'string' && packet.text.length <= 12000 &&
      typeof packet.final === 'boolean' && typeof packet.turnId === 'string' &&
      /^[A-Za-z0-9_.:-]{1,120}$/.test(packet.turnId)) {
      notify(onTranscript,{
        kind:packet.kind,source:packet.source,text:packet.text,final:packet.final,turnId:packet.turnId,
      });
    }
  }
  async function start() {
    if (requested || closed) return;
    requested = true;
    if (!websocket || (!textOnly && (!audioContext || !mediaDevices?.getUserMedia || !AudioWorkletNodeImpl))) {
      finish('realtime_not_supported'); return;
    }
    // Locally bounded even if audio setup or the relay never settles.
    readyTimer = setTimeout(() => finish('realtime_start_timeout',{signal:true}),185000);
    try {
      if (!textOnly) {
      context = new audioContext({latencyHint:'interactive'});
      player = new Pcm24Player(context,{onActivity:echoActivity,maxQueue:8000});
      context.onstatechange = checkAudio;
      // No await before resume; mobile Safari requires directly using the tap.
      const unlocking = context.resume();
      transition('preparing_audio');
      await unlocking;
      if (closed) return;
      if (context.state !== 'running' || !context.audioWorklet?.addModule) {
        finish('audio_playback_locked'); return;
      }
      await context.audioWorklet.addModule(WORKLET_URL.href);
      if (closed) return;
      }
      transition('connecting');
      connectSocket();
    } catch {
      if (!closed) finish('realtime_audio_unavailable');
    }
  }
  function refreshLink(){
    if(reconnecting||peerOffline){
      clearTimeout(echoTimer);listening=false;
      restoreVolume();player?.silence();
    }
    updateGate();
    notify(onState,snapshot());
  }
  function connected(){
    clearTimeout(openTimer);
    if(!reconnecting)return;
    clearTimeout(limitTimer);clearTimeout(retryTimer);
    reconnecting=false;attempts=0;
    if(up){
      say({type:'mute',muted:muted||audioPaused});
      if(phase==='live')say({type:'mic_ready'});
    }
    refreshLink();
  }
  function lost(reason){
    if(closed)return;
    if(!canRetry)return finish('relay_disconnected');
    clearTimeout(openTimer);clearTimeout(watchdog);
    const old=socket;socket=null;
    try{old?.close();}catch{}
    if(!reconnecting){
      reconnecting=true;
      lossReason=reason;
      limitTimer=setTimeout(()=>finish('relay_timeout'),60000);
      refreshLink();
    }
    const delay=[300,1000,2000,3500][attempts]??5000;
    retryTimer=setTimeout(connectSocket,delay);
  }
  function connectSocket(){
    if(closed)return;
    if(reconnecting){
      attempts++;
      if(alternate)route=route===origin.origin?alternate:origin.origin;
    }
    const wsUrl=new URL('/rt/ws',route);
    wsUrl.protocol=wsUrl.protocol==='https:'?'wss:':'ws:';
    let ws;
    try{ws=new websocket(wsUrl);}catch{return lost('open');}
    socket=ws;
    const current=()=>!closed&&socket===ws;
    ws.binaryType='arraybuffer';
    if(canRetry)openTimer=setTimeout(()=>{if(current())lost('handshake');},12000);
    ws.addEventListener('open',()=>{
      if(!current())return;
      const hello={type:'hello',code:auth.code,token:auth.token,consent:true};
      if(auth.mode)Object.assign(hello,{mode:auth.mode,textOnly,saveCaptions,messages:true,receipts:true});
      if(canRetry)Object.assign(hello,{resumable:true,resume:reconnecting,muted:muted||audioPaused});
      if(!say(hello))return lost('hello');
      if(!up)transition('waiting_for_peer');
    });
    ws.addEventListener('message',event=>{if(current())receive(event);});
    ws.addEventListener('error',()=>{if(current())lost(ws.readyState===0?'open':'transport');});
    ws.addEventListener('close',event=>{
      if(!current())return;
      if(!canRetry&&event.code===1000)return finish('stopped');
      lost('close '+event.code);
    });
  }
  function checkAudio(){
    if(closed || !context || phase!=='live')return;
    if(context.state==='closed')return finish('audio_context_closed',{signal:true});
    if(context.state==='running' || audioPaused)return updateGate();
    // A phone call or a route change can suspend the graph independently
    // of the network. Keep the room, but require a tap before sending again.
    audioPaused=true;
    clearTimeout(echoTimer);
    listening=false;
    restoreVolume();
    player.silence();
    for(const track of stream.getAudioTracks())track.enabled=false;
    if(!muted)say({type:'mute',muted:true});
    updateGate();
    notify(onState,snapshot());
  }
  async function resumeAudio(){
    if(closed || !audioPaused)return false;
    const attempt=++resumeAttempt;
    let timer;
    try{
      // Call resume synchronously inside the user's gesture. Some browsers
      // leave its promise pending while another app owns the audio device.
      if(context.state!=='running')await Promise.race([
        context.resume(),
        new Promise(resolve=>{timer=setTimeout(resolve,3500);}),
      ]);
    }catch{return false;}
    finally{clearTimeout(timer);}
    if(closed || attempt!==resumeAttempt || context.state!=='running')return false;
    audioPaused=false;
    for(const track of stream.getAudioTracks())track.enabled=!muted;
    if(!muted)say({type:'mute',muted:false});
    updateGate();
    notify(onState,snapshot());
    return true;
  }
  function setMuted(value) {
    if (closed) return;
    muted = value === true;
    if(muted)restoreVolume();
    for (const track of stream?.getAudioTracks() ?? []) track.enabled = !muted && !audioPaused;
    if (up && !audioPaused) say({type:'mute',muted});
    updateGate();
    notify(onState,snapshot());
  }
  function setPlaybackPaused(value) {
    if (closed) return;
    playbackPaused = value === true;
    player?.setSuspended(playbackPaused);
    if (playbackPaused) { clearTimeout(echoTimer); listening = false; }
    updateGate();
    notify(onState,snapshot());
  }

  function setSpeaking(value) { speaking=value;updateGate(); }
  function sendText(text) {return up && !reconnecting && !peerOffline && mode==='cloud' && say({type:'text',text});}
  function acknowledge(turnId){
    if(receipts&&auth.role==='zh'&&up&&!closed&&!reconnecting&&/^msg\.intro\.[123]\.[a-f0-9-]{36}$/.test(turnId))
      say({type:'displayed',turnId});
  }
  function sendMessage(text,turnId){
    return !closed && up && !reconnecting && !peerOffline && messages && typeof text==='string' && text.length<=600 &&
      !!text.trim() && say({type:'message',text,...(receipts&&turnId?{turnId}:{})});
  }
  return Object.freeze({start,acknowledge,checkAudio,resumeAudio,sendMessage,setSpeaking,sendText,setMuted,setPlaybackPaused,state:snapshot,stop:() => finish('stopped',{signal:true})});
}
