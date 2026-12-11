// Manual on-page follow-up only. No transcript, room, storage or network access.
const id = name => document.getElementById(name);
const panel = id('followup');
const fields = ['company', 'role', 'highlights', 'next'].map(name => id('followup-' + name));
const contactOk = id('followup-contact-ok');
const contactsPanel = id('followup-contacts');
const contacts = ['wechat', 'email'].map(name => id('followup-' + name));
const preview = id('followup-preview');
const output = id('followup-text');
const reviewed = id('followup-reviewed');
const copy = id('followup-copy');
const status = id('followup-status');

const words = {
  en: {
    recap: 'Job fair recap',
    chatGreeting: 'Hi, thanks for speaking with me at the job fair today.',
    emailGreeting: 'Hello,\n\nThank you for taking the time to speak with me at the job fair today.',
    subject: 'Subject: Job fair follow-up',
    closing: 'Thank you again.',
    labels: ['Company', 'Role', 'Discussed', 'Agreed next step'],
    noDetails: 'Enter at least one confirmed detail to make a draft.',
    review: 'Draft ready. Check the exact text below before copying.',
    changed: 'Details changed. Make and review a new draft before copying.',
    copied: 'Reviewed draft copied. Nothing was sent.',
    manual: 'Clipboard unavailable. Select and copy the draft text manually.',
  },
  zh: {
    recap: '招聘会交流摘要',
    chatGreeting: '您好，感谢您今天在招聘会上抽空和我交流！',
    emailGreeting: '您好！\n\n感谢您今天在招聘会上抽空和我交流。',
    subject: '主题：招聘会后续跟进',
    closing: '再次感谢！',
    labels: ['公司', '岗位', '讨论要点', '商定的下一步'],
    noDetails: '请至少填写一条已确认的内容，再制作草稿。',
    review: '草稿已生成。复制前请仔细核对以下文字。',
    changed: '内容已修改。复制前请重新制作并核对草稿。',
    copied: '已复制核对后的草稿，未发送任何内容。',
    manual: '无法访问剪贴板。请手动选中并复制草稿。',
  },
};

function language() {
  return document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

let notice = '';
let revision = 0;
let busy = false;

function report(key) {
  notice = key;
  status.textContent = words[language()][key] || '';
}

function disableCopy() {
  copy.disabled = busy || !reviewed.checked || !output.value;
}

function resetPreview(key = '') {
  ++revision;
  busy = false;
  output.value = '';
  reviewed.checked = false;
  preview.hidden = true;
  disableCopy();
  report(key);
}

function syncContacts() {
  contactsPanel.hidden = !contactOk.checked;
  for (const field of contacts) {
    field.disabled = !contactOk.checked;
    if (field.disabled) field.value = '';
  }
}

function build(kind) {
  const lang = language();
  const loc = words[lang];
  const separator = lang === 'zh' ? '：' : ': ';
  const confirmed = fields.flatMap((field, index) => {
    const entered = field.value.trim().replace(/\s+/gu, ' ').slice(0, field.maxLength);
    return entered ? [loc.labels[index] + separator + entered] : [];
  });
  resetPreview();
  if (!confirmed.length) { report('noDetails'); return; }

  let lines;
  if (kind === 'email') lines = [loc.subject, '', loc.emailGreeting, '', ...confirmed, '', loc.closing];
  else if (kind === 'wechat') lines = [loc.chatGreeting, '', ...confirmed, '', loc.closing];
  else lines = [loc.recap, ...confirmed];

  output.value = lines.join('\n');
  output.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  preview.hidden = false;
  report('review');
}

async function copyDraft() {
  if (busy || !reviewed.checked || !output.value || preview.hidden) return;
  const exactDraft = output.value;
  const reviewedRevision = revision;
  busy = true;
  disableCopy();
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(exactDraft);
    if (revision === reviewedRevision) report('copied');
  } catch {
    if (revision === reviewedRevision) {
      output.focus();
      output.select();
      report('manual');
    }
  } finally {
    if (revision === reviewedRevision) {
      busy = false;
      disableCopy();
    }
  }
}

function clearDrafts() {
  for (const field of fields) field.value = '';
  contactOk.checked = false;
  syncContacts();
  resetPreview();
  panel.open = false;
}

id('followup-recap').addEventListener('click', () => build('recap'));
id('followup-draft-wechat').addEventListener('click', () => build('wechat'));
id('followup-draft-email').addEventListener('click', () => build('email'));
contactOk.addEventListener('change', syncContacts);
for (const field of fields) {
  field.addEventListener('input', () => { if (output.value) resetPreview('changed'); });
}
reviewed.addEventListener('change', disableCopy);
copy.addEventListener('click', copyDraft);

new MutationObserver(() => report(notice)).observe(document.documentElement, {
  attributes: true, attributeFilter: ['lang'],
});

// The stock app emits this only after the user accepts the Clear confirmation.
document.addEventListener('jobfair:clear', clearDrafts);
window.addEventListener('pageshow', event => { if (event.persisted) clearDrafts(); });
syncContacts();
disableCopy();
