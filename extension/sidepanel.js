// Side panel: who is using the browser right now, in which colour, doing what.
const $ = id => document.getElementById(id);
const call = (type, extra) => chrome.runtime.sendMessage({ type, ...extra });
const t = (key, value) => chrome.i18n.getMessage(key, value === undefined ? undefined : String(value));
for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
document.documentElement.lang = chrome.i18n.getUILanguage();
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const COLORS = { grey: '#9aa0a6', blue: '#8ab4f8', red: '#f28b82', yellow: '#fdd663', green: '#81c995', pink: '#ff8bcb', purple: '#c58af9', cyan: '#78d9ec', orange: '#fcad70' };
let bridge = {}, team = { sessions: [], feed: [] };
const unfolded = new Set(); // cards whose "let help" part is open; every update redraws them

const ago = at => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 10 ? t('justNow') : s < 60 ? t('agoS', s) : s < 3600 ? t('agoMin', Math.round(s / 60)) : t('agoH', Math.round(s / 3600)); };
const dot = color => el('span', { className: 'sw', style: `background:${COLORS[color] ?? '#888'}` });

function renderStatus() {
  const ok = !!bridge.connected;
  $('status').dataset.ok = String(ok);
  $('statusText').textContent = t(ok ? 'ready' : bridge.phase === 'unconfigured' ? 'notPaired' : 'notConnected');
}

function card(s, all) {
  const working = s.live && s.last && Date.now() - s.last.at < 60000;
  const others = all.filter(h => h.key !== s.key);
  return el('div', { className: `card${working ? ' working' : ''}${s.live ? '' : ' done'}` },
    el('div', { className: 'head' }, dot(s.color), el('b', { textContent: s.label }),
      el('span', { className: working ? 'live on' : 'live', textContent: t(working ? 'working' : s.live ? 'waiting' : 'done') }),
      el('button', { type: 'button', className: 'x', title: t('closeHint'), ariaLabel: t('closeLabel', s.label),
        onclick: () => { if (confirm(t('closeAsk', s.label))) call('panel_close_session', { key: s.key }); } }, '×')),
    el('div', { className: 'act' }, s.last ? s.last.text : t('nothingYet'), s.last ? el('span', { className: 'ago', textContent: `· ${ago(s.last.at)}` }) : ''),
    s.topics?.length ? el('div', { className: 'topics' }, ...s.topics.map(topic => el('span', { className: 'topic', style: `border-color:${COLORS[s.color] ?? '#888'}`, textContent: topic }))) : '',
    el('div', { className: 'row' }, el('button', { type: 'button', textContent: t('showTabs'), onclick: () => call('panel_show_session', { key: s.key }) })),
    others.length ? el('details', { open: unfolded.has(s.key), ontoggle: e => { if (e.target.isConnected) unfolded[e.target.open ? 'add' : 'delete'](s.key); } }, el('summary', { textContent: t('letHelp') }),
      el('div', { className: 'pick', style: 'margin-top:8px' }, ...others.map(h => {
        const on = s.helpers.includes(h.key);
        return el('button', { type: 'button', ariaPressed: String(on), title: on ? t('helpOff') : t('helpOn', h.label),
          onclick: () => call('panel_grant', { owner: s.key, helper: h.key, on: !on }) }, dot(h.color), h.label);
      }))) : '');
}

function render() {
  const list = team.sessions.filter(s => s.hasGroup)
    .sort((a, b) => (b.live - a.live) || ((b.last?.at ?? 0) - (a.last?.at ?? 0)));
  const feed = team.feed.slice(-8).reverse().map(f => el('p', {}, el('b', { textContent: f.from }), ` → ${f.to}: `, f.text));
  $('sessions').replaceChildren(...(list.length
    ? [el('p', { className: 'lead', textContent: t('lead') }), ...list.map(s => card(s, list))]
    : [el('div', { className: 'start' }, el('img', { src: 'icons/logo.svg', alt: '' }), el('b', { textContent: t('emptyTitle') }),
        t('emptyText'))]),
    feed.length ? el('div', { className: 'card feed' }, el('div', { className: 'label', textContent: t('notes') }), ...feed) : '');
}

$('reconnect').onclick = () => call('bridge_reconnect');
$('record').onclick = () => call('bridge_record');
$('options').onclick = () => chrome.runtime.openOptionsPage();
chrome.storage.local.get('bridge_visual_enabled').then(v => { $('visual').checked = v.bridge_visual_enabled !== false; });
$('visual').onchange = () => chrome.storage.local.set({ bridge_visual_enabled: $('visual').checked });
chrome.storage.onChanged.addListener((c, area) => {
  if (area !== 'session') return;
  if (c.bridge_status) { bridge = c.bridge_status.newValue ?? {}; renderStatus(); }
  if (c.ai_sessions) { team = c.ai_sessions.newValue ?? team; render(); }
});
bridge = await call('bridge_status') ?? {};
const stored = await chrome.storage.session.get('ai_sessions');
team = stored.ai_sessions ?? team;
renderStatus(); render();
setInterval(render, 10000); // keeps "20 s ago" current

// A newer version, or the note after an update.
function updateCard(text, button, onclick) {
  $('update').replaceChildren(el('div', { className: 'card' }, el('b', { textContent: text }), el('div', { className: 'row' }, el('button', { type: 'button', textContent: button, onclick }))));
}
const { update_done } = await chrome.storage.local.get('update_done');
if (update_done) updateCard(t('updateDone', chrome.runtime.getManifest().version), t('gotIt'), () => { chrome.storage.local.remove('update_done'); $('update').replaceChildren(); });
else {
  const version = await call('panel_update_check');
  if (version) updateCard(t('updateNew', version), t('updateNow'), async e => {
    e.target.disabled = true; e.target.textContent = t('updating');
    const r = await call('panel_update').catch(error => ({ error: error.message }));
    if (!r?.ok) updateCard(t('updateFailed', r?.error ?? ''), 'GitHub', () => chrome.tabs.create({ url: 'https://github.com/aywalh/mlabesss-browser-use/releases/latest' }));
  });
}
