import test from 'node:test';
import assert from 'node:assert/strict';
import {recap,meetingTones} from '../docs/buddy.mjs';

test('summary selects one language per speaker, keeps negation and separates follow-up',()=>{
  const hr={source:'zh',kind:'translation',text:'We are not hiring until 2027.'};
  const summary=recap([hr,hr,{...hr,kind:'source',text:'原文'},
    {source:'en',kind:'source',text:'Can I send my résumé tomorrow?'},
    {source:'en',kind:'translation',text:'我可以明天发简历吗？'}]);
  assert.equal(summary,'Key points\nHR · We are not hiring until 2027.\n\nFollow-up mentioned\nYou · Can I send my résumé tomorrow?');
  assert.equal(recap([]),'');
});
test('chimes play once per peer arrival and departure and honor silent mode',t=>{
  const notes=[];
  globalThis.window={AudioContext:class {
    state='running';currentTime=0;
    async resume(){} async close(){}
    createOscillator(){return {frequency:{},connect(){},start(){notes.push(this.frequency.value);},stop(){}};}
    createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
  }};
  t.after(()=>delete globalThis.window);
  const tones=meetingTones();
  tones.unlock();tones.join(true);tones.join(true);tones.leave(true);tones.leave(true);
  tones.unlock();tones.join(false);tones.leave(false);
  assert.deepEqual(notes,[587.33,880,659.25,440]);
});
