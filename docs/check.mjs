import {createRealtimeRoom,joinRealtimeRoom} from './realtime-client.mjs';

// Simulate 2.5 seconds of delayed PCM followed by half a second of live
// delivery. Each sample identifies both the sending seat and frame number.
const BURST=125, TOTAL=150;
const marker=(seat,frame)=>(seat===0?1:-1)*(frame+1);
export async function checkRelay(origin,{signal}={}) {
  const a=await createRealtimeRoom(origin,{mode:'check',signal});
  const b=await joinRealtimeRoom(origin,a.code,{signal});
  if(a.mode!=='check'||b.mode!=='check')throw Error();
  const sockets=[],timers=[],received=[0,0];
  let timeout,abort;
  try{
    return await new Promise((resolve,reject)=>{
      abort=()=>reject(Error('Relay check interrupted'));
      if(signal?.aborted)return abort();
      signal?.addEventListener('abort',abort,{once:true});
      timeout=setTimeout(abort,20000);
      for(const [i,m] of [a,b].entries()){
        const url=new URL('/rt/ws',origin);
        url.protocol=url.protocol==='https:'?'wss:':'ws:';
        const ws=new WebSocket(url);
        sockets.push(ws);
        let sent=0;
        function frame(){
          try{ws.send(new Int16Array(320).fill(marker(i,sent++)));}
          catch{abort();}
        }
        ws.binaryType='arraybuffer';
        ws.onopen=()=>ws.send(JSON.stringify({type:'hello',mode:'check',code:m.code,token:m.token,consent:true}));
        ws.onerror=ws.onclose=abort;
        ws.onmessage=({data})=>{
          if(typeof data==='string'){
            const msg=JSON.parse(data);
            if(msg.type==='ready'&&!sent){
              for(let n=0;n<BURST;n++)frame();
              const timer=setInterval(()=>{
                frame();
                if(sent>=TOTAL)clearInterval(timer);
              },20);
              timers.push(timer);
            }
            if(msg.type==='ping')ws.send('{"type":"pong"}');
            if(msg.type==='error')reject(Object.assign(Error(),{code:msg.code}));
            return;
          }
          const expected=marker(1-i,received[i]);
          if(received[i]>=TOTAL||data.byteLength!==640||!new Int16Array(data).every(x=>x===expected))return abort();
          received[i]++;
          if(received.every(count=>count===TOTAL))resolve(TOTAL);
        };
      }
    });
  }finally{
    clearTimeout(timeout);
    timers.forEach(clearInterval);
    signal?.removeEventListener('abort',abort);
    for(const ws of sockets)ws.close();
  }
}
