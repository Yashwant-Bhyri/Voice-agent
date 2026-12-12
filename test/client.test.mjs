import assert from 'node:assert/strict';
import test from 'node:test';
import { Pcm16Resampler } from '../docs/pcm-worklet.mjs';
import {
  Pcm24Player,createRealtimeRoom,joinRealtimeRoom,createRealtimeClient,realtimeInvite,realtimeRoomFromInvite,
} from '../docs/realtime-client.mjs';

const member = {code:'A6B7C8D9F2G3H4J5K6M7',token:'TestClientToken12345678901234567',role:'en'};
const access = 'test_only_privileged_code_200156';
const relay = 'https://relay.example.invalid';
const quiet = () => new Promise(resolve => setImmediate(resolve));
const makeTrack = () => ({
  enabled:true,stopped:false,events:new Map(),
  addEventListener(type,listener) { this.events.set(type,listener); },
  stop() { this.stopped = true; },
});

function dsp(sampleRate,wave,quantum) {
  const frames = [];
  const stage = new Pcm16Resampler(sampleRate,frame=>frames.push(Buffer.from(frame)));
  for (let i=0; i<wave.length; i+=quantum) stage.write([wave.subarray(i,i+quantum)]);
  return Buffer.concat(frames);
}

test('capture packs exactly 16 kHz mono signed little-endian PCM at 48 and 44.1 kHz',() => {
  for (const sampleRate of [16000,44100,48000,96000]) {
    const wave = Float32Array.from({length:sampleRate},(_,i)=>0.78*Math.sin(i*2*Math.PI*400/sampleRate));
    const recorded = dsp(sampleRate,wave,128);
    assert.equal(recorded.length,32000);
    assert.deepEqual(recorded,dsp(sampleRate,wave,731),'Resampling must carry phase across chunks');
  }
  const frames = [];
  const stage = new Pcm16Resampler(48000,frame=>frames.push(Buffer.from(frame)),3);
  stage.write([
    Float32Array.from([-2,-2,-2,1,0,0,2,2,2]),
    Float32Array.from([-2,-2,-2,1,0,0,2,2,2]),
  ]);
  assert.equal(frames.length,1);
  assert.deepEqual([...Array(3)].map((_,i)=>frames[0].readInt16LE(i*2)),[-32768,10922,32767]);
  stage.write([Float32Array.from([1,1,1,1])]);
  stage.reset();
  stage.write([new Float32Array(9)]);
  assert.deepEqual(frames[1],Buffer.alloc(6),'Mute/reset must discard pre-mute partial samples');
});

function contextHarness() {
  const sources = [];
  function node() { return {connections:[],connect(peer){this.connections.push(peer);},disconnect(){this.disconnected=true;}}; }
  return class Context {
    static instance;
    constructor() {
      Context.instance = this;
      this.destination = {};
      this.currentTime = 0;
      this.state = 'suspended';
      this.sources = sources;
      this.audioWorklet = {addModule:async url=>{assert.match(url,/pcm-worklet\.mjs$/);}};
    }
    async resume() { this.state = 'running'; }
    async close() { this.state = 'closed'; }
    createGain() { return {...node(),gain:{value:1}}; }
    createMediaStreamSource(stream) { this.captured = stream; return node(); }
    createBuffer(channels,count,sampleRate) {
      assert.equal(channels,1);
      const data = new Float32Array(count);
      return {data,sampleRate,duration:count/sampleRate,getChannelData:()=>data};
    }
    createBufferSource() {
      const source = {...node(),start(offset){this.startAt=offset;},stop(){this.stopped=true;}};
      sources.push(source);
      return source;
    }
  };
}

test('playback uses fixed 24 kHz, signed PCM, jitter lead and a bounded queue',async () => {
  const Context = contextHarness(), context = new Context();
  await context.resume();
  const player = new Pcm24Player(context);
  assert.equal(player.enqueue(new ArrayBuffer(3)),false);
  const bytes = new Uint8Array([0x00,0x80,0xff,0x7f,0x00,0x00]).buffer;
  assert.equal(player.enqueue(bytes),true);
  assert.equal(context.sources[0].buffer.sampleRate,24000);
  assert.deepEqual([...context.sources[0].buffer.data],[-1,32767/32768,0]);
  assert.ok(context.sources[0].startAt > 0.04);
  assert.equal(player.isAudible(),true);
  assert.equal(player.enqueue(new ArrayBuffer(48000)),true);
  assert.equal(player.enqueue(new ArrayBuffer(48000)),false);
  player.setSuspended(true);
  assert.equal(player.isAudible(),false);
  assert.ok(context.sources.every(source=>source.stopped && source.disconnected));
  assert.equal(player.enqueue(bytes),false);
  player.setSuspended(false);
  assert.equal(player.enqueue(bytes),true);
  player.silence();
});

class FakeSocket extends EventTarget {
  static instances = [];
  constructor(url) {
    super();
    this.url = String(url);
    this.readyState = 0;
    this.bufferedAmount = 0;
    this.sent = [];
    FakeSocket.instances.push(this);
  }
  open() { this.readyState=1;this.dispatchEvent(new Event('open')); }
  send(value) { this.sent.push(typeof value === 'string' ? JSON.parse(value) : value); }
  receive(packet) {
    this.dispatchEvent(new MessageEvent('message',{data:packet instanceof ArrayBuffer?packet:JSON.stringify(packet)}));
  }
  close(code=1000) {
    this.readyState=3;
    const ev = new Event('close');
    ev.code=code;
    this.dispatchEvent(ev);
  }
}

class Worklet {
  static instance;
  constructor() {
    this.controls = [];
    this.port = {
      postMessage: msg => this.controls.push(msg),
      close: () => { this.closed=true; },
    };
    Worklet.instance = this;
  }
  connect() {}
  disconnect() { this.disconnected = true; }
  emit(frame,generation=this.controls.at(-1)?.generation) { this.port.onmessage?.({data:{frame,generation}}); }
}

function harness(overrides={}) {
  const track = makeTrack();
  const Context = contextHarness(), states=[],errors=[],transcripts=[];
  let grants=0;
  const client = createRealtimeClient({
    relay,member,websocket:FakeSocket,audioContext:Context,AudioWorkletNodeImpl:Worklet,
    mediaDevices:{getUserMedia:async constraints=>{
      grants++;
      assert.equal(constraints.audio.echoCancellation,true);
      assert.equal(constraints.audio.noiseSuppression,true);
      return {getTracks:()=>[track],getAudioTracks:()=>[track]};
    }},
    onState:state=>states.push(state),onError:err=>errors.push(err.code),
    onTranscript:row=>transcripts.push(row),...overrides,
  });
  return {track,Context,states,errors,transcripts,client,grants:()=>grants};
}
const ready = {type:'ready',role:'en',audioMode:'pcm16',inputRate:16000,outputRate:24000,mode:'mock'};

test('start requires relay ready; explicit user mute, playback echo guard and stop revoke forwarding',async () => {
  const {client,track,Context,states,errors,transcripts,grants} = harness();
  await client.start();
  const ws = FakeSocket.instances.at(-1);
  assert.equal(ws.url,'wss://relay.example.invalid/rt/ws');
  assert.equal(ws.binaryType,'arraybuffer');
  assert.equal(grants(),0);
  ws.open();
  assert.deepEqual(ws.sent,[{type:'hello',code:member.code,token:member.token,consent:true}]);
  assert.equal(states.at(-1).phase,'waiting_for_peer');
  ws.receive({type:'peer',ready:false});
  ws.receive(new ArrayBuffer(960));
  ws.receive({type:'transcript',kind:'source',source:'zh',final:true,turnId:'early',text:'premature'});
  assert.equal(grants(),0);
  assert.deepEqual(transcripts,[]);
  assert.equal(Context.instance.sources.length,0);
  ws.receive(ready);
  await quiet();
  assert.equal(states.at(-1).phase,'live');
  assert.equal(states.at(-1).capturing,true);
  assert.equal(grants(),1);
  ws.receive(ready);
  await quiet();
  assert.equal(grants(),1,'duplicate ready must not open a second capture');
  const frame = new ArrayBuffer(640);
  const capture = Worklet.instance;
  capture.emit(new ArrayBuffer(200));
  assert.equal(ws.sent.length,1);
  capture.emit(frame);
  assert.equal(ws.sent.at(-1),frame);
  ws.bufferedAmount=999999;
  capture.emit(frame);
  assert.equal(ws.sent.length,2);
  ws.bufferedAmount=0;

  const initialGeneration = capture.controls.at(-1).generation;
  client.setMuted(true);
  assert.equal(track.enabled,false);
  assert.equal(states.at(-1).capturing,false);
  assert.deepEqual(ws.sent.at(-1),{type:'mute',muted:true});
  capture.emit(frame);
  assert.deepEqual(ws.sent.at(-1),{type:'mute',muted:true});
  client.setMuted(false);
  assert.equal(track.enabled,true);
  assert.equal(states.at(-1).capturing,true);
  const unmuted = ws.sent.length;
  capture.emit(frame,initialGeneration);
  assert.equal(ws.sent.length,unmuted,'A queued pre-mute frame must not leak after unmute.');

  ws.receive(new ArrayBuffer(960)); // 20 ms output, plus warmup and echo tail.
  assert.equal(states.at(-1).receiving,true);
  assert.equal(states.at(-1).capturing,false);
  assert.equal(Context.instance.sources.length,1);
  const before = ws.sent.length;
  capture.emit(frame);
  assert.equal(ws.sent.length,before,'Do not return the incoming translation as mic input');
  const row = {kind:'translation',source:'zh',final:true,turnId:'some-item',text:'hello'};
  ws.receive({type:'transcript',...row});
  ws.receive({type:'transcript',...row,turnId:'<bad>'});
  assert.deepEqual(transcripts,[row]);

  client.setPlaybackPaused(true);
  assert.equal(Context.instance.sources[0].stopped,true);
  assert.equal(states.at(-1).capturing,true);
  capture.emit(frame);
  assert.equal(ws.sent.length,before + 1);
  client.stop();
  assert.deepEqual(ws.sent.at(-1),{type:'stop'});
  assert.equal(ws.readyState,3);
  assert.equal(track.stopped,true);
  assert.equal(capture.closed,true);
  assert.equal(Context.instance.state,'closed');
  assert.equal(states.at(-1).phase,'ended');
  assert.deepEqual(errors,[]);
  assert.ok(states.every(item=>!Object.hasOwn(item,'token')));
  await client.start();
  assert.equal(FakeSocket.instances.at(-1),ws,'No implicit same-token restart');
});

test('stop while permission pending disposes late tracks; invalid ready and relay close safely stop',async () => {
  const late = makeTrack();
  let allow;
  const h = harness({mediaDevices:{getUserMedia:()=>new Promise(resolve=>{allow=resolve;})}});
  await h.client.start();
  const ws = FakeSocket.instances.at(-1);
  ws.open();
  ws.receive(ready);
  assert.equal(h.states.at(-1).phase,'requesting_microphone');
  h.client.stop();
  allow({getTracks:()=>[late],getAudioTracks:()=>[late]});
  await quiet();
  assert.equal(late.stopped,true);
  assert.deepEqual(h.errors,[]);
  const bad = harness();
  await bad.client.start();
  FakeSocket.instances.at(-1).open();
  FakeSocket.instances.at(-1).receive({...ready,outputRate:22050});
  assert.deepEqual(bad.errors,['relay_audio_format_invalid']);
  assert.equal(bad.grants(),0);
  assert.equal(bad.Context.instance.state,'closed');

  const disconnected = harness();
  await disconnected.client.start();
  const dropping = FakeSocket.instances.at(-1);
  dropping.open();
  dropping.receive(ready);
  await quiet();
  dropping.close(1006);
  assert.deepEqual(disconnected.errors,['relay_disconnected']);
  assert.equal(disconnected.track.stopped,true);
  assert.equal(disconnected.states.at(-1).capturing,false);


});

test('bootstrap isolates host code and room token; only link code is shareable',async () => {
  const calls = [];
  const fetchImpl = async (url,init) => {
    calls.push([String(url),init]);
    return Response.json(calls.length === 1 ? member : {...member,role:'zh'});
  };
  assert.deepEqual(await createRealtimeRoom(relay,{accessCode:access,fetchImpl}),member);
  assert.equal(calls[0][0],relay+'/rt/rooms');
  assert.equal(calls[0][1].headers['X-Fair-Access-Code'],access);
  assert.equal(calls[0][1].credentials,'omit');
  assert.equal(calls[0][1].redirect,'error');
  assert.equal((await joinRealtimeRoom(relay,member.code.toLowerCase(),{accessCode:access,fetchImpl})).role,'zh');
  assert.equal(calls[1][0],relay+'/rt/join');
  assert.equal(calls[1][1].headers['X-Fair-Room'],member.code);
  assert.equal(calls[1][1].headers['X-Fair-Access-Code'],undefined);
  assert.ok(calls.every(([url,init])=>!url.includes(member.token)&&!init.body.includes(member.token)));
  const invite = realtimeInvite('https://valid.example.invalid/pages/index.html?internal=private#discard',member.code);
  assert.equal(invite,'https://valid.example.invalid/pages/index.html#rt='+member.code);
  assert.equal(realtimeRoomFromInvite(invite),member.code);
  assert.equal(realtimeRoomFromInvite(invite+member.token),null);
  await assert.rejects(createRealtimeRoom('http://unsafe.example.invalid',{accessCode:access,fetchImpl}),
    {code:'relay_url_invalid'});
  await assert.rejects(createRealtimeRoom(relay+'/untrusted/path',{accessCode:access,fetchImpl}),
    {code:'relay_url_invalid'});
  await assert.rejects(joinRealtimeRoom(relay,'%url',{fetchImpl}),{code:'room_code_invalid'});
});

test('full duplex forwards speech while receiving audio and attenuates without discarding playback',async()=>{
  const {client,Context,states}=harness({echoGuard:false,member:{...member,mode:'omni'}});
  try{
    await client.start();
    const ws=FakeSocket.instances.at(-1);
    ws.open();ws.receive({...ready,mode:'omni'});await quiet();
    ws.receive(new ArrayBuffer(960));
    assert.equal(states.at(-1).receiving,true);
    assert.equal(states.at(-1).capturing,true);
    const frame=new Int16Array(320).fill(3200).buffer;
    for(let i=0;i<4;i++)Worklet.instance.emit(frame);
    const source=Context.instance.sources[0];
    assert.equal(source.connections[0].gain.value,0.22);
    assert.equal(ws.sent.filter(f=>f===frame).length,4);
    assert.ok(!source.stopped);
    client.setMuted(true);
    assert.equal(source.connections[0].gain.value,1);
    assert.equal(client.state().capturing,false);
    assert.equal(client.state().receiving,true);
    client.setPlaybackPaused(true);
    assert.ok(source.stopped);
  }finally{client.stop();}
});

test('host PIN is kept as a string, never included in links or sent with free mode',async()=>{
  const headers=[];
  const fetchImpl=async(url,opts)=>{headers.push(opts.headers);return Response.json(member);};
  await assert.rejects(createRealtimeRoom(relay,{mode:'omni',accessCode:'012345',fetchImpl}));
  assert.equal(headers.length,0);
  await createRealtimeRoom(relay,{mode:'omni',accessCode:'01234567',fetchImpl});
  await createRealtimeRoom(relay,{mode:'cloud',accessCode:'01234567',fetchImpl});
  assert.equal(headers[0]['X-Fair-Access-Code'],'01234567');
  assert.equal(headers[1]['X-Fair-Access-Code'],undefined);
  assert.ok(!realtimeInvite(relay,member.code).includes('01234567'));
});

test('25 minutes start on ready, independent of the invitation and the old 15-minute limit',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {client,errors}=harness();
  await client.start();
  const ws=FakeSocket.instances.at(-1);ws.open();
  t.mock.timers.tick(100000);
  ws.receive({...ready,seconds:1500});
  await quiet();
  t.mock.timers.tick(1499999);
  assert.equal(ws.readyState,1);
  t.mock.timers.tick(1502);
  assert.deepEqual(errors,['session_expired']);
  assert.equal(ws.readyState,3);
});

test('only local recovery gates the mic, preserving playback, consent, mute and frame generations',async()=>{
  const events=[];
  const {client,Context,grants}=harness({echoGuard:false,member:{...member,mode:'omni'},onRecovery:e=>events.push(e)});
  try{
    await client.start();
    const ws=FakeSocket.instances.at(-1);
    ws.open();ws.receive({...ready,mode:'omni'});await quiet();
    const capture=Worklet.instance,frame=new ArrayBuffer(640);
    const generation=capture.controls.at(-1).generation;
    const recovery=(role,paused)=>ws.receive({type:'recovery',role,paused});
    recovery('zh',true);assert.ok(client.state().capturing);
    recovery('en',true);capture.emit(frame);assert.ok(!client.state().capturing);
    ws.receive(new ArrayBuffer(960));assert.equal(Context.instance.sources.length,1);
    recovery('zh',false);assert.ok(!client.state().capturing);
    recovery('en',false);assert.ok(client.state().capturing);
    capture.emit(frame,generation);capture.emit(frame);
    assert.equal(ws.sent.filter(x=>x===frame).length,1);
    client.setMuted(true);recovery('en',true);recovery('en',false);
    assert.ok(client.state().muted&&!client.state().capturing);
    assert.equal(grants(),1);
    assert.equal(events.length,6);
  }finally{client.stop();}
});

test('Omni chat and heartbeat survive an hour without a meeting deadline',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {client,errors}=harness({member:{...member,mode:'omni'}});
  await client.start();
  const ws=FakeSocket.instances.at(-1);ws.open();
  assert.equal(client.sendMessage('before ready'),false);
  ws.receive({...ready,mode:'omni',seconds:0,messages:true});
  await quiet();
  for(let i=0;i<360;i++){t.mock.timers.tick(10000);ws.receive({type:'ping'});}
  assert.deepEqual(errors,[]);
  assert.equal(client.sendMessage('你好'),true);
  assert.deepEqual(ws.sent.at(-1),{type:'message',text:'你好'});
  assert.equal(client.sendMessage('a'.repeat(601)),false);
  client.stop();
  assert.equal(client.sendMessage('after leave'),false);
});

async function interruptAudio(state='interrupted'){
  const h=harness({member:{...member,mode:'omni'},echoGuard:false});
  await h.client.start();
  const ws=FakeSocket.instances.at(-1),ctx=h.Context.instance;
  ws.open();ws.receive({...ready,mode:'omni',messages:true});await quiet();
  const worklet=Worklet.instance,old=worklet.controls.at(-1).generation;
  ws.receive(new ArrayBuffer(960));
  ctx.state=state;
  ctx.onstatechange();
  return {...h,ctx,ws,worklet,old};
}

test('interruption mutes the same room and preserves chat until explicit resume',async()=>{
  const {client,ctx,worklet,old,ws,errors,track,grants}=await interruptAudio();
  try{
    assert.equal(client.state().audioPaused,true);
    assert.equal(client.state().capturing,false);
    assert.equal(track.enabled,false);
    assert.equal(ctx.sources[0].stopped,true);
    assert.deepEqual(ws.sent.at(-1),{type:'mute',muted:true});
    ctx.state='running';ctx.onstatechange();
    ws.receive(new ArrayBuffer(960));
    assert.equal(ctx.sources.length,1);
    worklet.emit(new ArrayBuffer(640));
    assert.equal(ws.sent.at(-1).type,'mute');
    assert.equal(client.sendMessage('Can you wait?'),true);
    assert.equal(await client.resumeAudio(),true);
    assert.deepEqual(ws.sent.at(-1),{type:'mute',muted:false});
    assert.equal(track.enabled,true);
    assert.equal(grants(),1);
    worklet.emit(new ArrayBuffer(640),old);
    assert.equal(ws.sent.at(-1).type,'mute');
    worklet.emit(new ArrayBuffer(640));
    assert.equal(ws.sent.at(-1).byteLength,640);
    ws.receive(new ArrayBuffer(960));
    assert.equal(ctx.sources.length,2);
    assert.deepEqual(errors,[]);
  }finally{client.stop();}
});

test('blocked resume can be retried and respects manual mic and speaker mute',async()=>{
  const {client,ctx,ws,track}=await interruptAudio('suspended');
  try{
    const original=ctx.resume;
    ctx.resume=async()=>{throw Error('locked');};
    assert.equal(await client.resumeAudio(),false);
    assert.equal(ws.readyState,1);
    client.setMuted(true);client.setPlaybackPaused(true);
    ctx.resume=original;
    assert.equal(await client.resumeAudio(),true);
    assert.equal(track.enabled,false);
    assert.equal(client.state().capturing,false);
    ws.receive(new ArrayBuffer(960));
    assert.equal(ctx.sources.length,1);
    client.setMuted(false);
    assert.equal(client.state().capturing,true);
  }finally{client.stop();}
});

test('late audio permission cannot reopen a stopped microphone',async()=>{
  const {client,ctx,track,ws}=await interruptAudio();
  let resolve;
  ctx.resume=()=>new Promise(r=>{resolve=r;});
  const pending=client.resumeAudio();
  client.stop();resolve();
  assert.equal(await pending,false);
  assert.equal(track.stopped,true);
  assert.equal(ws.sent.at(-1).type,'stop');
});

test('a stalled resume times out without ending the room',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {client,ctx,ws}=await interruptAudio();
  try{
    ctx.resume=()=>new Promise(()=>{});
    const pending=client.resumeAudio();
    t.mock.timers.tick(3501);
    assert.equal(await pending,false);
    assert.equal(ws.readyState,1);
    assert.equal(client.state().audioPaused,true);
  }finally{client.stop();}
});

test('meeting route switches after loss, resumes once and blocks stale media',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let consent=0;
  const h=harness({member:{...member,mode:'omni'},relay:'https://fair-voice-bridge.pages.dev',onStorageConsent:()=>consent++});
  t.after(()=>h.client.stop());
  await h.client.start();
  const first=FakeSocket.instances.at(-1);
  const packet={...ready,mode:'omni',messages:true};
  first.open();first.receive(packet);await quiet();
  const worklet=Worklet.instance,old=worklet.controls.at(-1).generation;
  first.close(1006);
  assert.equal(h.client.state().capturing,false);
  assert.equal(h.client.sendMessage('test'),false);
  t.mock.timers.tick(300);
  const next=FakeSocket.instances.at(-1);
  assert.equal(next.url,'wss://fair-interpreter.123040005.workers.dev/rt/ws');
  next.open();
  assert.equal(next.sent[0].resume,true);
  assert.equal(next.sent[0].token,member.token);
  first.receive({type:'ended'});
  assert.equal(h.client.state().reconnecting,true);
  next.receive(packet);
  assert.equal(h.client.state().capturing,true);
  assert.equal(h.grants(),1);assert.equal(consent,1);
  worklet.emit(new ArrayBuffer(640),old);
  assert.ok(!next.sent.some(x=>x instanceof ArrayBuffer));
  worklet.emit(new ArrayBuffer(640));
  assert.equal(next.sent.at(-1).byteLength,640);
  next.receive({type:'link',paused:true});
  assert.equal(h.client.state().capturing,false);
  h.client.setMuted(true);
  next.receive({type:'link',paused:false});
  assert.equal(h.client.state().capturing,false);
  assert.deepEqual(h.errors,[]);
});

test('a lost heartbeat retries briefly and stale handshakes cannot outlive Leave',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness({member:{...member,mode:'omni'}});
  await h.client.start();
  const first=FakeSocket.instances.at(-1);first.open();
  first.receive({...ready,mode:'omni'});await quiet();
  first.receive({type:'ping'});
  t.mock.timers.tick(28000);
  assert.equal(h.client.state().lossReason,'heartbeat');
  t.mock.timers.tick(300);
  const second=FakeSocket.instances.at(-1);
  second.dispatchEvent(new Event('error'));
  const count=FakeSocket.instances.length;
  h.client.stop();t.mock.timers.tick(75000);
  assert.equal(FakeSocket.instances.length,count);
  assert.equal(h.track.stopped,true);
  assert.deepEqual(h.errors,[]);
});

test('first live heartbeat can go missing, retries end with a specific error',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const h=harness({member:{...member,mode:'omni'}});
  await h.client.start();
  const first=FakeSocket.instances.at(-1);first.open();
  first.receive({...ready,mode:'omni'});await quiet();
  t.mock.timers.tick(28000);
  assert.equal(h.client.state().lossReason,'heartbeat');
  t.mock.timers.tick(60001);
  assert.deepEqual(h.errors,['relay_timeout']);
  assert.equal(h.track.stopped,true);
});

test('stock preload stays outside the room credentials and guest invite',async()=>{
  const keys=[];
  const opts={accessCode:access,onIntroduction:key=>keys.push(key),
    fetchImpl:async()=>Response.json({...member,mode:'omni',intro:'preview-only'})};
  const host=await createRealtimeRoom(relay,{...opts,mode:'omni'});
  assert.deepEqual(keys,['preview-only']);
  assert.equal(host.intro,undefined);
  const invite=realtimeInvite(relay+'/#intro=preview-only',host.code);
  assert.equal(invite,relay+'/#rt='+member.code);
  await createRealtimeRoom(relay,{...opts,mode:'cloud'});
  assert.deepEqual(keys,['preview-only']);
});
