// Typed examples only. Never forwards the stock app's /api practice calls.
// The separate Realtime panel uses its own configured relay and initiation.
const originalFetch = window.fetch.bind(window);
const examples = [
 ['What roles are you hiring for?', '请问贵公司正在招聘哪些岗位？'],
 ['We are hiring software engineers.', '我们正在招聘软件工程师。'],
 ['Hello!', '你好！'],
];
const json = (body,status=200) => Promise.resolve(new Response(JSON.stringify(body),{
 status,headers:{'Content-Type':'application/json'},
}));
export function installPagesPractice() {
 window.fetch = (resource,init={}) => {
  const raw = typeof resource === 'string' ? resource : (resource.url || String(resource));
  const url = new URL(raw, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return originalFetch(resource,init);
  if (url.pathname === '/api/health' && (!init.method || init.method === 'GET')) {
   return json({mode:'demo',accessCodeRequired:false,pairingAvailable:false});
  }
  if (url.pathname !== '/api/translate' || init.method !== 'POST') return json({error:'translation_unavailable'},503);
  let input;
  try {input=JSON.parse(init.body);} catch {return json({error:'invalid_json'},400);}
  const dir=input?.source==='en'?0:input?.source==='zh'?1:-1;
  if (dir<0 || typeof input?.text!=='string' || input.audioBase64) return json({error:'demo_text_only'},422);
  const norm = value => value.normalize('NFKC').trim().replace(/[.!?。！？]+$/u,'').toLowerCase();
  const pair=examples.find(row=>norm(row[dir])===norm(input.text));
  if (!pair) return json({error:'demo_phrase_only'},422);
  return json({original:input.text,translated:pair[1-dir],source:input.source,target:dir===0?'zh':'en',mode:'demo'});
 };
}
installPagesPractice();
