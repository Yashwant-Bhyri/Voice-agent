const prompts=[
  ['WeChat','May I add you on WeChat to follow up?','方便加您的微信，后续再联系吗？'],
  ['Email','Which email address should I use to follow up?','请问后续联系您用哪个邮箱比较方便？'],
  ['Phone','If you’re comfortable sharing it, what number should I call?','如果方便的话，可以留个联系电话吗？'],
  ['Repeat','Sorry, the audio cut out. Could you repeat that?','不好意思，刚才声音断了，能请您再说一遍吗？'],
  ['Type','Could you type that here while the audio reconnects?','音频正在重连，您方便先在这里打字吗？'],
  ['Thanks','Thank you for your time. I’ll follow up soon.','感谢您的时间，我会尽快跟进。']
];

export function parseCues(raw){
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.length!==3||!rows.every(row=>
    ['en','zh'].every(k=>typeof row?.[k]==='string'&&row[k].trim())&&
    row.en.length+row.zh.length<600))throw Error('Invalid introduction');
  return rows.map(({en,zh},i)=>['Part '+(i+1),en.trim(),zh.trim()]);
}

export function parseProfile(raw){
  const data=JSON.parse(raw);
  if(Array.isArray(data))return {parts:parseCues(raw)};
  const parts=parseCues(JSON.stringify(data.cues));
  const files=['EN','ZH'].map(lang=>{
    const encoded=data.pdfs?.[lang];
    if(typeof encoded!=='string'||encoded.length>1500000)throw Error();
    const binary=atob(encoded);
    if(!binary.startsWith('%PDF-')||!binary.trimEnd().endsWith('%%EOF'))throw Error();
    return new Blob([Uint8Array.from(binary,c=>c.charCodeAt(0))],{type:'application/pdf'});
  });
  return {parts,files};
}

export async function decodePreview(encoded){
  if(!/^[A-Za-z0-9_-]{1,12000}$/.test(encoded))throw Error();
  const bytes=Uint8Array.from(atob(encoded.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks=[];
  let size=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>12000)throw Error();
      chunks.push(value);
    }
  }finally{await reader.cancel();}
  return new Blob(chunks).text();
}

export function setupCues($,sync,sendPart){
  const key='buddy-intro-v1';
  const info=$('import-status');
  let urls=[];
  function render({parts,files=[]}){
    urls.forEach(url=>URL.revokeObjectURL(url));
    urls=files.map(file=>URL.createObjectURL(file));
    for(const id of ['copies','reference','saved-copies']){
      const box=$(id);
      box.hidden=!urls.length;
      box.replaceChildren(...urls.map((url,i)=>{
        const link=document.createElement('a');
        link.href=url;link.target='_blank';link.rel='noopener';
        link.textContent=i?'中文简历':'English résumé';
        return link;
      }));
    }
    $('forget').hidden=!parts.length;
    $('sync').hidden=!parts.length;
    $('sync').onclick=()=>sync(parts.map(([,en,zh])=>({en,zh})));
    info.textContent=parts.length?'Parts 1–3 are ready on this device. Tap a part to preview it.':'Open your private setup link or import a profile. Synced parts load when you create a Qwen meeting.';
    $('cues').dataset.loaded=String(!!parts.length);
    $('load').hidden=!!parts.length||$('cues').hidden;
    $('stock-buttons').replaceChildren();
    $('stock-preview').textContent='';
    $('stock-preview').hidden=$('stock-copy').hidden=true;
    $('cues').replaceChildren();
    $('parts-buttons').replaceChildren();
    $('parts').hidden=!parts.length||$('cues').hidden;
    for(const [label,en,zh] of [...parts,...prompts]){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;button.title=en;
      const preview=button.cloneNode(true);
      preview.onclick=()=>{
        $('stock-preview').textContent=en+'\n'+zh;
        $('stock-preview').hidden=$('stock-copy').hidden=false;
        $('stock-copy').textContent='Copy · 复制';
        $('stock-preview').focus();
      };
      $('stock-buttons').append(preview);
      if($('parts-buttons').childElementCount<parts.length){
        const part=$('parts-buttons').childElementCount+1;
        button.textContent='Send '+label;
        button.onclick=()=>sendPart(part,en+'\n'+zh,button);
        $('parts-buttons').append(button);
        continue;
      }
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
  $('load').onclick=()=>$('import').click();
  $('stock-copy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText($('stock-preview').textContent);
      $('stock-copy').textContent='Copied · 已复制';
    }catch{$('stock-copy').textContent='Select the text above to copy · 请选中上方文字复制';}
  };
  let saved=false;
  render({parts:[]});
  try{
    const data=localStorage.getItem(key);
    if(data){render(parseProfile(data));saved=true;}
  }catch{info.textContent='Could not load this device’s introduction.';}
  async function preload(value,encoded=false){
    if(saved)return;
    try{
      const raw=encoded?await decodePreview(value):value;
      const parts=parseCues(raw);
      const profile={parts};
      if(saved)return;
      render(profile);
      try{
        localStorage.setItem(key,JSON.stringify(parts.map(([,en,zh])=>({en,zh}))));saved=true;
      }catch{info.textContent='Introduction loaded for this visit. Browser storage is unavailable.';}
    }catch{
      if(!saved)info.textContent='Introduction unavailable. Use the private preview link or import your profile.';
    }
  }
  $('import').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    try{
      if(file.size>3100000)throw Error();
      const raw=await file.text(),profile=parseProfile(raw);
      if(localStorage.getItem(key)&&!confirm('Replace this browser’s introduction and any bundled résumés?'))return;
      localStorage.setItem(key,raw);render(profile);saved=true;
    }catch{if(!$('cues').hidden)$('hint').textContent='Profile not loaded. Check your JSON file and browser storage.';info.textContent='Could not save. Check browser storage and choose a valid profile or three en/zh pairs.';}
  };
  $('forget').onclick=()=>{
    try{localStorage.removeItem(key);saved=false;render({parts:[]});}
    catch{info.textContent='Unable to remove. Check browser storage.';}
  };
  return preload;
}
