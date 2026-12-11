/* Job-fair interpreter: manual turns only; private room access stays in RAM. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const els = Object.fromEntries([
    'lang-en','lang-zh','status','consent','source-en','source-zh','mic-start','mic-stop',
    'typed-text','translate','transcript','play-last','room-create','room-code','room-join',
    'room-share','room-qr','room-status','finish','summary','copy-summary','resume-file',
    'resume-link','access-code','clear','talk-action','talk-label','mode-label',
    'present-text','present-original','present-replay','consent-done','record-clock','stage-idle',
  ].map(id => [id,$(id)]));
  const listen = (id,event,fn) => els[id]?.addEventListener(event,fn);
  const enabled = (id, value) => { if (els[id]) els[id].disabled = !value; };
  const ariaPressed = (id,value) => els[id]?.setAttribute('aria-pressed', String(value));
  const langs = Object.freeze({en:'en-US',zh:'zh-CN'});
  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj,key);
  const intro = {
    zh: $('stage-title')?.textContent.replace(/\s+/gu,'') || '您好！我们可以用翻译软件交流吗？',
    en: $('stage-subtitle')?.textContent.trim() || 'Hello! Can we use this app to talk?',
  };
  const allowedMime = ['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'];
  const strings = {
    welcome:['Choose a language and a turn, or use a phrase below without a connection.','选择语言和发言方向。离线也可使用下方常用语。'],
    askConsent:['Confirm consent before sending text or audio.','发送文字或语音前，请先确认同意。'],
    captureStart:['Recording… tap Stop when finished. Audio stops after 15 seconds.','录音中…说完后点「停止」。15 秒后自动停止。'],
    openingMic:['Waiting for microphone permission…','等待麦克风权限…'],
    micDenied:['Microphone unavailable. Type instead or open this page in your system browser over HTTPS.','无法使用麦克风。请改用打字，或在系统浏览器中打开 HTTPS 页面。'],
    noAudio:['No audio captured. Try another short clip or type.','未录到语音。请重试短句，或改用打字。'],
    working:['Translating this turn…','正在翻译这句话…'],
    posted:['Turn added. Check names, numbers and important details.','已添加本轮。请核对姓名、数字和重要细节。'],
    demo:['Practice translation','练习译文'], demoExample:['Example','示例'],
    demoNext:['Practice turn added.','已添加练习发言。'], nextZh:['Next: Mandarin','下一句：普通话'], nextEn:['Next: English','下一句：英语'],
    healthDemo:['Practice here · Open Two phones for voice','此处为练习 · 点击双机口译开启语音'],
    healthUnavailable:['Translation is not connected. The phrase card and local résumé still work.','翻译服务未连接。仍可使用常用语和本地简历。'],
    providerSetup:['Live setup is incomplete. Check the Beijing workspace ID and key in the server terminal.','实时设置未完成。请在服务器终端检查北京业务空间 ID 和密钥。'],
    accessSetup:['Live setup is incomplete: the server needs a separate private host code.','实时设置未完成：服务器需要单独的主持人代码。'],
    providerRejected:['Alibaba refused the request. Check that the Beijing key belongs to this workspace and has access to the model.','阿里云拒绝请求。请确认北京密钥属于此业务空间，并有权调用模型。'],
    providerTimedOut:['Alibaba did not finish in time. The app did not retry. Try a short typed turn or Phrases.','阿里云未及时返回。本工具未自动重试，请输入短句或使用常用语。'],
    originRefused:['This page address is not authorized by the relay. Open the approved address.','此页面地址未获转发服务授权。请打开已授权的地址。'],
    unknown:['Could not complete this request. Your input was not automatically retried.','未能完成请求，系统不会自动重试。'],
    network:['Connection interrupted. If paired, check the transcript before sending the same turn again.','连接中断。若已配对，请先查看对话记录，再决定是否重发。'],
    badInput:['Enter a short phrase first.','请先输入一段短句。'],
    pairedWait:['Pairing: both people must join and agree before translating.','配对模式：双方加入并同意后才可翻译。'],
    pairedReady:['Paired. Each person speaks on their own phone. No automatic playback.','配对成功。请各自在自己的手机上发言，不会自动播放。'],
    pairedEnd:['Room ended. The visible transcript is still on this page.','房间已结束。此页面仍可查看当前记录。'],
    pairedLost:['Room expired or cannot be opened. The transcript below is your local copy.','房间已过期或无法打开。下方记录是此手机上的副本。'],
    clearEnded:['Cleared from this phone. An ended room may still remain visible on the other phone until they clear it.','本机内容已清除。对方仍可能看到记录，直至对方清除。'],
    clearLocal:['Cleared from this phone. The room could not be closed remotely; it expires separately.','本机内容已清除。无法远程关闭房间，房间将另行过期。'],
    pairControl:['This sets up a temporary shared room. It does not give either person permission to send audio yet.','这会创建临时共享房间，不代表允许发送语音。'],
    consentConfirm:['Both people must agree before sending speech or text for translation. Text and recorded audio go to the translation service. In paired mode, both phones can read the bilingual transcript. Nothing is sent to a recruiter automatically. Continue?', '双方须同意后才能发送语音或文字。语音和文字会发送至翻译服务；配对后两个手机都能查看双语记录。系统不会自动发送给招聘方。继续吗？'],
    clearConfirm:['Clear this phone’s transcript and résumé preview? If paired, also request to end the room. This cannot erase another person’s copy.','清除此手机的对话记录和简历预览？如已配对，同时请求结束房间。此操作无法清除对方的副本。'],
    copyConfirm:['Copy the bilingual transcript to your clipboard? Review it and get permission before sharing.','复制双语记录到剪贴板？分享前请先核对，并征得对方同意。'],
    clipCopied:['Copied. Nothing was sent.','已复制，未自动发送。'],
    clipManual:['Clipboard unavailable. Select and copy the text manually.','无法访问剪贴板。请选择文字并手动复制。'],
    linkCopied:['Invite link copied. Send it only to the person next to you.','邀请链接已复制。请只发给面前的对话人。'],
    linkManual:['Copy the link manually, or show the room code.','请手动复制链接，或直接展示房间码。'],
    codeBad:['Enter the room code shown on the other phone.','请输入对方手机上显示的房间码。'],
    noTurns:['No translated turns yet.','目前没有已翻译的对话。'],
    noOwnerCode:['Enter the private host code under Host setup. It is not your API key.','请在「主持人设置」中输入主持人代码，而不是 API 密钥。'],
    wrongOwnerCode:['The private host code was not accepted. Check Host setup.','主持人代码无效。请检查主持人设置。'],
    demoPhrase:['For demo, try “What roles are you hiring for?” or “我们正在招聘软件工程师。”','演示可试用 “What roles are you hiring for?” 或 “我们正在招聘软件工程师。”'],
    tryTyping:['The recording was not accepted. Try a shorter turn or type instead.','录音未被接受。请缩短录音，或改用打字。'],
    otherTurn:['Another turn is still being translated. Wait for it to appear before sending.','另一人的发言正在翻译。请等译文出现后再发送。'],
    limitReached:['Translation limit reached. Keep using the offline phrases or start again later.','已达到翻译上限。可继续使用离线常用语，或稍后重试。'],
    playbackUnavailable:['Playback unavailable on this phone. Show the written translation instead.','此手机无法播放语音。请展示书面译文。'],
    resumeBad:['Choose a PDF under 10 MB. The file stays on this phone.','请选择小于 10 MB 的 PDF。文件仅保留在此手机上。'],
    resumeReady:['Résumé ready to open on this phone; not uploaded.','可以在此手机打开简历，文件未上传。'],
    noteTitle:['Conversation notes — review translations before sharing','对话记录（分享前请核对翻译）'],
    notAvailable:['Translation unavailable. Use the local phrase card or try a shorter typed phrase.','暂时无法翻译。请使用本地常用语，或输入更短的句子。'],
    tooLong:['Try a shorter phrase or use typed input.','请缩短内容，或改用打字。'],
    roomFull:['This room already has two people.','此房间已有两人。'],
    tooFast:['Please wait before trying again.','请稍后再试。'],
    modeDemo:['Practice','练习'], modeLive:['Live','实时口译'], modeOffline:['Phrasebook','常用语'],
    modeLoading:['Connecting','连接中'], talkDemo:['Try a turn','试一句'], talkConsent:['Start a turn','开始发言'],
    talkWorking:['Translating','正在翻译'], talkWait:['Waiting for consent','等待双方同意'],
    talkEnded:['Conversation ended','对话已结束'], talkOffline:['Open phrases','打开常用语'],
    liveDisclosure:['Live turns are sent to Alibaba for translation. In a paired room both people can see the transcript. Don’t share sensitive information.','实时对话会发送至阿里云进行翻译。双机配对时，双方都能看到双语记录。请勿分享敏感信息。'],
    demoDisclosure:['Practice uses sample text and no microphone. It does not contact the translation provider.','练习模式使用示例文字，不开启麦克风，也不会连接翻译服务。'],
    talkType:['Type a turn','输入一句话'], stopTalk:['Stop and translate','停止并翻译'], micCancel:['Cancel microphone request','取消麦克风请求'],
  };
  const l = (key) => strings[key]?.[state.ui === 'zh' ? 1 : 0] ?? key;
  const state = {
    ui:'en',source:'en', turns:[], room:null, consent:false, ended:false, busy:false,
    recording:null, encoding:false, waitingMic:false, pendingMic:0, epoch:0, status:'welcome', hint:null,
    controller:null, resumeUrl:null, pollTimer:null, mode:null, pairingAvailable:true,
  };
  const uiText = (node, value) => {
    if (!node) return;
    if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) node.value = value;
    else node.textContent = value;
  };
  const report = (key) => {
    state.status = key;
    uiText(els.status,l(key));
    for (const status of document.querySelectorAll('[data-sheet-status]')) {
      if (status.closest('#present-sheet')) {
        const practice = state.turns[state.turns.length-1]?.mode === 'demo';
        uiText(status,key === 'playbackUnavailable' ? l(key) : practice ? l('modeDemo') : '');
      } else uiText(status,l(key));
    }
  };
  const endpoint = (suffix='') => '/api/rooms/' + encodeURIComponent(state.room.code) + suffix;
  const hasConsent = () => state.consent && !state.ended && (!state.room ||
    (state.room.ready && !state.room.ended && !state.room.closed &&
     state.room.consents?.en === true && state.room.consents?.zh === true));
  const validCode = value => /^[A-Z0-9]{8,16}$/.test(value);
  const validRoomToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(value);
  const translateCodes = {
    demo_audio_unavailable:'notAvailable',provider_unavailable:'notAvailable',translation_unavailable:'notAvailable',
    audio_not_supported:'notAvailable',audio_too_large:'tooLong',invalid_input:'tooLong',
    room_full:'roomFull',rate_limited:'tooFast',consent_required:'pairedWait',
    access_required:'wrongOwnerCode',access_unconfigured:'accessSetup',provider_unconfigured:'providerSetup',
    provider_credentials:'providerRejected',provider_timeout:'providerTimedOut',origin_not_allowed:'originRefused',
    origin_unconfigured:'originRefused',demo_phrase_only:'demoPhrase',
    demo_text_only:'demoPhrase',invalid_text:'tooLong',body_too_large:'tooLong',
    unsupported_audio:'tryTyping',invalid_audio:'tryTyping',invalid_audio_type:'tryTyping',
    empty_result:'tryTyping',turn_in_progress:'otherTurn',usage_limit:'limitReached',turn_limit:'limitReached',
  };
  class ApiError extends Error {
    constructor(code, status) { super(code); this.code = code; this.status = status; }
  }
  async function api(path, { method='GET', body, token, accessCode, signal }={}) {
    const headers = {'Accept':'application/json'};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    if (accessCode) headers['X-Fair-Access-Code'] = accessCode;
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort',abort,{once:true});
    const timeout = setTimeout(abort,26000);
    try {
      const response = await fetch(path,{
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        credentials:'same-origin', cache:'no-store', redirect:'error', signal:controller.signal,
      });
      const payload = await response.json();
      if (!response.ok) throw new ApiError(payload?.error ?? 'failed',response.status);
      return payload;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort',abort);
    }
  }
  function showError(err, fallback='unknown') {
    if (err instanceof ApiError) {
      const known = translateCodes[err.code];
      if (known) { report(known); return; }
      if (err.status === 429) { report('tooFast'); return; }
      if (err.status === 503) { report('notAvailable'); return; }
      report(fallback);
    } else report('network');
  }
  function syncStudio({idle, microphone}) {
    if (!els['talk-action']) return;
    const stage = state.ended ? 'ended' : state.recording ? 'listening' : state.waitingMic ? 'permission' :
      state.busy || state.encoding ? 'working' : state.turns.length ? 'conversation' : 'idle';
    Object.assign(document.body.dataset, { mode:state.mode || 'loading', stage, source:state.source });
    const distinctMic = state.mode === 'live' && microphone && idle && hasConsent() && !state.ended;
    if (els['mic-start']) els['mic-start'].hidden = !distinctMic;
    const recording = Boolean(state.recording || state.waitingMic);
    if (els['mic-stop']) {
      els['mic-stop'].hidden = !recording;
      els['mic-stop'].setAttribute('aria-label',l(state.waitingMic ? 'micCancel' : 'stopTalk'));
      const label = els['mic-stop'].querySelector('[data-mic-stop-label]');
      if (label) uiText(label,l(state.waitingMic ? 'micCancel' : 'stopTalk'));
    }
    els['talk-action'].hidden = distinctMic || recording;
    const action = stage === 'working' ? 'talkWorking' : state.ended ? 'talkEnded' :
      !state.consent && state.mode === 'demo' ? 'talkDemo' :
      !state.consent && state.mode === 'live' ? 'talkConsent' :
      state.room && !hasConsent() ? 'talkWait' :
      state.mode === 'demo' ? 'talkDemo' : state.mode === 'live' ? 'talkType' : 'talkOffline';
    uiText(els['talk-label'],l(action));
    els['talk-action'].setAttribute('aria-label',l(action));
    els['talk-action'].disabled = stage === 'working' || state.ended || !!(state.room && state.consent && !hasConsent());
    const mode = state.mode === 'live' ? 'modeLive' : state.mode === 'demo' ? 'modeDemo' :
      state.mode === 'unconfigured' ? 'modeOffline' : 'modeLoading';
    uiText(els['mode-label'],l(mode));
    if ($('consent-detail')) uiText($('consent-detail'),l(state.mode === 'demo' ? 'demoDisclosure' : 'liveDisclosure'));
    const idleStage = els['stage-idle'] || $('idle-stage');
    if (idleStage) idleStage.hidden = Boolean(state.turns.length);
    if (els['consent-done']) els['consent-done'].disabled = !state.consent;
  }
  function updateControls() {
    const idle = !state.busy && !state.recording && !state.encoding && !state.waitingMic;
    const canSend = idle && hasConsent();
    const microphone = Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder && window.isSecureContext);
    enabled('source-en',idle && !state.room && !state.ended);
    enabled('source-zh',idle && !state.room && !state.ended);
    ariaPressed('source-en',state.source === 'en');
    ariaPressed('source-zh',state.source === 'zh');
    enabled('consent',!state.busy && !state.ended && !state.room?.ended && !state.room?.closed);
    if (els.consent instanceof HTMLInputElement && els.consent.type === 'checkbox') els.consent.checked = state.consent;
    else ariaPressed('consent',state.consent);
    enabled('mic-start',canSend && microphone && state.mode === 'live');
    enabled('mic-stop',Boolean(state.recording || state.waitingMic));
    enabled('translate',canSend && state.mode !== 'unconfigured');
    enabled('room-create',idle && !state.room && !state.ended);
    enabled('room-join',idle && !state.room && !state.ended);
    enabled('room-code',idle && !state.room && !state.ended);
    enabled('room-share',Boolean(state.room && !state.room.ended && !state.room.closed));
    enabled('finish',idle && !state.ended);
    enabled('play-last',state.turns.length > 0 || Boolean(els['talk-action']));
    enabled('copy-summary',state.turns.length > 0 && state.ended);
    if (els['typed-text']) els['typed-text'].readOnly = state.ended;
    if (state.room) {
      const key = state.room.ended ? 'pairedEnd' : state.room.closed ? 'pairedLost' :
        hasConsent() ? 'pairedReady' : 'pairedWait';
      uiText(els['room-status'],state.room.code + ' · ' + l(key));
    } else if (state.hint) uiText(els['room-status'],state.hint);
    if (els.transcript) els.transcript.setAttribute('aria-busy',String(state.busy));
    syncStudio({idle,microphone});
  }
  function setLanguage(value) {
    if (value !== 'en' && value !== 'zh') return;
    state.ui = value;
    document.documentElement.lang = value === 'zh' ? 'zh-Hans' : 'en';
    ariaPressed('lang-en',value === 'en');
    ariaPressed('lang-zh',value === 'zh');
    for (const node of document.querySelectorAll('[data-en][data-zh]')) {
      const valueText = value === 'zh' ? node.dataset.zh : node.dataset.en;
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) node.placeholder = valueText;
      else node.textContent = valueText;
    }
    // Attribute strings are separate so localized visible text never replaces nested elements.
    for (const node of document.querySelectorAll('[data-label-en][data-label-zh]')) {
      node.setAttribute('aria-label',value === 'zh' ? node.dataset.labelZh : node.dataset.labelEn);
    }
    report(state.status);
    render();
    updateControls();
  }
  function turnOf(raw) {
    if (!raw || !hasOwn(langs,raw.source) || !hasOwn(langs,raw.target) || raw.source === raw.target ||
      !['live','demo'].includes(raw.mode) || typeof raw.original !== 'string' || typeof raw.translated !== 'string' ||
      !raw.original.trim() || !raw.translated.trim() || raw.original.length > 10000 || raw.translated.length > 10000) {
      throw new Error('invalid turn');
    }
    return { id:raw.id ?? null, source:raw.source, target:raw.target, mode:raw.mode,
      original:raw.original, translated:raw.translated };
  }
  function render() {
    if (els.transcript) {
      els.transcript.replaceChildren();
      for (const turn of state.turns) {
        const item = document.createElement(els.transcript.matches('ol,ul') ? 'li' : 'article');
        item.className = 'turn';
        const route = document.createElement('p');
        route.className = 'turn-meta';
        route.textContent = (turn.source === 'en' ? 'EN → 中文' : '中文 → EN') +
          (turn.mode === 'demo' ? ' · ' + l('demoExample') : '');
        const original = document.createElement('p');
        original.className = 'original';
        original.lang = langs[turn.source];
        original.textContent = turn.original;
        const translated = document.createElement('p');
        translated.className = 'translated';
        translated.lang = langs[turn.target];
        translated.textContent = turn.translated;
        item.append(route,original,translated);
        els.transcript.append(item);
      }
    }
    if (state.ended) uiText(els.summary,notes());
    updatePresenter();
    if (els.transcript?.closest('.stage') && state.turns.length) {
      requestAnimationFrame(() => { els.transcript.scrollTop = els.transcript.scrollHeight; });
    }
  }
  function updatePresenter() {
    if (!els['present-text']) return;
    const turn = state.turns[state.turns.length-1];
    els['present-text'].lang = turn ? langs[turn.target] : langs.zh;
    uiText(els['present-text'],turn?.translated ?? intro.zh);
    if (els['present-original']) els['present-original'].lang = turn ? langs[turn.source] : langs.en;
    uiText(els['present-original'],turn?.original ?? intro.en);
    enabled('present-replay',true);
  }
  function closeSheet(node) {
    if (!node?.open) return;
    if (typeof node.close === 'function') node.close();
    else node.removeAttribute('open');
  }
  function openSheet(id) {
    if (id === 'room-sheet' && !state.pairingAvailable) return;
    const node = $(id);
    if (!node || node.tagName !== 'DIALOG' || node.open) return;
    for (const other of document.querySelectorAll('dialog[open]')) closeSheet(other);
    if (id === 'present-sheet') {
      updatePresenter();
      report(state.status);
    }
    if (typeof node.showModal === 'function') node.showModal();
    else node.setAttribute('open','');
  }
  function studioAskConsent() { returnFromConsent = null; openSheet('consent-sheet'); }
  async function studioTurn() {
    if (state.busy || state.ended) return;
    if (state.mode !== 'demo' && state.mode !== 'live') { openSheet('phrases'); return; }
    if (!state.consent) { studioAskConsent(); return; }
    if (!hasConsent()) { report('pairedWait'); return; }
    if (state.mode === 'demo') {
      const source = state.source, epoch = state.epoch;
      const accepted = await send({text:source === 'en' ? 'What roles are you hiring for?' : '我们正在招聘软件工程师。'});
      if (accepted && state.epoch === epoch && !state.room) {
        state.source = source === 'en' ? 'zh' : 'en';
        report(state.source === 'zh' ? 'nextZh' : 'nextEn');
        updateControls();
      }
    } else openSheet('type-sheet');
  }
  function notes() {
    return [l('noteTitle'), '', ...state.turns.flatMap(t => [
      (t.source === 'en' ? 'EN' : '中文') + ': ' + t.original,
      (t.target === 'en' ? 'EN' : '中文') + ': ' + t.translated + (t.mode === 'demo' ? ' [' + l('demo') + ']' : ''),
      '',
    ])].join('\n').trim();
  }
  function roomFrom(data) {
    const code = typeof data?.code === 'string' ? data.code.toUpperCase() : '';
    if (!validCode(code) || !validRoomToken(data.token) || !hasOwn(langs,data.role)) throw new Error('invalid room');
    return { code,token:data.token,role:data.role,ready:false,consents:{en:false,zh:false},ended:false,closed:false,
      // A poll started before a successful append must never overwrite its newer UI.
      revision:0,failures:0 };
  }
  function roomView(data) {
    if (!data || typeof data.ready !== 'boolean' || typeof data.ended !== 'boolean' ||
        typeof data.consents?.en !== 'boolean' || typeof data.consents?.zh !== 'boolean' || !Array.isArray(data.turns)) {
      throw new Error('invalid room view');
    }
    return {ready:data.ready,ended:data.ended,consents:data.consents,turns:data.turns.map(turnOf)};
  }
  function canInvite() { return state.room && !state.room.closed && !state.room.ended; }
  function inviteUrl() {
    return location.origin + location.pathname + '#join=' + encodeURIComponent(state.room.code);
  }
  function updateInvite() {
    if (!canInvite()) {
      if (els['room-qr']) {
        els['room-qr'].replaceChildren();
        els['room-qr'].removeAttribute('data-invite');
        els['room-qr'].hidden = true;
      }
      return;
    }
    const url = inviteUrl(), code = state.room.code;
    if (els['room-qr']) {
      els['room-qr'].dataset.invite = url;
      let rendered = false;
      if (typeof window.renderFairQr === 'function') {
        try { rendered = window.renderFairQr(els['room-qr'],url) === true; } catch { /* A room code still works. */ }
      }
      els['room-qr'].hidden = !rendered;
    }
    document.dispatchEvent(new CustomEvent('jobfair:invite',{detail:{url,code}}));
  }
  async function startRoom(code) {
    if (state.room || state.busy || state.ended || state.waitingMic || state.recording || state.encoding) return;
    const accessCode = code ? null : els['access-code']?.value.trim();
    if (!code && state.mode === 'live' && !accessCode) { report('noOwnerCode'); return; }
    if (code && !validCode(code)) { report('codeBad'); return; }
    // Avoid silently carrying an earlier shared-device transcript into a room.
    if (state.turns.length && !window.confirm(state.ui === 'zh' ?
      '新配对房间不会包含当前的本机记录。开始后将清除此手机的旧对话。继续吗？' :
      'The new room will not include your existing local transcript. Starting the room clears the old conversation on this phone. Continue?')) return;
    const epoch = state.epoch;
    const controller = new AbortController();
    state.controller = controller;
    state.busy = true;
    report('pairControl'); updateControls();
    try {
      const data = await api(code ? '/api/rooms/' + encodeURIComponent(code) + '/join' : '/api/rooms',
        {method:'POST',body:{},accessCode,signal:controller.signal});
      if (epoch !== state.epoch) return;
      state.room = roomFrom(data);
      state.source = state.room.role;
      state.turns = [];
      state.consent = false;
      if (els['typed-text']) els['typed-text'].value = '';
      if (els['room-code']) els['room-code'].value = state.room.code;
      state.hint = null;
      if (state.source === 'zh') setLanguage('zh');
      if (/^#join=/.test(location.hash)) history.replaceState(null,'',location.pathname + location.search);
      updateInvite();
      report('pairedWait'); render();
      schedulePoll(0);
    } catch (err) {
      if (epoch === state.epoch) showError(err,code && err?.status === 404 ? 'codeBad' : 'unknown');
    } finally {
      if (epoch === state.epoch) { state.busy = false; state.controller = null; updateControls(); }
    }
  }
  function schedulePoll(delay=1250) {
    clearTimeout(state.pollTimer);
    if (state.room && !state.room.closed && !state.room.ended) {
      state.pollTimer = setTimeout(poll,delay);
    }
  }
  async function poll() {
    const room = state.room;
    if (!room || room.closed || room.ended) return;
    const rev = room.revision, prev = room.ready;
    try {
      const result = roomView(await api(endpoint(),{token:room.token}));
      if (state.room !== room || room.closed || room.revision !== rev) return;
      const changed = result.turns.length !== state.turns.length ||
        result.turns.some((row,i) => row.id !== state.turns[i]?.id || row.translated !== state.turns[i]?.translated);
      Object.assign(room,{ready:result.ready,ended:result.ended,consents:result.consents,failures:0});
      if (result.ended) {
        state.ended = true;
        stopRecording(true);
        updateInvite();
        report('pairedEnd');
      } else if (!prev && room.ready && hasConsent()) report('pairedReady');
      if (changed || result.ended) { state.turns = result.turns; render(); }
    } catch (err) {
      if (state.room !== room || room.closed || room.revision !== rev) return;
      room.failures++;
      if ([401,403,404,410].includes(err?.status)) {
        room.closed = true;
        state.ended = true;
        stopRecording(true);
        updateInvite();
        report('pairedLost'); render();
      } else if (room.failures === 1 && !state.busy) report('network');
    } finally {
      updateControls();
      if (state.room === room) schedulePoll(room.failures ? 3500 : document.hidden ? 4000 : 1250);
    }
  }
  async function consent(event) {
    const checkbox = els.consent instanceof HTMLInputElement && els.consent.type === 'checkbox';
    const requested = checkbox ? Boolean(event.currentTarget.checked) : !state.consent;
    if (!requested) {
      if (state.room && state.consent) {
        // The currently specified room endpoint supports opt-in only. End rather than pretend
        // that unchecking a local box withdraws the server's recorded consent.
        if (window.confirm(state.ui === 'zh' ?
          '退出同意会结束此房间，另一方不再能发送新的对话。继续吗？' :
          'Withdrawing consent ends this room for both participants. Continue?')) await finish();
      } else {
        state.consent = false;
        stopRecording(true);
        report('askConsent');
      }
      updateControls();
      return;
    }
    const inConsentSheet = event.currentTarget.closest('dialog')?.id === 'consent-sheet';
    if (state.busy || state.ended || (!inConsentSheet && !window.confirm(l('consentConfirm')))) { updateControls(); return; }
    if (!state.room) {
      state.consent = true; report('welcome'); updateControls(); return;
    }
    const room = state.room;
    const epoch = state.epoch;
    const controller = new AbortController();
    state.controller = controller;
    state.busy = true; updateControls();
    try {
      await api(endpoint('/consent'),{method:'POST',body:{consent:true},token:room.token,signal:controller.signal});
      if (state.room !== room || state.epoch !== epoch) return;
      room.revision++;
      room.consents[room.role] = true;
      state.consent = true;
      report(hasConsent() ? 'pairedReady' : 'pairedWait');
      schedulePoll(0);
    } catch (err) {
      if (epoch === state.epoch) showError(err);
    } finally {
      if (state.epoch === epoch) { state.busy = false;state.controller = null;updateControls(); }
    }
  }
  async function send(body) {
    if (!hasConsent()) { report(state.room ? 'pairedWait' : 'askConsent'); return; }
    if (state.busy || state.recording || state.waitingMic || state.encoding) return;
    const room = state.room, epoch = state.epoch, source = state.source;
    const accessCode = room ? null : els['access-code']?.value.trim();
    if (!room && state.mode === 'live' && !accessCode) { report('noOwnerCode'); return; }
    const controller = new AbortController();
    state.controller = controller;
    state.busy = true; report('working'); updateControls();
    try {
      const result = room ?
        await api(endpoint('/turns'),{method:'POST',body,token:room.token,signal:controller.signal}) :
        await api('/api/translate',{method:'POST',body:{...body,source},accessCode,signal:controller.signal});
      if (epoch !== state.epoch || state.room !== room) return;
      const turn = turnOf(room ? result.turn : result);
      if (room) room.revision++;
      if (!room || !state.turns.some(t => t.id === turn.id)) state.turns.push(turn);
      if (state.turns.length > 100) state.turns.splice(0,state.turns.length - 100);
      if (body.text !== undefined && els['typed-text']?.value.trim() === body.text) els['typed-text'].value = '';
      report(turn.mode === 'demo' ? (room ? 'demo' : 'demoNext') : 'posted');
      render();
      return true;
    } catch (err) {
      if (epoch === state.epoch) showError(err);
    } finally {
      if (epoch === state.epoch) {
        state.busy = false; state.controller = null;
        updateControls();
        if (room) schedulePoll(0);
      }
    }
  }
  function sendText(event) {
    event?.preventDefault();
    const text = els['typed-text']?.value.trim();
    if (!text) { report('badInput'); return; }
    if (text.length > 1000) { report('tooLong'); return; }
    void send({text});
  }
  function cleanupStream(stream) {
    stream?.getTracks().forEach(track => track.stop());
  }
  function stopRecording(discard=false) {
    if (state.waitingMic) {
      state.pendingMic++;
      state.waitingMic = false;
      if (state.status === 'openingMic') report('welcome');
    }
    const active = state.recording;
    if (active) {
      active.discard = active.discard || discard;
      clearTimeout(active.timer);
      if (active.recorder.state === 'recording') active.recorder.stop();
      cleanupStream(active.stream);
    }
    updateControls();
  }
  async function startRecording() {
    if (!hasConsent()) { report(state.room ? 'pairedWait' : 'askConsent'); return; }
    if (state.recording || state.waitingMic || state.busy || state.encoding) return;
    if (state.mode !== 'live') { report(state.mode === 'demo' ? 'demoPhrase' : 'healthUnavailable'); return; }
    if (!state.room && !els['access-code']?.value.trim()) { report('noOwnerCode'); return; }
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) { report('micDenied'); return; }
    const requested = ++state.pendingMic;
    const epoch = state.epoch;
    state.waitingMic = true; report('openingMic'); updateControls();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if (requested !== state.pendingMic || epoch !== state.epoch || !hasConsent()) {
        cleanupStream(stream); return;
      }
      const format = allowedMime.find(candidate => MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(stream,format ? {mimeType:format,audioBitsPerSecond:48000} : {});
      const active = { recorder,stream,chunks:[],discard:false,timer:null };
      state.recording = active;
      recorder.addEventListener('dataavailable',ev => { if (ev.data.size) active.chunks.push(ev.data); });
      recorder.addEventListener('error',() => {
        if (epoch === state.epoch && state.recording === active) {
          stopRecording(true); state.recording = null; report('micDenied'); updateControls();
        }
      },{once:true});
      recorder.addEventListener('stop', async () => {
        clearTimeout(active.timer);
        cleanupStream(stream);
        if (state.recording !== active) return;
        state.recording = null;
        updateControls();
        if (active.discard || epoch !== state.epoch || !hasConsent()) return;
        const mimeType = (recorder.mimeType || active.chunks[0]?.type || '').toLowerCase().split(';')[0];
        const blob = new Blob(active.chunks,{type:mimeType});
        if (!blob.size || !['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(mimeType)) {
          report('noAudio'); return;
        }
        if (blob.size > 512 * 1024) { report('tooLong'); return; }
        state.encoding = true;
        updateControls();
        try {
          const value = await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          if (epoch !== state.epoch) return;
          state.encoding = false;
          if (!value) { report('noAudio'); return; }
          if (hasConsent()) await send({audioBase64:value,mimeType});
        } catch { if (epoch === state.epoch) report('noAudio'); }
        finally { if (epoch === state.epoch) { state.encoding = false; updateControls(); } }
      },{once:true});
      recorder.start();
      active.timer = setTimeout(() => { if (state.recording === active) stopRecording(); },15000);
      report('captureStart');
    } catch {
      cleanupStream(stream);
      if (epoch === state.epoch && requested === state.pendingMic) {
        state.recording = null; report('micDenied');
      }
    } finally {
      if (requested === state.pendingMic && epoch === state.epoch) {
        state.waitingMic = false; updateControls();
      }
    }
  }
  function speech(text,lang) {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance || !text) {
      report('playbackUnavailable'); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langs[lang] ?? langs.zh;
    const voices = speechSynthesis.getVoices();
    // Do not send the phrase or translated private text to a second, remote voice service.
    const voice = voices.find(v => v.localService && v.lang.toLowerCase() === utterance.lang.toLowerCase()) ??
      voices.find(v => v.localService && v.lang.toLowerCase().split('-')[0] === lang);
    if (!voice) { report('playbackUnavailable'); return; }
    utterance.voice = voice;
    utterance.onerror = ev => { if (!['canceled','interrupted'].includes(ev.error)) report('playbackUnavailable'); };
    window.speechSynthesis.speak(utterance);
  }
  async function finish() {
    if (state.ended || state.busy) return;
    stopRecording(true);
    const room = state.room;
    const epoch = state.epoch;
    if (!room || room.closed || room.ended) {
      state.ended = true;
      state.consent = false;
      render(); updateControls(); return;
    }
    const controller = new AbortController();
    state.controller = controller;
    state.busy = true;
    // Immediately stop sending from this phone, even if room closure fails.
    state.consent = false;
    updateControls();
    try {
      const result = roomView(await api(endpoint('/end'),{method:'POST',body:{},token:room.token,signal:controller.signal}));
      if (epoch !== state.epoch || state.room !== room) return;
      room.revision++;
      room.ended = true;
      state.ended = true;
      state.turns = result.turns;
      clearTimeout(state.pollTimer);
      updateInvite();
      report('pairedEnd'); render();
    } catch (err) {
      if (epoch === state.epoch) showError(err);
    } finally {
      if (epoch === state.epoch) { state.busy = false;state.controller = null;updateControls(); }
    }
  }
  async function clear() {
    if (!window.confirm(l('clearConfirm'))) return;
    const room = state.room;
    const epoch = ++state.epoch;
    state.controller?.abort();
    clearTimeout(state.pollTimer);
    stopRecording(true);
    state.turns = [];
    state.room = null;
    state.consent = false;
    state.ended = false;
    state.source = 'en';
    state.busy = false;
    state.encoding = false;
    state.controller = null;
    state.hint = null;
    if (els['typed-text']) els['typed-text'].value = '';
    if (els['room-code']) els['room-code'].value = '';
    if (els['access-code']) els['access-code'].value = '';
    if (els['resume-file']) els['resume-file'].value = '';
    if (state.resumeUrl) URL.revokeObjectURL(state.resumeUrl);
    state.resumeUrl = null;
    if (els['resume-link']) {
      els['resume-link'].hidden = true;
      els['resume-link'].removeAttribute('href');
    }
    uiText(els.summary,'');
    window.speechSynthesis?.cancel();
    if (els['room-status']) uiText(els['room-status'],'');
    if (/^#join=/.test(location.hash)) history.replaceState(null,'',location.pathname + location.search);
    updateInvite(); render(); updateControls();
    document.dispatchEvent(new CustomEvent('jobfair:clear'));
    if (!room || room.ended || room.closed) { report('clearEnded'); return; }
    try {
      await api('/api/rooms/' + encodeURIComponent(room.code) + '/end',
        {method:'POST',body:{},token:room.token});
      if (epoch === state.epoch && !state.room) report('clearEnded');
    } catch { if (epoch === state.epoch && !state.room) report('clearLocal'); }
  }
  async function copy(text, ok, fail) {
    try {
      await navigator.clipboard.writeText(text);
      report(ok);
    } catch { report(fail); }
  }
  function loadResume() {
    const file = els['resume-file']?.files?.[0];
    if (state.resumeUrl) URL.revokeObjectURL(state.resumeUrl);
    state.resumeUrl = null;
    if (els['resume-link']) {
      els['resume-link'].hidden = true;
      els['resume-link'].removeAttribute('href');
    }
    if (!file) return;
    if (file.type !== 'application/pdf' || file.size > 10*1024*1024) { report('resumeBad'); return; }
    state.resumeUrl = URL.createObjectURL(file);
    if (els['resume-link']) {
      els['resume-link'].setAttribute('href',state.resumeUrl);
      els['resume-link'].setAttribute('target','_blank');
      els['resume-link'].setAttribute('rel','noopener noreferrer');
      els['resume-link'].hidden = false;
    }
    report('resumeReady');
  }
  let returnFromConsent = null;
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    const close = target?.closest('[data-close]');
    if (close) {
      event.preventDefault();
      const sheet = close.closest('dialog');
      closeSheet(sheet);
      if (sheet?.id === 'consent-sheet' && returnFromConsent) {
        const back = returnFromConsent; returnFromConsent = null;
        openSheet(back);
      }
      return;
    }
    const opener = target?.closest('[data-sheet]');
    if (opener) {
      event.preventDefault();
      if (opener.dataset.sheet === 'consent-sheet') returnFromConsent = opener.closest('#type-sheet')?.id ?? null;
      openSheet(opener.dataset.sheet);
    }
  });
  listen('talk-action','click',studioTurn);
  listen('consent-done','click',() => { if (state.consent) closeSheet($('consent-sheet')); });
  listen('present-replay','click',() => {
    const turn = state.turns[state.turns.length-1];
    if (turn) speech(turn.translated,turn.target);
    else speech(intro.zh,'zh');
  });
  listen('lang-en','click',() => setLanguage('en'));
  listen('lang-zh','click',() => setLanguage('zh'));
  listen('source-en','click',() => { if (!state.room) { state.source='en'; updateControls(); } });
  listen('source-zh','click',() => { if (!state.room) { state.source='zh'; updateControls(); } });
  listen('consent',els.consent instanceof HTMLInputElement && els.consent.type === 'checkbox' ? 'change' : 'click',consent);
  listen('translate','click',event => {
    sendText(event);
    if (state.busy && $('type-sheet')) closeSheet($('type-sheet'));
  });
  listen('typed-text','keydown',event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) sendText(event); });
  listen('mic-start','click',() => {
    if (!state.room && !els['access-code']?.value.trim() && $('settings-sheet')) {
      openSheet('settings-sheet'); report('noOwnerCode'); return;
    }
    void startRecording();
  });
  listen('mic-stop','click',() => stopRecording());
  listen('room-create','click',() => startRoom());
  listen('room-join','click',() => {
    const code = els['room-code']?.value.trim().toUpperCase();
    if (!code) { report('codeBad'); return; }
    void startRoom(code);
  });
  listen('room-share','click',() => {
    if (canInvite()) void copy(inviteUrl(),'linkCopied','linkManual');
  });
  listen('play-last','click',() => {
    const turn = state.turns[state.turns.length - 1];
    if (turn) speech(turn.translated,turn.target);
    else if (els['talk-action']) speech(intro.zh,'zh');
  });
  listen('finish','click',finish);
  listen('copy-summary','click',() => {
    if (state.ended && state.turns.length && window.confirm(l('copyConfirm'))) {
      void copy(notes(),'clipCopied','clipManual');
    }
  });
  listen('resume-file','change',loadResume);
  listen('clear','click',clear);
  document.getElementById('phrases')?.addEventListener('click',event => {
    const button = event.target instanceof Element ? event.target.closest('[data-phrase]') : null;
    if (button) speech(button.dataset.phrase,button.dataset.phraseLang === 'en' ? 'en' : 'zh');
  });
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) stopRecording(true);
  });
  window.addEventListener('pagehide',() => {
    state.epoch++;
    state.controller?.abort();
    stopRecording(true);
    clearTimeout(state.pollTimer);
    window.speechSynthesis?.cancel();
  });
  window.addEventListener('pageshow',event => {
    if (event.persisted) {
      state.busy = false;
      state.encoding = false;
      state.controller = null;
      updateControls();
      schedulePoll(0);
    }
  });
  const startCode = location.hash.match(/^#join=([a-z0-9]{8,16})$/i)?.[1]?.toUpperCase();
  if (startCode && validCode(startCode)) {
    if (els['room-code']) els['room-code'].value = startCode;
    state.hint = startCode;
    const roomDetails = els['room-code']?.closest('details');
    if (roomDetails) roomDetails.open = true;
    setLanguage('zh');
    openSheet('room-sheet');
  } else setLanguage('en');
  void api('/api/health').then(health => {
    if (health?.pairingAvailable === false) {
      state.pairingAvailable = false;
      closeSheet($('room-sheet'));
      const panel = els['room-create']?.closest('section');
      if (panel && !$('room-sheet')) panel.hidden = true;
      for (const control of document.querySelectorAll('[data-sheet="room-sheet"]')) control.hidden = true;
    }
    if (!['demo','live','unconfigured'].includes(health?.mode)) return;
    state.mode = health.mode;
    if (state.status === 'welcome') {
      if (health.mode === 'demo') report('healthDemo');
      if (health.mode === 'unconfigured') report(translateCodes[health.reason] || 'healthUnavailable');
    }
    updateControls();
  }).catch(() => {
    state.mode = 'unconfigured';
    if (state.status === 'welcome') report('healthUnavailable');
    updateControls();
  });
})();
