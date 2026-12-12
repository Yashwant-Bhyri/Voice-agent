import {MODELS,settings,configured,openQwen,checkQwen,failureCode,workspaceId,other,attachQwen,attachCloud} from './providers.mjs';
import {timingSafeEqual,randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';

const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const makeCode=()=>Array.from(randomBytes(20),n=>alphabet[n&31]).join('');
// PCM arrives in 20 ms frames. Device clocks and WebSocket delivery can
// disagree with wall time. Each phone has independent, bounded allowances.
const FRAME_MS=20, BURST_FRAMES=150, FLOOD_FRAMES=500;
const PHONE_GRACE_MS=60000;
const RECONNECT_MS=[250,1200];
const seat=role=>({role,token:randomBytes(24).toString('base64url'),seen:Date.now(),
  forwardFrames:BURST_FRAMES,inputFrames:FLOOD_FRAMES,lastAudio:0});
function admitAudio(s,now){
  const elapsed=Math.max(0,now-s.lastAudio);
  s.lastAudio=Math.max(s.lastAudio,now);
  // Allow 53 frames/s upstream (50 nominal). Skip temporary excess without
  // building a backlog. Only sustained or extreme input trips the safety cap.
  s.inputFrames=Math.min(FLOOD_FRAMES,s.inputFrames+elapsed*75/1000)-1;
  if(s.inputFrames<0)return 'limit';
  s.forwardFrames=Math.min(BURST_FRAMES,s.forwardFrames+elapsed*53/1000);
  if(s.forwardFrames<1)return 'skip';
  s.forwardFrames--;
  return 'send';
}
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&
  /^[!-~]{24,128}$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const json=(obj,status=200)=>Response.json(obj,{status,headers:{'cache-control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
const close=ws=>{try{ws?.close(1000,'ended');}catch{}};
const send=(ws,msg)=>ws.send(typeof msg==='object'&&!ArrayBuffer.isView(msg)&&!(msg instanceof ArrayBuffer)?JSON.stringify(msg):msg);

export default {
  async fetch(req,env){
    const url=new URL(req.url), path=url.pathname;
    if(!path.startsWith('/rt/'))return env.ASSETS.fetch(req);
    const origin=req.headers.get('Origin');
    if(origin!==url.origin&&!['https://yashwant-bhyri.github.io','https://fair-voice-bridge.pages.dev',
       'https://fair-interpreter.123040005.workers.dev'].includes(origin)&&
       !(origin===null&&req.method==='GET'&&path==='/rt/health'))return fail('origin_not_allowed',403);
    const cors={'Access-Control-Allow-Origin':origin||url.origin,'Vary':'Origin',
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Fair-Access-Code, X-Fair-Mode, X-Fair-Room, X-Fair-Workspace'};
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    let res;
    if(req.method==='GET'&&path==='/rt/health'){
      res=json({cloud:!!env.AI,qwen:configured(env),settings:settings(env),hostEntered:!!env.FAIR_ACCESS_CODE,version:2,meetingSeconds:0,phoneGraceMs:PHONE_GRACE_MS,phoneResumeVersion:2,qwenCheck:true,audioBurstMs:BURST_FRAMES*FRAME_MS,qwenRetries:RECONNECT_MS.length});
    }else{
      // A single small event hub coordinates clients arriving at different edges.
      const hub=env.HUB.get(env.HUB.idFromName('fair-v1'));
      res=await hub.fetch(req);
      if(res.status===101)return res;
    }
    return new Response(res.body,{status:res.status,headers:{...Object.fromEntries(res.headers),...cors}});
  }
};

export class Room {
  constructor(hub,mode){
    this.hub=hub; this.mode=mode; this.code=makeCode(); this.seats={en:seat('en')};
    this.deadline(180000,'invite_expired');
  }
  deadline(ms,reason){
    clearTimeout(this.timer);
    this.expires=Date.now()+ms;
    this.timer=setTimeout(()=>this.end(reason),ms);
  }
  member(role){
    const s=this.seats[role]??=seat(role);
    return {role,mode:this.mode,code:this.code,token:s.token};
  }
  deliver(s,msg){
    if(this.closed||!s.ws)return;
    try{send(s.ws,msg);}catch{this.detach(s,s.ws);}
  }
  broadcast(msg){
    for(const s of Object.values(this.seats))this.deliver(s,msg);
  }
  disconnected(){
    return Object.values(this.seats).some(s=>s.grace);
  }
  detach(s,ws){
    if(this.closed||s.ws!==ws)return;
    if(!s.resumable)return this.end('peer_closed');
    s.ws=null;
    s.grace=setTimeout(()=>this.end('phone_timeout'),PHONE_GRACE_MS);
    for(const p of Object.values(this.seats))p.flush?.();
    close(ws);
    this.broadcast({type:'link',paused:true});
  }
  sendReady(p){
    this.deliver(p,{type:'ready',role:p.role,mode:this.mode,
      receipts:!!(this.seats.en.receipts&&this.seats.zh.receipts),
      messages:!!(this.seats.en.messages&&this.seats.zh.messages),
      saveCaptions:!!(this.seats.en.save&&this.seats.zh.save),
      audioMode:'pcm16',inputRate:16000,outputRate:24000,
      seconds:this.mode==='check'?30:0,paused:this.disconnected()});
  }
  reattach(s,ws,m){
    // Seat ownership was checked by FairHub. Keep the original consent,
    // microphone mode, quota and upstreams. Ignore late events from old sockets.
    const old=s.ws;
    clearTimeout(s.grace);s.grace=null;
    s.ws=ws;s.seen=Date.now();
    s.muted=m.muted===true;
    close(old);
    if(this.active){
      this.sendReady(s);
      for(const p of Object.values(this.seats)){
        this.deliver(s,{type:'recovery',role:p.role,paused:!!p.recovering});
        this.deliver(s,{type:'presence',role:p.role,activity:p.muted?'muted':p.textOnly?'typing':'listening'});
      }
      this.presence(s,s.muted?'muted':s.textOnly?'typing':'listening');
    }else{
      this.deliver(s,{type:'peer',ready:false});
      void this.start();
    }
    this.broadcast({type:'link',paused:this.disconnected()});
  }
  presence(s,activity){
    this.broadcast({type:'presence',role:s.role,activity});
  }
  caption(source,kind,text,turnId,final){
    this.broadcast({type:'transcript',source,kind,text,turnId,final});
  }
  audio(source,data){
    if(!this.disconnected())this.deliver(this.seats[other(source)],data);
  }
  end(reason){
    if(this.closed)return;
    this.closed=true; this.hub.rooms.delete(this.code);
    clearTimeout(this.timer); clearInterval(this.heartbeat);
    for(const s of Object.values(this.seats)){
      clearTimeout(s.grace);clearTimeout(s.retryTimer);clearTimeout(s.configureTimer);
      s.flush?.();
      try{send(s.ws,reason?{type:'error',code:reason}:{type:'ended'});}catch{}
      close(s.ws);
      if(s.upstream&&this.mode==='translate'&&s.ready){
        try{send(s.upstream,{type:'session.finish'});}catch{}
        setTimeout(()=>close(s.upstream),2500);
      }else close(s.upstream);
    }
  }
  ready(s){
    if(this.closed)return;
    clearTimeout(s.configureTimer);
    s.ready=true;
    s.recovering=false;
    if(this.active){
      this.broadcast({type:'recovery',role:s.role,paused:false});
      return;
    }
    if(!this.seats.en.ready||!this.seats.zh?.ready)return;
    this.active=true;
    const seconds=this.mode==='check'?30:0;
    if(seconds)this.deadline(seconds*1000,'session_expired');
    else {clearTimeout(this.timer);this.expires=Infinity;}
    for(const p of Object.values(this.seats)){
      p.seen=Date.now();
      this.sendReady(p);
    }
    if(this.closed)return;
    this.heartbeat=setInterval(()=>{
      for(const p of Object.values(this.seats)){
        if(p.ws&&Date.now()-p.seen>35000)this.detach(p,p.ws);
      }
      this.broadcast({type:'ping'});
    },10000);
  }
  // Reopen only the affected upstream. Never rejoin the phones, replay
  // speech, extend the meeting, or reset the retry count after a success.
  recover(s,reason){
    if(this.closed)return;
    clearTimeout(s.configureTimer);
    const old=s.upstream;
    s.upstream=null;s.ready=false;
    s.flush?.();s.push=s.flush=null;
    close(old);
    const delay=RECONNECT_MS[s.retries||0];
    if(delay===undefined)return this.end('recovery_'+s.role+'_'+reason);
    s.retries=(s.retries||0)+1;
    if(this.active&&!s.recovering){
      this.broadcast({type:'recovery',role:s.role,paused:true});
      if(this.closed)return;
    }
    s.recovering=true;
    s.retryTimer=setTimeout(()=>void this.connectQwen(s),delay);
  }
  async connectQwen(s){
    if(this.closed)return;
    try{
      const ws=await openQwen(this.hub.env,this.mode);
      if(this.closed){ws.accept();close(ws);return;}
      // Initial setup is bounded by the room deadline. A replacement needs
      // its own timeout without changing the active room's expiry.
      if(this.active)s.configureTimer=setTimeout(()=>{
        if(s.upstream===ws&&!s.ready)this.recover(s,'provider_session_timeout');
      },8000);
      attachQwen(this,s,ws);
    }catch(e){
      const code=failureCode(e);
      if(s.recovering&&/^provider_(network|timeout|http_50[023])$/.test(code))this.recover(s,code);
      else this.end(code);
    }
  }
  async start(){
    if(!this.seats.en.ws||!this.seats.zh?.ws||this.started)return;
    this.started=true;
    this.deadline(20000,'provider_timeout');
    const env=this.hub.env;
    if(Object.hasOwn(MODELS,this.mode)&&!this.hub.reserve('qwen',12))return this.end('quota');
    await Promise.all(Object.values(this.seats).map(async p=>{
      try{
        if(this.mode==='check'){
          p.push=data=>this.audio(p.role,data); this.ready(p);
        }else if(this.mode==='cloud'){
          attachCloud(this,p,env.AI,()=>this.hub.reserve('cloud',240)); this.ready(p);
        }else{
          await this.connectQwen(p);
        }
      }catch(e){this.end(failureCode(e));}
    }));
  }
  receive(s,data){
    if(this.closed)return;
    const now=Date.now(); s.seen=now;
    if(data instanceof ArrayBuffer){
      if(!this.active||s.muted||s.textOnly||this.disconnected())return;
      if(data.byteLength!==640)return this.end('invalid_audio');
      const admission=admitAudio(s,now);
      if(admission==='limit')return this.end('input_limit');
      if(admission==='skip'||s.recovering)return;
      if(this.mode!=='check'&&now-(s.activityAt||0)>220){
        const samples=new Int16Array(data);
        let power=0;
        for(let i=0;i<samples.length;i+=4)power+=samples[i]*samples[i];
        if(power>80*450*450){s.activityAt=now;this.presence(s,'speaking');}
      }
      s.push(data);return;
    }
    if(typeof data!=='string'||data.length>4096)return this.end('invalid_control');
    const m=JSON.parse(data);
    if(m.type==='stop')this.end();
    else if(m.type==='pong')return;
    else if(m.type==='mic_ready'&&this.active){
      // A returning browser confirms its existing capture graph again.
      if(s.micReady)return;
      s.micReady=true;this.presence(s,s.textOnly?'typing':'listening');
    }else if(m.type==='mute'&&typeof m.muted==='boolean'){
      if(s.muted===m.muted)return;
      s.muted=m.muted;if(s.muted)s.flush?.();
      this.presence(s,s.muted?'muted':'listening');
    }else if(m.type==='message'&&this.active&&this.mode!=='check'&&
      this.seats.en.messages&&this.seats.zh.messages&&typeof m.text==='string'&&
      m.text.trim()&&m.text.length<=600){
      this.presence(s,'writing');
      const intro=s.role==='en'&&s.receipts&&this.seats.zh.receipts&&
        typeof m.turnId==='string'&&/^msg\.intro\.[123]\.[a-f0-9-]{36}$/.test(m.turnId);
      this.caption(s.role,'source',m.text.trim(),intro?m.turnId:'msg.'+crypto.randomUUID(),true);
    }else if(m.type==='displayed'){
      if(this.active&&s.role==='zh'&&s.receipts&&this.seats.en.receipts&&
         typeof m.turnId==='string'&&/^msg\.intro\.[123]\.[a-f0-9-]{36}$/.test(m.turnId))
        this.deliver(this.seats.en,{type:'displayed',turnId:m.turnId});
    }else if(m.type==='text'&&this.active&&s.text&&typeof m.text==='string'&&m.text.trim()&&m.text.length<=300){
      if(now-(s.lastText||0)<900)return;
      s.lastText=now; this.presence(s,'writing');s.text(m.text.trim());
    }else this.end('invalid_control');
  }
}

export class FairHub {
  constructor(ctx,env){
    this.env=env;this.rooms=new Map();this.clients=0;
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS introduction (id TEXT PRIMARY KEY, cues TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS usage (kind TEXT PRIMARY KEY, day INTEGER, count INTEGER)');
  }
  // The single host can opt into cross-device sync of text only.
  async saveIntroduction(req){
    const size=Number(req.headers.get('Content-Length'));
    if(size>12000)return fail('invalid_introduction');
    const body=await req.json().catch(()=>null);
    if(body?.remove===true){
      this.sql.exec("DELETE FROM introduction WHERE id='default'");
      return json({saved:false});
    }
    const parts=body?.parts;
    if(!Array.isArray(parts)||parts.length!==3||!parts.every(row=>
      ['en','zh'].every(k=>typeof row?.[k]==='string'&&row[k].trim())&&row.en.length+row.zh.length<600))
      return fail('invalid_introduction');
    const text=JSON.stringify(parts.map(({en,zh})=>({en,zh})));
    this.sql.exec("INSERT OR REPLACE INTO introduction VALUES ('default',?)",text);
    return json({saved:true});
  }
  hostIntroduction(){
    const intro=this.sql.exec("SELECT cues FROM introduction WHERE id='default'").toArray()[0]?.cues;
    return intro?{intro}:{};
  }
  // One host for the entire fair. All routes and both Alibaba modes share
  // this cooldown, which survives reconnects, restarts and IP changes.
  authorizeHost(input,now=Date.now()){
    if(typeof input!=='string'||!/^[!-~]{8,128}$/.test(input)||/^sk-/i.test(input))return 'access_required';
    const row=this.sql.exec("SELECT day, count FROM usage WHERE kind='host-failures'").toArray()[0];
    const prior=row&&row.day>now?row.count:0;
    if(prior>=5)return 'host_cooldown';
    const secret=this.env.FAIR_ACCESS_CODE;
    if(timingSafeEqual(Buffer.from(input.padEnd(128)),Buffer.from(secret.padEnd(128)))){
      if(prior)this.sql.exec("DELETE FROM usage WHERE kind='host-failures'");
      return null;
    }
    this.sql.exec("INSERT OR REPLACE INTO usage (kind, day, count) VALUES ('host-failures',?,?)",now+600000,prior+1);
    return prior===4?'host_cooldown':'access_required';
  }
  reserve(kind,max){
    const day=Math.floor(Date.now()/86400000);
    const row=this.sql.exec('SELECT count FROM usage WHERE kind=? AND day=?',kind,day).toArray()[0];
    const count=row?.count||0;
    if(count>=max)return false;
    this.sql.exec('INSERT OR REPLACE INTO usage VALUES(?,?,?)',kind,day,count+1);
    return true;
  }
  fetch(req){
    const path=new URL(req.url).pathname;
    if(req.method==='GET'&&path==='/rt/ws'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
      if(this.clients>=32)return fail('busy',429);
      const [client,server]=Object.values(new WebSocketPair());
      this.accept(server);
      return new Response(null,{status:101,webSocket:client});
    }
    if(req.method!=='POST')return fail('method_not_allowed',405);
    if(path==='/rt/introduction'){
      if(!configured(this.env))return fail('configuration',503);
      const denial=this.authorizeHost(req.headers.get('X-Fair-Access-Code'));
      if(denial)return fail(denial,denial==='host_cooldown'?429:403);
      return this.saveIntroduction(req);
    }
    if(path==='/rt/rooms'||path==='/rt/qwen-check'){
      const mode=req.headers.get('X-Fair-Mode');
      if(Object.hasOwn(MODELS,mode)){
        if(!configured(this.env))return fail('configuration',503);
        const denial=this.authorizeHost(req.headers.get('X-Fair-Access-Code'));
        if(denial)return fail(denial,denial==='host_cooldown'?429:403);
        // Compare only after authentication, before allocating any room or provider slot.
        const expected=req.headers.get('X-Fair-Workspace');
        if(expected&&workspaceId(expected)!==workspaceId(this.env.DASHSCOPE_WORKSPACE_ID))return fail('workspace_mismatch',409);
        if(path==='/rt/qwen-check'){
          if(!this.reserve('qwen-check',12))return fail('check_quota',429);
          return checkQwen(this.env,mode).then(error=>error?fail(error,502):json({ready:true,...this.hostIntroduction()}));
        }
      }else if(path==='/rt/qwen-check')return fail('configuration');
      else if(mode!=='check'&&!(mode==='cloud'&&this.env.AI))return fail('configuration',503);
      if(this.rooms.size>=12||[...this.rooms.values()].filter(r=>r.mode===mode).length>=5)return fail('busy',429);
      const room=new Room(this,mode);
      this.rooms.set(room.code,room);
      return json({...room.member('en'),...(Object.hasOwn(MODELS,mode)?this.hostIntroduction():{})},201);
    }
    if(path==='/rt/join'){
      const room=this.rooms.get(req.headers.get('X-Fair-Room'));
      if(!room||room.expires<=Date.now())return fail('room_unavailable',404);
      if(room.seats.zh)return fail('room_full',409);
      return json(room.member('zh'));
    }
    return fail('unknown',404);
  }
  accept(ws){
    let room,s,done=false;
    this.clients++;
    const leave=()=>{
      if(done)return;
      done=true; clearTimeout(timeout); this.clients--; room?.detach(s,ws);close(ws);
    };
    const timeout=setTimeout(leave,7000);
    ws.binaryType='arraybuffer';
    ws.addEventListener('close',leave);ws.addEventListener('error',leave);
    ws.addEventListener('message',({data})=>{
      if(done)return;
      try{
        if(room){if(s.ws===ws)room.receive(s,data);return;}
        if(typeof data!=='string'||data.length>512)throw Error();
        const m=JSON.parse(data),r=this.rooms.get(m.code);
        if(m.type!=='hello'||m.consent!==true||!r||r.expires<=Date.now()||m.mode!==r.mode)throw Error();
        s=Object.values(r.seats).find(p=>equal(m.token,p.token));
        if(!s)throw Error();
        if(m.resume===true&&s.resumable){
          clearTimeout(timeout);room=r;r.reattach(s,ws,m);return;
        }
        if(s.ws||r.started)throw Error();
        clearTimeout(timeout);room=r;s.ws=ws;
        s.resumable=m.resumable===true&&r.mode!=='check';
        s.receipts=m.receipts===true;
        s.messages=m.messages===true;s.save=m.saveCaptions===true;s.textOnly=r.mode==='cloud'&&m.textOnly===true;
        room.broadcast({type:'peer',ready:false});
        if(r.mode!=='check')for(const p of Object.values(r.seats))if(p.ws)r.presence(p,'joined');
        void room.start();
      }catch{
        try{send(ws,{type:'error',code:'room_unavailable'});}catch{}
        leave();
      }
    });
    ws.accept();
  }
}
