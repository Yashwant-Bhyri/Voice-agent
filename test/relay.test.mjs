import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{FairHub,Room} from '../worker.mjs';
import {attachQwen,config,configured} from '../providers.mjs';

class Socket extends EventTarget {
  sent=[];
  accept(){}
  send(data){this.sent.push(typeof data==='string'?JSON.parse(data):data);}
  message(data){this.dispatchEvent(new MessageEvent('message',{data:data instanceof ArrayBuffer?data:JSON.stringify(data)}));}
  close(){if(!this.closed){this.closed=true;this.dispatchEvent(new Event('close'));}}
}
const base='https://example.org';
const post=(hub,path,headers)=>hub.fetch(new Request(base+'/rt/'+path,{method:'POST',headers}));
function pair(mode,ai={}){
  const hub=new FairHub({storage:{sql:{exec(){}}}},{AI:ai});
  hub.reserve=()=>true;
  const room=new Room(hub,mode);hub.rooms.set(room.code,room);
  const a=room.member('en'),b=room.member('zh');
  const connect=(member,consent=true)=>{
    const ws=new Socket();hub.accept(ws);ws.message({...member,type:'hello',consent});return ws;
  };
  return {a,b,room,hub,connect};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('wrong origin and unauthenticated Qwen fail closed',async()=>{
  const denied=await worker.fetch(new Request(base+'/rt/rooms',{method:'POST',headers:{origin:'https://evil.invalid'}}),{});
  assert.equal(denied.status,403);
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'separate-random-test-code-1234567'};
  assert.ok(configured(env));
  assert.equal(configured({...env,DASHSCOPE_API_KEY:env.FAIR_ACCESS_CODE}),false);
  const hub=new FairHub({storage:{sql:{exec(){}}}},env);
  assert.equal(post(hub,'rooms',{'X-Fair-Mode':'omni'}).status,403);
  assert.equal(hub.rooms.size,0);
});
test('no early audio, no third seat, no reuse, both directions and mute',()=>{
  const {a,b,connect,hub}=pair('check');
  assert.equal(post(hub,'join',{'X-Fair-Room':a.code}).status,409);
  assert.ok(connect(b,false).closed);
  const left=connect(a);
  assert.ok(connect(a).closed);
  left.message(new ArrayBuffer(640));
  assert.ok(!left.sent.some(x=>x.type==='ready'));
  const right=connect(b);
  for(const ws of [left,right])assert.equal(ws.sent.filter(x=>x.type==='ready').length,1);
  const f1=new Int16Array(320).fill(11).buffer,f2=new Int16Array(320).fill(22).buffer;
  left.message(f1);right.message(f2);
  assert.equal(left.sent.at(-1),f2);assert.equal(right.sent.at(-1),f1);
  left.message({type:'mute',muted:true});left.message(f2);assert.equal(right.sent.at(-1).activity,'muted');assert.deepEqual(right.sent.filter(x=>x instanceof ArrayBuffer),[f1]);
  right.close();assert.ok(left.closed);assert.equal(hub.rooms.size,0);
  assert.ok(connect(a).closed);
});
test('simulated Cloudflare AI processes voiced PCM after silence and typed replies in order',async()=>{
  const jobs=[];
  const ai={async run(model,opts){
    if(opts.messages)throw Error('exercise fallback');
    jobs.push(opts);
    if(opts.audio){assert.equal(Buffer.from(opts.audio,'base64').toString('ascii',0,4),'RIFF');return {text:'Good morning'};}
    return {translated_text:opts.target_lang==='zh'?'早上好':'Hello'};
  }};
  const {a,b,connect}=pair('cloud',ai);const left=connect(a),right=connect(b);
  try{
    for(let i=0;i<20;i++)left.message(new Int16Array(320).fill(3000).buffer);
    assert.equal(jobs.length,0);
    for(let i=0;i<28;i++)left.message(new ArrayBuffer(640));
    await tick();
    assert.equal(right.sent.at(-1).text,'早上好');
    right.message({type:'text',text:'你好'});await tick();
    assert.equal(left.sent.at(-1).text,'Hello');
    assert.deepEqual(jobs.map(x=>x.target_lang),[undefined,'zh','en']);
  }finally{left.close();}
});
for(const mode of ['omni','translate'])test(mode+' waits for provider and routes synthesized audio only to peer',()=>{
  const {room}=pair(mode);
  const {en,zh}=room.seats;
  en.ws=new Socket();zh.ws=new Socket();
  const ws=new Socket();
  try{
    attachQwen(room,en,ws);
    ws.message({type:'session.created'});
    assert.deepEqual(ws.sent[0],config(mode,'en'));
    if(mode==='omni')assert.match(ws.sent[0].session.instructions,/Mandarin/);
    else assert.equal(ws.sent[0].session.translation.language,'zh');
    ws.message({type:'session.updated'});assert.ok(!room.active);room.ready(zh);
    for(let i=0;i<5;i++)room.receive(en,new ArrayBuffer(640));
    assert.equal(Buffer.from(ws.sent.at(-1).audio,'base64').length,3200);
    ws.message({type:'response.audio.delta',delta:'AQACAA=='});
    assert.deepEqual([...zh.ws.sent.at(-1)],[1,0,2,0]);
    assert.equal(en.ws.sent.at(-1).type,'ready');
    ws.message({type:'response.audio_transcript.delta',item_id:'item_1',delta:'你好'});
    assert.equal(en.ws.sent.at(-1).text,'你好');
    ws.message({type:'error',message:'private provider error'});
    assert.ok(room.closed);assert.doesNotMatch(JSON.stringify(en.ws.sent),/private/);
  }finally{room.end();}
});
test('free model reports a translated reply to each member and never publishes hidden reasoning',async()=>{
  const ai={async run(model,opts){
    assert.match(model,/qwen3\.8/);
    return {choices:[{message:{content:'<think>private</think>我能发给您吗？'}}]};
  }};
  const {a,b,connect}=pair('cloud',ai);
  const left=connect(a),right=connect(b);
  try{
    left.message({type:'text',text:'Can I send it to you?'});
    await tick();
    for(const ws of [left,right]){
      assert.equal(ws.sent.at(-1).text,'我能发给您吗？');
      assert.equal(ws.sent.at(-1).kind,'translation');
    }
  }finally{left.close();}
});
test('configuration reports only booleans and rejects provider keys as host codes',async()=>{
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'separate-random-test-code-1234567'};
  const check=async()=>await (await worker.fetch(new Request(base+'/rt/health'),env)).json();
  const h=await check();
  assert.deepEqual(h.settings,{workspace:true,key:true,host:true});
  assert.equal(h.qwen,true);
  for(const value of Object.values(env))assert.ok(!JSON.stringify(h).includes(value));
  env.FAIR_ACCESS_CODE='sk-'+env.FAIR_ACCESS_CODE;
  assert.equal((await check()).qwen,false);
});
test('participant activity and mute signals follow actual input',()=>{
  const {a,b,connect}=pair('cloud');
  const left=connect(a),right=connect(b);
  try{
    left.message({type:'mic_ready'});
    assert.equal(right.sent.at(-1).activity,'listening');
    left.message(new Int16Array(320).fill(4000).buffer);
    assert.equal(right.sent.at(-1).activity,'speaking');
    left.message({type:'mute',muted:true});
    left.message(new Int16Array(320).fill(5000).buffer);
    assert.equal(right.sent.at(-1).activity,'muted');
  }finally{right.close();}
});

test('transcript retention on the host requires both opt-ins',()=>{
  for(const l of [false,true])for(const r of [false,true]){
    const {a,b,connect}=pair('cloud');
    const left=connect({...a,saveCaptions:l}),right=connect({...b,saveCaptions:r});
    for(const socket of [left,right])assert.equal(socket.sent.find(m=>m.type==='ready').saveCaptions,l&&r);
    left.close();
  }
});
test('two independent Omni sessions handle overlapping input and return each voice to the opposite phone',()=>{
  const {room}=pair('omni');
  const {en,zh}=room.seats;
  try{
    for(const seat of [en,zh]){
      seat.ws=new Socket();
      const ws=new Socket();attachQwen(room,seat,ws);ws.message({type:'session.created'});
      const config=ws.sent[0].session;
      assert.equal(config.turn_detection.type,'semantic_vad_ec');
      assert.match(config.instructions,seat===en?/professional Mandarin/:/natural English/);
      ws.message({type:'session.updated'});
    }
    for(let i=0;i<10;i++){
      room.receive(en,new Int16Array(320).fill(1111).buffer);
      if(i===5)en.upstream.message({type:'response.audio.delta',delta:'AQACAA=='});
      room.receive(zh,new Int16Array(320).fill(2222).buffer);
    }
    zh.upstream.message({type:'response.audio.delta',delta:'AwAEAA=='});
    assert.deepEqual([...zh.ws.sent.find(Buffer.isBuffer)],[1,0,2,0]);
    assert.deepEqual([...en.ws.sent.find(Buffer.isBuffer)],[3,0,4,0]);
    for(const seat of [en,zh]){
      assert.equal(seat.upstream.sent.length,3);
      assert.equal(Buffer.from(seat.upstream.sent[2].audio,'base64').readInt16LE(),seat===en?1111:2222);
    }
  }finally{room.end();}
});
test('host password supports password-manager punctuation, but never a short code, spaces or an API key',async()=>{
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'test-only-with!%$:punctuation&'};
  const hub=new FairHub({storage:{sql:{exec(){return {toArray:()=>[]};}}}},env);
  assert.equal(post(hub,'rooms',{'X-Fair-Mode':'omni','X-Fair-Access-Code':env.FAIR_ACCESS_CODE}).status,201);
  for(const room of hub.rooms.values())room.end();
  for(const code of ['1234','test-only-with spaces in this field',env.DASHSCOPE_API_KEY]){
    env.FAIR_ACCESS_CODE=code;
    const report=await (await worker.fetch(new Request(base+'/rt/health'),env)).json();
    assert.ok(report.hostEntered&&!report.settings.host&&!report.qwen);
    assert.equal(JSON.stringify(report).includes(code),false);
  }
});

test('eight-digit PIN with leading zero works and global five-failure cooldown survives hub restart',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(':memory:');
  const ctx={storage:{sql:{exec(sql,...args){
    const result=db.prepare(sql).all(...args);return {toArray:()=>result};
  }}}};
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567',AI:{}};
  const hub=new FairHub(ctx,env);
  try{
    assert.ok(configured(env));assert.ok(!configured({...env,FAIR_ACCESS_CODE:'123456'}));
    assert.equal(hub.authorizeHost(env.FAIR_ACCESS_CODE,100),null);
    for(let i=1;i<=4;i++)assert.equal(hub.authorizeHost('00000000',100+i),'access_required');
    assert.equal(hub.authorizeHost('00000000',105),'host_cooldown');
    const restarted=new FairHub(ctx,env);
    assert.equal(restarted.authorizeHost(env.FAIR_ACCESS_CODE,600104),'host_cooldown');
    assert.equal(restarted.authorizeHost(env.FAIR_ACCESS_CODE,600105),null);
    assert.equal(restarted.authorizeHost('00000000',600106),'access_required');
    assert.equal(restarted.authorizeHost(env.FAIR_ACCESS_CODE,600107),null);
    assert.deepEqual(db.prepare('SELECT * FROM usage').all(),[]);
  }finally{db.close();}
});

test('eight mixed characters work from the meeting client to a Qwen room, seven are rejected',async()=>{
  const {createRealtimeRoom}=await import('../docs/realtime-client.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'aB3cD7z2'};
  const hub=new FairHub({storage:{sql:{exec(){return {toArray:()=>[]};}}}},env);
  const fetchImpl=(url,opts)=>hub.fetch(new Request(url,opts));
  try{
    assert.equal(configured({...env,FAIR_ACCESS_CODE:'aB3cD7z'}),false);
    await assert.rejects(createRealtimeRoom(base,{mode:'omni',accessCode:'aB3cD7z',fetchImpl}));
    const host=await createRealtimeRoom(base,{mode:'omni',accessCode:env.FAIR_ACCESS_CODE,fetchImpl});
    assert.equal(host.role,'en');
    assert.equal(host.mode,'omni');
    assert.equal(host.code.length,20);
  }finally{for(const room of hub.rooms.values())room.end();}
});

test('live rooms have no deadline and the free relay test remains 30 seconds',()=>{
  for(const mode of ['cloud','check']){
    const {a,b,connect,room}=pair(mode);
    const left=connect(a),right=connect(b);
    try{
      const seconds=mode==='cloud'?0:30;
      for(const ws of [left,right])assert.equal(ws.sent.find(p=>p.type==='ready').seconds,seconds);
      if(seconds)assert.ok(Math.abs(room.expires-Date.now()-seconds*1000)<1000);
      else assert.equal(room.expires,Infinity);
    }finally{room.end();}
  }
});

test('host-only Qwen check compares the Beijing host and waits for session.updated without audio',async t=>{
  const {checkQwenConnection}=await import('../docs/realtime-client.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567'};
  const hub=new FairHub({storage:{sql:{exec(){return {toArray:()=>[]};}}}},env);
  const reservations=[];
  hub.reserve=(kind,max)=>{reservations.push([kind,max]);return true;};
  const ws=new Socket();
  const mock=t.mock.method(globalThis,'fetch',async()=>({webSocket:ws}));
  const fetchImpl=(url,opts)=>hub.fetch(new Request(url,opts));
  const check=opts=>checkQwenConnection(base,{mode:'omni',accessCode:env.FAIR_ACCESS_CODE,fetchImpl,...opts});
  await assert.rejects(check({accessCode:'12345678'}),{code:'access_required'});
  await assert.rejects(check({workspace:'sk-fake'}),{code:'workspace_format'});
  await assert.rejects(check({workspace:'llm-other'}),{code:'workspace_mismatch'});
  assert.equal(mock.mock.callCount(),0);
  const result=check({workspace:'https://ws-demo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1'});
  await tick();
  ws.message({type:'session.created'});
  assert.deepEqual(ws.sent,[config('omni','en')]);
  assert.ok(!ws.closed);
  ws.message({type:'session.updated'});
  assert.equal(await result,true);
  assert.ok(ws.closed);
  assert.equal(hub.rooms.size,0);
  assert.deepEqual(reservations,[['qwen-check',12]]);
  const [url,opts]=mock.mock.calls[0].arguments;
  assert.equal(url,'https://ws-demo.cn-beijing.maas.aliyuncs.com/api-ws/v1/realtime?model=qwen3.8-omni-flash-realtime');
  assert.equal(opts.method,'GET');
  assert.deepEqual(opts.headers,{Upgrade:'websocket',Authorization:'Bearer '+env.DASHSCOPE_API_KEY,'User-Agent':'MeetingBuddy/1.0'});
  assert.equal(opts.redirect,'manual');
  assert.ok(!JSON.stringify(opts).includes(env.FAIR_ACCESS_CODE));
});
test('Beijing host normalization cannot redirect an API key',async()=>{
  const {workspaceId}=await import('../providers.mjs');
  assert.equal(workspaceId(' https://WS-Example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1 '),'ws-example');
  assert.equal(workspaceId('llm-test'),'llm-test');
  for(const bad of ['sk-example','https://evil.net','ws-test.cn-beijing.maas.aliyuncs.com.evil.net','ws-test.ap-southeast-1.maas.aliyuncs.com','https://ws-demo','x@y','x:8080'])assert.equal(workspaceId(bad),'');
});
test('Qwen HTTP, DNS and session failures return safe distinct reasons',async t=>{
  const {checkQwen}=await import('../providers.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567'};
  let reply;
  t.mock.method(globalThis,'fetch',()=>reply());
  for(const [status,code,expected] of [[401,'','key'],[403,'','forbidden'],[404,'ModelNotFound','model'],[400,'Endpoint.AccessDenied','endpoint_denied'],[429,'','quota'],[502,'private','http_502']]){
    reply=()=>Response.json({code,message:JSON.stringify(env)},{status});
    assert.equal(await checkQwen(env,'omni'),'provider_'+expected);
  }
  reply=()=>{throw Error('DNS '+env.DASHSCOPE_WORKSPACE_ID);};
  assert.equal(await checkQwen(env,'omni'),'provider_dns');
  const ws=new Socket();reply=()=>({webSocket:ws});
  const checking=checkQwen(env,'omni');
  await tick();ws.message({type:'session.created'});
  ws.message({type:'error',error:{code:'InvalidParameter',message:env.DASHSCOPE_API_KEY}});
  assert.equal(await checking,'provider_settings');assert.ok(ws.closed);
});
test('HTTP 400 distinguishes endpoint, model, gateway, protocol and unknown failures without leaking response data',async t=>{
  const {checkQwen}=await import('../providers.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567'};
  let body;
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(body,{status:400}));
  const cases=[
    [JSON.stringify({code:'BadRequest.IllegalEndpoint',message:'private'}),'provider_endpoint_invalid'],
    [JSON.stringify({error:{code:'invalid_request_error',message:'You must provide a model parameter.'}}),'provider_model_request'],
    [JSON.stringify({header:{error_code:'InvalidApiKey'}}),'provider_access'],
    [JSON.stringify({Code:'InvalidParameter',Message:'业务空间异常'}),'provider_workspace_hint'],
    [JSON.stringify({code:'unknown',message:env.DASHSCOPE_API_KEY}),'provider_request_400'],
    ['<html>400 Bad Request</html>','provider_gateway_400'],
    ['Invalid Sec-WebSocket-Key','provider_ws_headers'],
    ['secret '+env.FAIR_ACCESS_CODE,'provider_http_400'],
    [null,'provider_http_400'],
    ['a'.repeat(8300),'provider_http_400']
  ];
  for(const [value,expected] of cases){
    body=value;
    assert.equal(await checkQwen(env,'omni'),expected);
  }
  assert.equal(mock.mock.callCount(),cases.length,'never retry with other credentials, models or hosts');
});

test('a mismatched host cannot create a paid room and comparisons require authentication',async t=>{
  const {createRealtimeRoom}=await import('../docs/realtime-client.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567'};
  const hub=new FairHub({storage:{sql:{exec(){return {toArray:()=>[]};}}}},env);
  const calls=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected upstream call');});
  const quota=t.mock.method(hub,'reserve',()=>false);
  const fetchImpl=(url,options)=>hub.fetch(new Request(url,options));
  const room=(workspace,accessCode=env.FAIR_ACCESS_CODE)=>createRealtimeRoom(base,{mode:'omni',accessCode,workspace,fetchImpl});
  await assert.rejects(room('ws-other','00000000'),{code:'access_required'});
  await assert.rejects(room('ws-other'),{code:'workspace_mismatch'});
  await assert.rejects(room('ws-demo.ap-southeast-1.maas.aliyuncs.com'),{code:'workspace_format'});
  assert.equal(hub.rooms.size,0);
  try{
    const member=await room('https://ws-demo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1');
    assert.equal(member.role,'en');
    assert.ok(!JSON.stringify(member).includes('ws-demo'));
    assert.equal(hub.rooms.size,1);
    assert.equal(calls.mock.callCount(),0);
    assert.equal(quota.mock.callCount(),0);
  }finally{for(const room of hub.rooms.values())room.end();}
});

test('workspace routing, key and model permission errors remain distinct even with workspace in the message',async t=>{
  const {checkQwen}=await import('../providers.mjs');
  const env={DASHSCOPE_WORKSPACE_ID:'ws-demo',DASHSCOPE_API_KEY:'test-key-only',FAIR_ACCESS_CODE:'01234567'};
  let reply;
  t.mock.method(globalThis,'fetch',async()=>Response.json(reply,{status:400}));
  for(const [code,expected] of [
    ['WorkSpaceNotFound','workspace_missing'],['Workspace.AccessDenied','workspace_denied'],
    ['Model.AccessDenied','model_denied'],['BadRequest.IllegalEndpoint','endpoint_invalid'],
    ['Endpoint.AccessDenied','endpoint_denied'],['InvalidApiKey','access'],['BadRequest','workspace_hint']
  ]){
    reply={code,message:'Error in workspace ws-demo '+env.DASHSCOPE_API_KEY};
    assert.equal(await checkQwen(env,'omni'),'provider_'+expected);
  }
  reply={code:'BadRequest',message:'The model is unavailable in this workspace.'};
  assert.equal(await checkQwen(env,'omni'),'provider_model_request');
});

test('25 minutes of overlapping mic frames tolerate independent clock drift and repeated 2.5s delivery stalls',t=>{
  let now=100000;
  t.mock.method(Date,'now',()=>now);
  const {room}=pair('omni');
  const {en,zh}=room.seats;
  const frame=new ArrayBuffer(640);
  let left=0,right=0;
  try{
    en.ws=new Socket();zh.ws=new Socket();
    en.push=()=>left++;zh.push=()=>right++;
    room.ready(en);room.ready(zh);
    // Drive one phone at 51 fps with a burst every 10 s, the other at 50.
    const start=now;
    let sent=0;
    for(let ms=0;ms<1500000;ms+=20){
      now=start+ms;
      room.receive(zh,frame);
      const local=ms%10000;
      if(local<2480)continue;
      const due=Math.floor((ms+20)*51/1000);
      while(sent<due){room.receive(en,frame);sent++;}
      assert.ok(!room.closed);
    }
    assert.equal(left,76500);
    assert.equal(right,75000);
  }finally{room.end();}
});

test('excess audio stays bounded per phone and normal input immediately resumes',t=>{
  let now=100000;
  t.mock.method(Date,'now',()=>now);
  const {room,a,b,connect}=pair('check'),left=connect(a),right=connect(b);
  const frame=new ArrayBuffer(640);
  const count=ws=>ws.sent.filter(x=>x instanceof ArrayBuffer).length;
  try{
    for(let i=0;i<200;i++)left.message(frame);
    assert.equal(count(right),150);
    right.message(frame);assert.equal(count(left),1);
    for(let i=0;i<100;i++){now+=20;left.message(frame);}
    assert.equal(count(right),250);
    assert.ok(!room.closed);
    right.message(new ArrayBuffer(642));
    assert.equal(left.sent.at(-1).code,'invalid_audio');
  }finally{room.end();}
});

test('sustained double-speed input still ends the room and caps forwarding',t=>{
  let now=100000;
  t.mock.method(Date,'now',()=>now);
  const {room,a,b,connect}=pair('check'),left=connect(a),right=connect(b);
  const frame=new ArrayBuffer(640);
  try{
    for(let i=0;i<2100&&!room.closed;i++){now+=10;left.message(frame);}
    assert.ok(room.closed);
    assert.equal(left.sent.at(-1).code,'input_limit');
    assert.equal(right.sent.at(-1).code,'input_limit');
    assert.ok(right.sent.filter(x=>x instanceof ArrayBuffer).length<=150+53*21);
  }finally{room.end();}
});

test('browser relay check exercises actual room handlers and rejects a missing frame',async t=>{
  const {checkRelay}=await import('../docs/check.mjs');
  const hub=new FairHub({storage:{sql:{exec(){}}}},{});
  t.mock.method(globalThis,'fetch',(url,opts)=>hub.fetch(new Request(url,opts)));
  const Original=globalThis.WebSocket;
  t.after(()=>{globalThis.WebSocket=Original;});
  let drop=false;
  globalThis.WebSocket=class {
    constructor(){
      const server=this.server=new Socket();
      hub.accept(server);
      server.send=data=>queueMicrotask(()=>this.onmessage({data}));
      queueMicrotask(()=>this.onopen());
    }
    send(data){
      if(typeof data==='string')this.server.message(JSON.parse(data));
      else if(!drop||data[0]!==14)this.server.message(data.buffer);
    }
    close(){this.server.close();}
  };
  assert.equal(await checkRelay(base),150);
  assert.equal(hub.rooms.size,0);
  drop=true;
  await assert.rejects(checkRelay(base),/interrupted/);
  assert.equal(hub.rooms.size,0);
});

async function liveQwen(t,mode='omni',resumable=false){
  t.mock.timers.enable({apis:['setTimeout']});
  const {room,hub,a,b,connect}=pair(mode);
  hub.env={DASHSCOPE_WORKSPACE_ID:'ws-test',DASHSCOPE_API_KEY:'fake-api-key',FAIR_ACCESS_CODE:'01234567'};
  const sockets=[];
  const reservations=t.mock.method(hub,'reserve',()=>true);
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>{
    const ws=new Socket();sockets.push(ws);return {webSocket:ws};
  });
  const left=connect({...a,resumable}),right=connect({...b,resumable});
  t.after(()=>room.end());
  await tick();
  const configure=ws=>{ws.message({type:'session.created'});ws.message({type:'session.updated'});};
  sockets.forEach(configure);
  assert.ok(room.active);
  const advance=async ms=>{t.mock.timers.tick(ms);await tick();};
  return {room,left,right,connect,a,b,sockets,configure,advance,reservations,fetchMock};
}
const sendPacket=(client,n)=>{for(let i=0;i<5;i++)client.message(new Int16Array(320).fill(n).buffer);};

for(const mode of ['omni','translate'])test(mode+' reconnects only the lost direction with no replay, new invite, quota debit or clock reset',async t=>{
  const {room,left,right,sockets,configure,advance,reservations}=await liveQwen(t,mode);
  const expires=room.expires;
  const [en,zh]=sockets;
  sendPacket(left,17);
  left.message(new ArrayBuffer(640));
  en.close();
  assert.ok(!room.closed);
  for(const client of [left,right])assert.deepEqual(client.sent.at(-1),{type:'recovery',role:'en',paused:true});
  sendPacket(left,18);sendPacket(right,19);
  assert.equal(en.sent.length,2);
  assert.equal(zh.sent.at(-1).type,'input_audio_buffer.append');
  zh.message({type:'response.audio.delta',delta:'AwAEAA=='});
  assert.deepEqual([...left.sent.at(-1)],[3,0,4,0]);
  await advance(250);
  assert.equal(sockets.length,3);
  const replacement=sockets[2];
  sendPacket(left,20);assert.deepEqual(replacement.sent,[]);
  configure(replacement);
  assert.deepEqual(replacement.sent,[config(mode,'en')]);
  en.message({type:'error',error:{code:'quota'}});
  en.message({type:'response.audio.delta',delta:'AwAEAA=='});
  en.dispatchEvent(new Event('error'));
  for(const client of [left,right]){
    assert.deepEqual(client.sent.at(-1),{type:'recovery',role:'en',paused:false});
    assert.equal(client.sent.filter(m=>m.type==='ready').length,1);
  }
  sendPacket(left,21);
  assert.deepEqual(Buffer.from(replacement.sent.at(-1).audio,'base64'),Buffer.from(new Int16Array(1600).fill(21).buffer));
  replacement.message({type:'response.audio.delta',delta:'AQACAA=='});
  assert.deepEqual([...right.sent.at(-1)],[1,0,2,0]);
  assert.equal(room.expires,expires);
  assert.equal(reservations.mock.callCount(),1);
  assert.ok(!zh.closed&&!room.closed);
});

test('simultaneous upstream failures recover independently, stale events cannot restart them and mute survives',async t=>{
  const {room,left,right,sockets,advance,configure}=await liveQwen(t);
  right.message({type:'mute',muted:true});
  sockets[0].message({type:'session.finished'});
  sockets[1].dispatchEvent(new Event('error'));
  await advance(300);
  assert.equal(sockets.length,4);
  configure(sockets[3]);
  assert.equal(room.seats.en.recovering,true);
  sendPacket(right,22);assert.equal(sockets[3].sent.length,1);
  right.message({type:'mute',muted:false});sendPacket(right,23);
  assert.equal(sockets[3].sent.length,2);
  configure(sockets[2]);
  await advance(8500);
  assert.equal(sockets.length,4);
  assert.ok(!room.closed&&!left.closed&&!right.closed);
});

test('failed send, missing configuration and repeated close have a finite retry budget',async t=>{
  const {left,sockets,advance,room}=await liveQwen(t);
  sockets[0].send=()=>{throw Error('private transport info');};
  sendPacket(left,12);
  await advance(250);assert.equal(sockets.length,3);
  await advance(8000);assert.ok(sockets[2].closed);
  await advance(1200);assert.equal(sockets.length,4);
  sockets[3].close();await advance(30000);
  assert.ok(room.closed);assert.equal(sockets.length,4);
  assert.deepEqual(left.sent.at(-1),{type:'error',code:'recovery_en_provider_closed'});
});

test('leaving cancels pending reconnects and disposes an in-flight replacement',async t=>{
  const {left,sockets,advance,fetchMock}=await liveQwen(t);
  let finish;
  fetchMock.mock.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  sockets[0].close();await advance(250);
  sockets[1].close();left.message({type:'stop'});
  const late=new Socket();finish({webSocket:late});
  await advance(20000);
  assert.ok(late.closed);assert.deepEqual(late.sent,[]);
  assert.equal(fetchMock.mock.callCount(),3);
});

test('explicit policy close is terminal, stays private and never retries',async t=>{
  const {left,sockets,advance}=await liveQwen(t);
  sockets[1].dispatchEvent(Object.assign(new Event('close'),{code:1008,reason:'private'}));
  await advance(20000);
  assert.equal(sockets.length,2);
  assert.deepEqual(left.sent.at(-1),{type:'error',code:'provider_policy'});
});

test('a provider quota rejection on recovery is never retried',async t=>{
  const {left,sockets,advance,fetchMock}=await liveQwen(t);
  fetchMock.mock.mockImplementation(async()=>Response.json({code:'QuotaExceeded'},{status:429}));
  sockets[1].close();
  await advance(250);await advance(20000);
  assert.equal(fetchMock.mock.callCount(),3);
  assert.deepEqual(left.sent.at(-1),{type:'error',code:'provider_quota'});
});

test('startup close holds both mics until the replacement has accepted settings',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {room,hub,a,b,connect}=pair('omni');
  hub.env={DASHSCOPE_WORKSPACE_ID:'ws-test',DASHSCOPE_API_KEY:'fake-api-key',FAIR_ACCESS_CODE:'01234567'};
  const sockets=[];
  t.mock.method(globalThis,'fetch',async()=>{
    const ws=new Socket();sockets.push(ws);return {webSocket:ws};
  });
  try{
    const left=connect(a),right=connect(b);
    await tick();
    sockets[0].message({type:'session.created'});
    sockets[0].message({type:'session.updated'});
    sockets[0].close();
    sockets[1].message({type:'session.created'});
    sockets[1].message({type:'session.updated'});
    t.mock.timers.tick(250);await tick();
    assert.ok(!room.active);
    sockets[2].message({type:'session.created'});
    assert.deepEqual(sockets[2].sent,[config('omni','en')]);
    sockets[2].message({type:'session.updated'});
    assert.ok(room.active);
    for(const client of [left,right]){
      assert.equal(client.sent.filter(m=>m.type==='ready').length,1);
      assert.ok(!client.sent.some(m=>m.type==='recovery'));
    }
  }finally{room.end();}
});

test('standalone Qwen connection check reports a closed socket once without recovery',async t=>{
  const {checkQwen}=await import('../providers.mjs');
  const ws=new Socket();
  const request=t.mock.method(globalThis,'fetch',async()=>({webSocket:ws}));
  const check=checkQwen({DASHSCOPE_WORKSPACE_ID:'ws-test',DASHSCOPE_API_KEY:'fake-api-key',FAIR_ACCESS_CODE:'01234567'},'omni');
  await tick();
  ws.close();
  assert.equal(await check,'provider_closed');
  assert.equal(request.mock.callCount(),1);
});

test('rapid cues and replies are separate ordered messages on both phones',()=>{
  const {a,b,connect,room}=pair('cloud');
  const left=connect({...a,messages:true}),right=connect({...b,messages:true});
  try{
    const lines=['First\n第一','custom','谢谢','custom','Last\n最后'];
    lines.forEach((text,i)=>(i===2?right:left).message({type:'message',text}));
    const transcript=ws=>ws.sent.filter(row=>row.type==='transcript');
    const rows=transcript(left);
    assert.deepEqual(rows,transcript(right));
    assert.deepEqual(rows.map(row=>row.text),lines);
    assert.deepEqual(rows.map(row=>row.source),['en','en','zh','en','en']);
    assert.equal(new Set(rows.map(row=>row.turnId)).size,5);
    assert.ok(rows.every(row=>row.final&&row.turnId.startsWith('msg.')));
  }finally{room.end();}
});

for(const mode of ['omni','translate'])test(mode+' restores a dropped phone without replacing upstreams or retaining stale audio',async t=>{
  const {room,left,right,sockets,advance,reservations,connect,a}=await liveQwen(t,mode,true);
  left.message({type:'mic_ready'});
  sendPacket(right,10);
  left.message(new ArrayBuffer(640));
  left.close();
  assert.deepEqual(right.sent.at(-1),{type:'link',paused:true});
  sendPacket(right,12);
  sockets[1].message({type:'response.audio.delta',delta:'AwAEAA=='});
  assert.equal(sockets[1].sent.length,2);
  await advance(12000);
  const resumed=connect({...a,resume:true,muted:true});
  resumed.message({type:'mute',muted:true});
  resumed.message({type:'mic_ready'});
  assert.ok(!room.closed);
  assert.equal(resumed.sent[0].type,'ready');
  assert.deepEqual(right.sent.at(-1),{type:'link',paused:false});
  assert.equal(reservations.mock.callCount(),1);
  assert.equal(sockets.length,2);
  assert.equal(resumed.sent.some(Buffer.isBuffer),false);
  sendPacket(resumed,20);
  assert.equal(sockets[0].sent.length,1);
  resumed.message({type:'mute',muted:false});
  sendPacket(resumed,21);
  assert.deepEqual(Buffer.from(sockets[0].sent.at(-1).audio,'base64'),Buffer.from(new Int16Array(1600).fill(21).buffer));
  sockets[1].message({type:'response.audio.delta',delta:'AwAEAA=='});
  assert.deepEqual([...resumed.sent.at(-1)],[3,0,4,0]);
  assert.ok(!room.closed);
  resumed.message({type:'stop'});
  assert.equal(right.sent.at(-1).type,'ended');
});

test('both phones can return in either order with original consent and no stale events',t=>{
  const {room,connect,a,b,hub}=pair('cloud');t.after(()=>room.end());
  const left=connect({...a,resumable:true,saveCaptions:true});
  const right=connect({...b,resumable:true,saveCaptions:false});
  left.close();right.close();
  const invalid=connect({...a,resume:true,token:'X'.repeat(32)});
  assert.equal(invalid.sent[0].code,'room_unavailable');
  const first=connect({...b,resume:true,saveCaptions:true});
  assert.equal(first.sent[0].paused,true);
  assert.equal(first.sent[0].saveCaptions,false);
  const second=connect({...a,resume:true});
  assert.equal(first.sent.at(-1).paused,false);
  const third=connect({...a,resume:true});
  second.message({type:'stop'});second.dispatchEvent(new Event('error'));
  assert.ok(!room.closed);
  assert.equal(hub.clients,2);
  first.message({type:'stop'});
  assert.equal(third.sent.at(-1).type,'ended');
  assert.equal(hub.clients,0);
});

test('a failed phone write starts a bounded grace period, while Leave ends immediately',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {room,connect,a,b}=pair('cloud');t.after(()=>room.end());
  const left=connect({...a,resumable:true}),right=connect({...b,resumable:true});
  left.send=()=>{throw Error('offline');};
  room.audio('zh',new ArrayBuffer(960));
  assert.equal(right.sent.at(-1).paused,true);
  t.mock.timers.tick(59999);
  assert.ok(!room.closed);
  t.mock.timers.tick(1);
  assert.equal(right.sent.at(-1).code,'phone_timeout');
  assert.ok(room.closed);
});

test('actual text-only clients reconnect in turn and exchange messages through the hub',async t=>{
  const {createRealtimeClient}=await import('../docs/realtime-client.mjs');
  const {room,hub,a,b}=pair('cloud');
  const wires=[],chats=[[],[]],errors=[];
  const clients=[a,b].map((member,i)=>{
    class Wire extends EventTarget{
      constructor(){
        super();wires[i]=this;
        this.readyState=0;
        const server=this.server=new Socket();
        server.send=data=>queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
        hub.accept(server);
        queueMicrotask(()=>{this.readyState=1;this.dispatchEvent(new Event('open'));});
      }
      send(data){this.server.message(JSON.parse(data));}
      close(){
        if(this.readyState===3)return;
        this.readyState=3;this.server.close();this.dispatchEvent(new Event('close'));
      }
    }
    return createRealtimeClient({relay:base,member,textOnly:true,websocket:Wire,
      onError:e=>errors.push(e.code),onTranscript:line=>chats[i].push(line.text)});
  });
  t.after(()=>{clients.forEach(c=>c.stop());room.end();});
  await Promise.all(clients.map(c=>c.start()));await tick();
  for(let i=0;i<2;i++){
    const original=wires[i];
    original.close();await tick();
    assert.equal(clients[1-i].state().peerOffline,true);
    await new Promise(resolve=>setTimeout(resolve,400));
    assert.notEqual(wires[i],original);
    assert.deepEqual(errors,[]);
    assert.ok(clients.every(c=>c.state().peerReady));
    assert.ok(clients[i].sendMessage('test '+i));await tick();
  }
  assert.deepEqual(chats,[['test 0','test 1'],['test 0','test 1']]);
  clients[0].stop();await tick();
  assert.equal(clients[1].state().phase,'ended');
});

test('only authenticated hosts receive the stock introduction, never a guest or free room',async t=>{
  const env={AI:{},DASHSCOPE_WORKSPACE_ID:'ws-test',DASHSCOPE_API_KEY:'fake-api-key',FAIR_ACCESS_CODE:'01234567'};
  const hub=new FairHub({storage:{sql:{exec:()=>({toArray:()=>[]})}}},env);
  t.after(()=>{for(const r of hub.rooms.values())r.end();});
  const hostIntro=t.mock.method(hub,'hostIntroduction',()=>({intro:'test-only'}));
  const denied=post(hub,'introduction',{});
  assert.equal(denied.status,403);
  const auth={'X-Fair-Mode':'omni','X-Fair-Access-Code':env.FAIR_ACCESS_CODE};
  const failed=post(hub,'rooms',{'X-Fair-Mode':'omni'});
  assert.equal(failed.status,403);
  for(const mode of ['cloud','check']){
    const free=await post(hub,'rooms',{...auth,'X-Fair-Mode':mode}).json();
    assert.equal(free.intro,undefined);
  }
  assert.equal(hostIntro.mock.callCount(),0);
  for(const mode of ['omni','translate']){
    const reply=post(hub,'rooms',{...auth,'X-Fair-Mode':mode});
    assert.equal(reply.headers.get('cache-control'),'no-store');
    const host=await reply.json();
    assert.equal(host.intro,'test-only');
    const guest=await post(hub,'join',{'X-Fair-Room':host.code}).json();
    assert.equal(guest.intro,undefined);
  }
  assert.equal(hostIntro.mock.callCount(),2);
});

test('optional sync validates three messages and stores no attachments',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(':memory:');
  const ctx={storage:{sql:{exec(sql,...args){
    const rows=db.prepare(sql).all(...args);return {toArray:()=>rows};
  }}}};
  const env={DASHSCOPE_WORKSPACE_ID:'ws-test',DASHSCOPE_API_KEY:'fake-api-key',FAIR_ACCESS_CODE:'01234567'};
  const hub=new FairHub(ctx,env);
  const write=body=>hub.fetch(new Request(base+'/rt/introduction',{method:'POST',
    headers:{'X-Fair-Access-Code':env.FAIR_ACCESS_CODE},body:JSON.stringify(body)}));
  try{
    const parts=Array(3).fill({en:'Hello',zh:'你好'});
    assert.equal((await write({parts:[]})).status,400);
    assert.equal((await write({parts,pdfs:'unused'})).status,200);
    assert.deepEqual(new FairHub(ctx,env).hostIntroduction(),{intro:JSON.stringify(parts)});
    assert.equal((await write({remove:true})).status,200);
    assert.deepEqual(hub.hostIntroduction(),{});
  }finally{db.close();}
});

test('three host introduction parts have independent guest display receipts',t=>{
  const {room,connect,a,b}=pair('cloud');t.after(()=>room.end());
  const left=connect({...a,messages:true,receipts:true});
  const right=connect({...b,messages:true,receipts:true});
  for(const ws of [left,right])assert.equal(ws.sent.find(e=>e.type==='ready').receipts,true);
  for(const part of [1,2,3]){
    const turnId='msg.intro.'+part+'.'+crypto.randomUUID();
    left.message({type:'message',turnId,text:'English\n中文'});
    assert.equal(right.sent.at(-1).turnId,turnId);
    left.message({type:'displayed',turnId});
    assert.equal(left.sent.at(-1).type,'transcript');
    right.message({type:'displayed',turnId});
    assert.deepEqual(left.sent.at(-1),{type:'displayed',turnId});
    if(part===1)left.message({type:'message',text:'custom'});
  }
  assert.deepEqual(right.sent.filter(m=>m.type==='transcript').map(m=>m.text),
    ['English\n中文','custom','English\n中文','English\n中文']);
});

test('older guests receive normal text and never trigger a false delivery notice',t=>{
  const {room,connect,a,b}=pair('cloud');t.after(()=>room.end());
  const left=connect({...a,messages:true,receipts:true});
  const right=connect({...b,messages:true});
  assert.equal(left.sent.find(m=>m.type==='ready').receipts,false);
  left.message({type:'message',turnId:'msg.intro.1.'+crypto.randomUUID(),text:'English\n中文'});
  assert.equal(right.sent.at(-1).text,'English\n中文');
  assert.ok(!right.sent.at(-1).turnId.startsWith('msg.intro.'));
});
