// Fixed synthetic voice. ffmpeg -f lavfi -i "flite=text='We are hiring three engineers.':voice=slt" -ar 16000 -ac 1 -b:a 32k sample.mp3
import {createRealtimeRoom,joinRealtimeRoom} from './realtime-client.mjs?v=10';
import {Pcm16Resampler} from './pcm-worklet.mjs';

function framesFrom(samples,rate){
  const frames=[];
  const resampler=new Pcm16Resampler(rate,frame=>frames.push(frame));
  resampler.write([samples]);
  resampler.write([new Float32Array(rate*2)]);
  return frames;
}
function wave(chunks){
  const n=chunks.reduce((n,c)=>n+c.byteLength,0);
  const header=new DataView(new ArrayBuffer(44));
  for(const [at,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
    for(let i=0;i<s.length;i++)header.setUint8(at+i,s.charCodeAt(i));
  for(const [at,v] of [[4,36+n],[16,16],[24,24000],[28,48000],[40,n]])header.setUint32(at,v,true);
  for(const [at,v] of [[20,1],[22,1],[32,2],[34,16]])header.setUint16(at,v,true);
  return new Blob([header.buffer,...chunks],{type:'audio/wav'});
}
export async function checkSpeech(origin,{mode='cloud',accessCode,signal}={}){
  const decoder=new OfflineAudioContext(1,16000,16000);
  const clip=await decoder.decodeAudioData(Uint8Array.from(atob(sample),c=>c.charCodeAt(0)).buffer);
  const frames=framesFrom(clip.getChannelData(0),16000);
  const a=await createRealtimeRoom(origin,{mode,accessCode,signal});
  const b=await joinRealtimeRoom(origin,a.code,{signal});
  const sockets={},timers=[];
  let timeout,abort;
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(Error('cancelled'));
      if(signal?.aborted)return abort();
      signal?.addEventListener('abort',abort,{once:true});
      timeout=setTimeout(()=>reject(Object.assign(Error(),{code:'sample_timeout'})),55000);
      const out=()=>({chunks:[],bytes:0,nonSilent:false,ended:false,text:''});
      const heard={en:out(),zh:out()};
      let source='',returning=false;
      function stream(ws,queue){
        const timer=setInterval(()=>{
          if(!queue.length||ws.readyState!==1)return clearInterval(timer);
          ws.send(queue.shift());
        },20);
        timers.push(timer);
      }
      function finish(){
        const {en,zh}=heard;
        if(!zh.text)return;
        const first=(source||'Sample')+' → '+zh.text;
        if(mode==='cloud'){
          if(source)resolve({text:first});
          return;
        }
        if(!zh.nonSilent||!zh.ended)return;
        if(!returning){
          returning=true;
          // Feed the generated Mandarin response back exactly once on the
          // recruiter's side of this synthetic test. Never used in a real call.
          const samples=new Float32Array(zh.bytes/2);
          let i=0;
          for(const chunk of zh.chunks)for(const x of new Int16Array(chunk))samples[i++]=x/32768;
          stream(sockets.zh,framesFrom(samples,24000));
        }
        if(en.ended&&en.nonSilent&&en.text){
          resolve({text:first+' → '+en.text,clip:wave([...zh.chunks,new ArrayBuffer(19200),...en.chunks])});
        }
      }
      for(const m of [a,b]){
        const url=new URL('/rt/ws',origin);
        url.protocol=url.protocol==='https:'?'wss:':'ws:';
        const ws=sockets[m.role]=new WebSocket(url);
        const output=heard[m.role];
        ws.binaryType='arraybuffer';
        ws.onopen=()=>ws.send(JSON.stringify({type:'hello',mode,code:m.code,token:m.token,consent:true}));
        ws.onerror=ws.onclose=()=>reject(Object.assign(Error(),{code:'relay_disconnected'}));
        ws.onmessage=({data})=>{
          if(data instanceof ArrayBuffer){
            output.bytes+=data.byteLength;
            if(output.bytes>960000||data.byteLength%2)return reject(Error('audio'));
            output.chunks.push(data);
            if(new Int16Array(data).some(n=>Math.abs(n)>80))output.nonSilent=true;
            return;
          }
          const msg=JSON.parse(data);
          if(msg.type==='error')reject(Object.assign(Error(),{code:msg.code}));
          if(msg.type==='ping')ws.send(JSON.stringify({type:'pong'}));
          if(msg.type==='ready'&&m.role==='en')stream(ws,frames);
          if(msg.source===m.role)return;
          if(msg.type==='output_end')output.ended=true;
          if(msg.type==='transcript'&&msg.final){
            if(msg.kind==='source'&&msg.source==='en')source=msg.text;
            if(msg.kind==='translation')output.text=msg.text;
          }
          finish();
        };
      }
    });
  }finally{
    timers.forEach(clearInterval);clearTimeout(timeout);signal?.removeEventListener('abort',abort);
    for(const ws of Object.values(sockets)){if(ws.readyState===1)ws.send('{"type":"stop"}');ws.close();}
  }
}
const sample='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';
