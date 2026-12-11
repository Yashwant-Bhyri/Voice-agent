import test from 'node:test';
import assert from 'node:assert/strict';
import {checkSpeech} from '../docs/voice-check.mjs';

test('synthetic Omni diagnostic feeds the first interpretation back once, verifies both lanes and assembles local replay',async t=>{
  const original={WebSocket:globalThis.WebSocket,OfflineAudioContext:globalThis.OfflineAudioContext,fetch:globalThis.fetch};
  t.after(()=>Object.assign(globalThis,original));
  const roles=['en','zh'];
  globalThis.OfflineAudioContext=class{
    async decodeAudioData(){return {getChannelData:()=>new Float32Array(1600).fill(.5)};}
  };
  globalThis.fetch=async()=>Response.json({
    role:roles.shift(),code:'A6B7C8D9F2G3H4J5K6M7',token:'TestClientToken12345678901234567',mode:'omni',
  });
  const peers=[],sent=[];
  globalThis.WebSocket=class{
    constructor(){this.readyState=1;peers.push(this);queueMicrotask(()=>this.onopen());}
    send(data){
      if(typeof data==='string'){
        if(JSON.parse(data).type==='hello')this.onmessage({data:JSON.stringify({type:'ready'})});
        return;
      }
      if(this.spoken)return;
      this.spoken=true;
      const i=peers.indexOf(this),source=i?'zh':'en';
      sent.push(new Int16Array(data)[0]);
      const reply=data=>peers[1-i].onmessage({data});
      reply(new Int16Array(2400).fill(i?600:300).buffer);
      reply(JSON.stringify({type:'output_end',source}));
      reply(JSON.stringify({type:'transcript',source,kind:'translation',final:true,text:i?'Hello':'你好'}));
    }
    close(){this.readyState=3;}
  };
  const result=await checkSpeech('https://relay.example.invalid',{mode:'omni',accessCode:'test_only_privileged_code_200156'});
  assert.deepEqual(sent,[16384,300]);assert.equal(peers.length,2);
  assert.equal(result.text,'Sample → 你好 → Hello');
  assert.equal(result.clip.size,44+4800*2+19200);
  assert.ok(peers.every(p=>p.readyState===3));
});
