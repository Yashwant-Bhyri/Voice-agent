import {createRealtimeRoom,joinRealtimeRoom} from './realtime-client.mjs';

// Exercise the deployed WebSocket path with distinct synthetic PCM, never the mic.
export async function checkRelay(origin) {
  const a=await createRealtimeRoom(origin,{mode:'check'});
  const b=await joinRealtimeRoom(origin,a.code);
  if(a.mode!=='check'||b.mode!=='check')throw Error();
  const sockets=[];
  try{
    await new Promise((resolve,reject)=>{
      let received=0;
      const timer=setTimeout(()=>reject(Error()),12000);
      for(const [i,m] of [a,b].entries()){
        const url=new URL('/rt/ws',origin);
        url.protocol=url.protocol==='https:'?'wss:':'ws:';
        const ws=new WebSocket(url);
        sockets.push(ws);
        ws.binaryType='arraybuffer';
        ws.onopen=()=>ws.send(JSON.stringify({type:'hello',mode:'check',code:m.code,token:m.token,consent:true}));
        ws.onerror=ws.onclose=()=>{clearTimeout(timer);reject(Error());};
        ws.onmessage=({data})=>{
          if(typeof data==='string'){
            const msg=JSON.parse(data);
            if(msg.type==='ready')ws.send(new Int16Array(320).fill(i+1));
            if(msg.type==='error')reject(Error());
          }else if(data.byteLength!==640||!new Int16Array(data).every(x=>x===2-i))reject(Error());
          else if((received|=1<<i)===3){clearTimeout(timer);resolve();}
        };
      }
    });
  }finally{for(const ws of sockets)ws.close();}
}
