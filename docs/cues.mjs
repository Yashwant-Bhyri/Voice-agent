const prompts=[
  ['WeChat','May I add you on WeChat to follow up?','方便加您的微信，后续再联系吗？'],
  ['Email','Which email address should I use to follow up?','请问后续联系您用哪个邮箱比较方便？'],
  ['Phone','If you’re comfortable sharing it, what number should I call?','如果方便的话，可以留个联系电话吗？'],
  ['Thanks','Thank you for your time. I’ll follow up soon.','感谢您的时间，我会尽快跟进。']
];

export function parseCues(raw){
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length!==3||!rows.every(row=>
    ['en','zh'].every(k=>typeof row?.[k]==='string'&&row[k].trim())&&
    row.en.length+row.zh.length<600))throw Error('Invalid introduction');
  return rows.map(({en,zh},i)=>['Part '+(i+1),en.trim(),zh.trim()]);
}

export function setupCues($){
  const key='buddy-intro-v1';
  const info=$('import-status');
  function render(parts){
    $('forget').hidden=!parts.length;
    info.textContent=parts.length?'Three parts saved here. Review each before sending.':'Choose a JSON file with three English and Chinese pairs.';
    $('cues').replaceChildren();
    for(const [label,en,zh] of [...parts,...prompts]){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;button.title=en;
      button.onclick=()=>{
        const box=$('text');
        if(box.value.trim()&&!confirm('Replace your unsent draft?'))return;
        box.value=en+'\n'+zh;
        box.dispatchEvent(new Event('input'));
        box.focus();box.setSelectionRange(0,0);
      };
      $('cues').append(button);
    }
  }
  render([]);
  try{const data=localStorage.getItem(key);if(data)render(parseCues(data));}
  catch{info.textContent='Could not load this device’s introduction.';}
  $('import').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    try{
      if(file.size>16000)throw Error();
      const raw=await file.text(),parts=parseCues(raw);
      localStorage.setItem(key,raw);render(parts);
    }catch{info.textContent='Could not save. Check browser storage and choose three en/zh pairs under 600 characters each.';}
  };
  $('forget').onclick=()=>{
    try{localStorage.removeItem(key);render([]);}
    catch{info.textContent='Unable to remove. Check browser storage.';}
  };
}
