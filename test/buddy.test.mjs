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

test('notebook persists only final captions once and keeps private notes out of highlights',async t=>{
  const entries=new Map(),elements=new Map();
  globalThis.document={getElementById(id){
    if(!elements.has(id))elements.set(id,{});
    return elements.get(id);
  }};
  globalThis.indexedDB={open(){
    const req={result:{transaction(){
      const tx={objectStore:()=>({put(entry){
        const copy=structuredClone(entry);
        queueMicrotask(()=>{entries.set(copy.id,copy);tx.oncomplete();});
        return {result:copy.id};
      }})};
      return tx;
    }}};
    queueMicrotask(()=>req.onsuccess());return req;
  }};
  t.after(()=>{delete globalThis.document;delete globalThis.indexedDB;});
  const {notebook}=await import('../docs/notebook.mjs');
  const first=notebook(),second=notebook();
  const line={source:'zh',kind:'translation',text:'Send your application next week.',turnId:'01'};
  first.caption({...line,final:false});
  assert.equal(await first.finish(),null);
  first.caption({...line,final:true});first.caption({...line,final:true});
  first.note('private');first.note('private details');
  const entry=entries.get(await first.finish());
  assert.equal(entry.lines.length,1);
  assert.equal(entry.privateNotes,'private details');
  assert.doesNotMatch(first.summary(),/private/);
  second.note('no caption consent');
  const other=entries.get(await second.finish());
  assert.notEqual(other.id,entry.id);
  assert.deepEqual(other.lines,[]);
  assert.equal(second.summary(),'');
});

test('private cues require three complete bilingual pairs fitting the composer',async()=>{
  const {parseCues}=await import('../docs/cues.mjs');
  const parts=Array(3).fill({en:' Hello ',zh:'你好'});
  assert.deepEqual(parseCues(JSON.stringify(parts))[1],['Part 2','Hello','你好']);
  for(const value of [null,[],parts.slice(1),[...parts,null],parts.map(()=>({en:'Hello'})),parts.map(()=>({en:'a'.repeat(599),zh:'好'}))])
    assert.throws(()=>parseCues(JSON.stringify(value)));
});

test('profile accepts legacy cues or a complete pair of PDFs and rejects partial imports',async()=>{
  const {parseProfile}=await import('../docs/cues.mjs');
  const cues=Array(3).fill({en:'Intro',zh:'介绍'});
  const pdf=btoa('%PDF-1.7\n%%EOF\n');
  assert.equal(parseProfile(JSON.stringify(cues)).parts.length,3);
  assert.throws(()=>parseProfile(JSON.stringify({cues,pdfs:{EN:pdf}})));
  assert.throws(()=>parseProfile(JSON.stringify({cues,pdfs:{EN:pdf,ZH:btoa('bad')}})));
  const {files}=parseProfile(JSON.stringify({cues,pdfs:{EN:pdf,ZH:pdf}}));
  assert.deepEqual(files.map(f=>f.type),['application/pdf','application/pdf']);
});
