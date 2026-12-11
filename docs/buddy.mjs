// On-device extractive summary. Keep complete speaker turns, including negations.
const follow=/\b(?:follow[- ]?up|next steps?|send|share|reach out|contact|email|wechat|apply|application|deadline|schedule|interview|tomorrow|next week|submit|by (?:monday|tuesday|wednesday|thursday|friday))\b|联系|微信|邮件|发送|投递|面试|下周|明天|截止|下一步/i;
const topic=/\b(?:team|role|hiring|position|experience|engineer\w*|skills?|project\w*|require\w*|work|intern\w*|graduate|responsib\w*|location|available|salary|visa|start)\b|岗位|招聘|团队|职位|要求|工作|实习|经验|项目|薪资|签证/i;
export function recap(lines=[]){
  const seen=new Set(),picks=[];
  for(const {source,kind,text} of lines){
    if(kind!=='message'&&kind!==(source==='en'?'source':'translation'))continue;
    const value=text?.trim();
    if(!value||seen.has(source+value))continue;
    seen.add(source+value);
    const score=3*Number(topic.test(value))+2*Number(/\d/.test(value))+Number(value.length>=30)+Number(source==='zh');
    picks.push({value,source,score,next:follow.test(value),i:picks.length});
  }
  if(!picks.length){
    for(const {source,text} of lines.slice(0,5))if(text?.trim())picks.push({source,value:text.trim(),next:follow.test(text),i:picks.length,score:1});
  }
  function select(next,limit){
    const choices=picks.filter(p=>p.next===next).sort((a,b)=>b.score-a.score||b.i-a.i);
    const selected=new Set();
    for(const s of ['zh','en']){
      const best=choices.find(p=>p.source===s);
      if(best)selected.add(best);
    }
    for(const p of choices)if(selected.size<limit)selected.add(p);
    return [...selected].sort((a,b)=>a.i-b.i).map(p=>(p.source==='zh'?'HR':'You')+' · '+p.value).join('\n');
  }
  return [select(false,4),select(true,3)].map((s,i)=>s&&((i?'Follow-up mentioned':'Key points')+'\n'+s)).filter(Boolean).join('\n\n');
}

// Unlock from the Connect gesture. Keep notifications out of the outgoing PCM path.
export function meetingTones(){
  let context,joined=false;
  function close(){
    const old=context;context=null;
    if(old)setTimeout(()=>{void old.close().catch(()=>{});},550);
  }
  function play(notes){
    try{
      if(!context||context.state!=='running')return;
      notes.forEach((frequency,i)=>{
        const t=context.currentTime+i*.115;
        const oscillator=context.createOscillator(),gain=context.createGain();
        oscillator.frequency.value=frequency;
        gain.gain.setValueAtTime(0,t);
        gain.gain.linearRampToValueAtTime(.055,t+.018);
        gain.gain.exponentialRampToValueAtTime(.0001,t+.32);
        oscillator.connect(gain);gain.connect(context.destination);
        oscillator.start(t);oscillator.stop(t+.34);
      });
    }catch{ /* audio cues must never interrupt the meeting */ }
  }
  return {
    unlock(){
      close();joined=false;
      try{context=new (window.AudioContext||window.webkitAudioContext)();void context.resume().catch(()=>{});}catch{}
    },
    join(enabled){if(joined)return;joined=true;if(enabled)play([587.33,880]);},
    leave(enabled){if(joined&&enabled)play([659.25,440]);joined=false;close();}
  };
}
