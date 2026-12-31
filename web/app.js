/*
 * LemonServer web UI (a fork of LemonLime).
 * SPDX-FileCopyrightText: 2026 LemonServer contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
'use strict';

// ------------------------------------------------------------------------------------------------
// Constants (mirroring LemonLime's enums and texts)
// ------------------------------------------------------------------------------------------------
const RESULT = [
  // [text, foreground, background]  (Settings::setTextAndColor)
  ['答案正确', '#1c1c1e', 'rgb(192,255,192)'],
  ['答案错误', '#1c1c1e', 'rgb(255,192,192)'],
  ['部分正确', '#1c1c1e', 'rgb(192,255,255)'],
  ['超过时间限制', '#1c1c1e', 'rgb(255,255,192)'],
  ['超过内存限制', '#1c1c1e', 'rgb(192,192,255)'],
  ['无法启动程序', 'rgb(200,30,30)', 'rgb(210,210,210)'],
  ['文件错误', 'rgb(150,110,0)', 'rgb(210,210,210)'],
  ['运行时错误', '#1c1c1e', 'rgb(255,192,255)'],
  ['无效的校验器', '#fff', 'rgb(128,0,0)'],
  ['校验器超时', '#fff', 'rgb(128,128,0)'],
  ['校验器运行时错误', '#fff', 'rgb(128,0,128)'],
  ['跳过', '#8e8e93', 'rgba(118,118,128,.12)'],
  ['交互器错误', '#fff', 'rgb(0,0,128)'],
  ['格式错误', '#1c1c1e', 'rgb(255,216,192)'],
  ['输出超限', '#1c1c1e', 'rgb(216,192,255)'],
];
const COMPILE_STATE = ['编译成功', '未找到源程序', '编译错误', '编译超时', '无法运行编译器', '未找到 grader'];
const RESULT_ABBR = ['AC', 'WA', 'PC', 'TLE', 'MLE', 'CSP', 'FE', 'RE', 'ISPJ', 'SPJ-TLE', 'SPJ-RE', 'SKIP', 'IE', 'PE', 'OLE'];
const COMPILE_ABBR = ['OK', 'NS', 'CE', 'CTLE', 'IC', 'NG'];
// states offered by "rejudge by state" (all of them), in display order
const REJUDGE_COMPILE = [0, 1, 2, 3, 4, 5];
const REJUDGE_RESULT = [0, 1, 2, 3, 4, 7, 13, 14, 5, 6, 8, 9, 10, 12, 11];
const TASK_TYPES = ['传统', '提交答案', '交互', '通信', '通信（可执行）'];
const COMPARISON_MODES = ['逐行比较', '忽略多余空格', '外部工具 (diff)', '实数比较', '校验器', 'Testlib 校验器（旧）'];
const COMPILER_TYPES = ['编译型', '解释型（字节码）', '解释型'];
const EDIT_LIMIT = 100 * 1024;

// ------------------------------------------------------------------------------------------------
// State
// ------------------------------------------------------------------------------------------------
const S = {
  session: localStorage.getItem('lemonserver.session') || '',
  status: null,
  contest: null,
  settings: null,
  compilers: [],
  dataFiles: [],
  sel: { task: -1, testCase: -1, expanded: new Set() },
  resultSel: new Set(),
  resultSort: { key: 'total', direction: -1 },
  fs: { path: '', expanded: new Set(['']), cache: new Map(), selected: new Set() },
  judge: { timer: null, since: 0, log: [], status: null, dialog: null, contest: '' },
};

// ------------------------------------------------------------------------------------------------
// Theme (light / dark / follow system)
// ------------------------------------------------------------------------------------------------
const media = window.matchMedia('(prefers-color-scheme: dark)');
const themeMode = () => localStorage.getItem('lemonserver.theme') || 'auto';
const isDark = () => document.documentElement.dataset.theme === 'dark';
function applyTheme() {
  const mode = themeMode();
  document.documentElement.dataset.theme = mode === 'auto' ? (media.matches ? 'dark' : 'light') : mode;
}
media.addEventListener('change', () => { if (themeMode() === 'auto') { applyTheme(); if (S.session) route(); } });
applyTheme();
function setThemeMode(mode) {
  localStorage.setItem('lemonserver.theme', mode);
  applyTheme();
  for (const b of document.querySelectorAll('.theme-switch')) b.replaceChildren(...themeLabel(mode));
  // score colors are computed in JS, so redraw pages that show them
  if (S.status && $('.topbar')) route();
}
const THEME_LABELS = { auto: '跟随系统', light: '浅色', dark: '深色' };
// vector icons: the ◐ ☀ ☾ characters came from symbol fonts and looked rough at small sizes
const THEME_ICONS = {
  auto: '<circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" fill="currentColor"/>',
  light: '<circle cx="8" cy="8" r="3" fill="currentColor"/><g stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3.05 3.05l1.13 1.13M11.82 11.82l1.13 1.13M3.05 12.95l1.13-1.13M11.82 4.18l1.13-1.13"/></g>',
  dark: '<path d="M13.6 10.2A6 6 0 0 1 5.8 2.4a6 6 0 1 0 7.8 7.8z" fill="currentColor"/>',
};
const themeLabel = mode => {
  const box = document.createElement('span');
  box.innerHTML = `<svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${THEME_ICONS[mode]}</svg>`;
  return [box.firstChild, THEME_LABELS[mode]];
};
function themeButton() {
  return h('button', {
    class: 'theme-switch', title: '切换深浅色',
    onclick: () => setThemeMode({ auto: 'light', light: 'dark', dark: 'auto' }[themeMode()]),
  }, ...themeLabel(themeMode()));
}

// ------------------------------------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------------------------------------
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'disabled') el.disabled = !!v;
      else if (k === 'selected') el.selected = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (sel, root = document) => root.querySelector(sel);
const enc = encodeURIComponent;
const cpath = (name) => '/api/contests/' + enc(name || S.contest.name);
const publicPath = (name) => '/api/public/contests/' + enc(name || S.contest.name);
const isAdmin = () => !!S.status?.authenticated;
const fmtMem = (b) => (b < 0 ? '—' : (b / 1024 / 1024).toFixed(2) + ' MiB');
const fmtTime = (t) => (t < 0 ? '—' : t + ' ms');
const qs = (o) => '?' + Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => enc(k) + '=' + enc(v)).join('&');
const joinPath = (a, b) => (a ? a + '/' + b : b);
const parentPath = (p) => p.split('/').slice(0, -1).join('/');
const scoreText = value => Number.isFinite(value) ? Number(value.toPrecision(12)).toString() : '—';
const sortIcon = direction => h('span', { class: 'sort-icon' + (direction ? direction > 0 ? ' asc' : ' desc' : ''), 'aria-hidden': 'true' }, h('i', { class: 'up' }), h('i', { class: 'down' }));

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const publicResponses = new Map();
async function api(method, path, body, opt = {}) {
  const session = S.session;
  const headers = {};
  if (session) headers.Authorization = 'Bearer ' + session;
  const publicGet = method === 'GET' && path.startsWith('/api/public/') && !opt.blob;
  const previous = publicGet ? publicResponses.get(path) : null;
  if (previous) headers['If-None-Match'] = previous.etag;
  let payload;
  if (opt.raw !== undefined) {
    payload = opt.raw;
    headers['Content-Type'] = 'application/octet-stream';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = opt.onUploadProgress && opt.raw instanceof Blob
    ? await LemonUpload.request(path, { method, headers, body: payload, onProgress: opt.onUploadProgress })
    : await fetch(path, { method, headers, body: payload });
  const ctype = res.headers.get('Content-Type') || '';
  if (res.status === 304 && previous) return previous.data;
  if (!res.ok) {
    if (publicGet) publicResponses.delete(path);
    let msg = res.status + ' ' + res.statusText;
    if (ctype.includes('json')) {
      try {
        const j = await res.json();
        msg = j.busy ? '比赛正在评测或排队，不能修改' : (j.error || msg);
        if (j.archived || j.error === 'This contest is archived. Unarchive it before making changes.') msg = '比赛已存档，请先取消存档。';
        if (j.error === 'Contest is not public or does not exist') msg = '比赛未公开或不存在。';
        const badName = String(j.error || '').match(/(sourceFileName|inputFileName|outputFileName):/);
        if (badName) msg = ({ sourceFileName: '源程序名', inputFileName: '输入文件名', outputFileName: '输出文件名' })[badName[1]] + '须使用英文字母、数字、点、下划线或连字符，不能含路径或系统保留名。题目显示名仍可用中文。';
        if (j.error === 'Input and output file names must be different.') msg = '输入和输出文件名不能相同。';
      } catch (e) { /* ignore */ }
    }
    if (res.status === 401 && !opt.noLoginRedirect && S.session === session) {
      resetSession();
      route();
    }
    throw new ApiError(res.status, msg);
  }
  if (opt.blob) return res;
  if (ctype.includes('json')) {
    const data = await res.json(), etag = res.headers.get('ETag');
    if (publicGet && etag) {
      publicResponses.set(path, { data, etag });
      while (publicResponses.size > 64) publicResponses.delete(publicResponses.keys().next().value);
    }
    return data;
  }
  return res.text();
}

function toast(msg, type = '') {
  const root = $('#toast-root');
  while (root.childNodes.length >= 3) root.firstChild.remove();
  const t = h('div', { class: 'toast ' + type }, msg);
  root.appendChild(t);
  setTimeout(() => t.remove(), type === 'error' ? 5000 : 2200);
}
const fail = (e) => toast(e.message || String(e), 'error');

// onSaveKey(close): Ctrl+S while this is the topmost dialog.
function modal({ title, body, buttons = [], onClose, closable = true, wide, beforeClose, onSaveKey }) {
  const root = $('#modal-root');
  const previousFocus = document.activeElement;
  const back = h('div', { class: 'modal-back' });
  let closed = false;
  const saveKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || root.lastElementChild !== back) return;
    e.preventDefault(); e.stopImmediatePropagation();
    Promise.resolve(onSaveKey(close)).catch(fail);
  };
  if (onSaveKey) document.addEventListener('keydown', saveKey, true);
  const close = async (force) => {
    if (closed) return;
    if (!force && beforeClose && !(await beforeClose())) return;
    closed = true;
    document.removeEventListener('keydown', saveKey, true);
    back.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    if (onClose) onClose();
  };
  back._close = closable ? () => close() : null;
  const foot = h('div', { class: 'modal-foot' });
  for (const b of buttons) {
    foot.appendChild(h('button', {
      class: (b.primary ? 'primary ' : '') + (b.danger ? 'danger' : ''),
      onclick: async (ev) => {
        if (!b.onClick) return close();
        ev.currentTarget.disabled = true;
        const btn = ev.currentTarget;
        try {
          const r = await b.onClick(close);
          if (r !== false) close(true);
        } catch (e) { fail(e); } finally { btn.disabled = false; }
      },
    }, b.label));
  }
  const m = h('div', { class: 'modal', style: wide ? { width: wide } : null },
    h('div', { class: 'modal-head' }, title, closable ? h('button', { class: 'x', onclick: () => close(), title: '关闭' }, '✕') : null),
    h('div', { class: 'modal-body' }, body),
    buttons.length ? foot : null);
  back.appendChild(m);
  if (closable) back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  root.appendChild(back);
  const first = m.querySelector('.modal-body input:not([type=checkbox]):not([type=radio]),.modal-body textarea')
    || foot.querySelector('button.primary:not(:disabled)') || [...foot.querySelectorAll('button:not(:disabled)')].at(-1) || m.querySelector('button');
  if (first) first.focus({ preventScroll: true });
  return { close, el: m, foot };
}

function confirmDlg(text, okLabel = '确定', danger = true) {
  return new Promise((resolve) => {
    let result = false;
    modal({
      title: '确认', body: h('div', { style: { maxWidth: '440px', lineHeight: 1.6 } }, text),
      buttons: [{ label: '取消' }, { label: okLabel, primary: !danger, danger, onClick: () => { result = true; } }],
      onClose: () => resolve(result),
    });
  });
}

function promptDlg(title, value = '', placeholder = '') {
  return new Promise((resolve) => {
    let result = null;
    const input = h('input', { type: 'text', value, placeholder, style: { width: '360px' } });
    const m = modal({
      title, body: input,
      buttons: [{ label: '取消' }, { label: '确定', primary: true, onClick: () => { result = input.value; } }],
      onClose: () => resolve(result),
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { result = input.value; m.close(true); } });
  });
}

async function download(path, fallbackName, body) {
  try {
    const res = await api(body ? 'POST' : 'GET', path, body, { blob: true });
    const blob = await res.blob();
    let name = fallbackName;
    const m = /filename\*=UTF-8''([^;]+)/i.exec(res.headers.get('Content-Disposition') || '');
    if (m) name = decodeURIComponent(m[1]);
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  } catch (e) { fail(e); }
}

// Popup menu at (x, y). items: {label, kbd, count, onClick, disabled, danger} | 'sep' | {head}
function showMenu(x, y, items) {
  closeMenu();
  const menu = h('div', { class: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it === 'sep') { menu.appendChild(h('div', { class: 'msep' })); continue; }
    if (it.head) { menu.appendChild(h('div', { class: 'mhead' }, it.head)); continue; }
    menu.appendChild(h('div', {
      class: 'mi' + (it.disabled ? ' disabled' : '') + (it.danger ? ' danger' : ''),
      onclick: (e) => { e.stopPropagation(); if (it.disabled) return; closeMenu(); it.onClick(); },
    }, it.label, it.kbd ? h('span', { class: 'kbd' }, it.kbd) : null, it.count !== undefined ? h('span', { class: 'count' }, it.count) : null));
  }
  openPopup(menu, x, y);
}
// Show a popup element at (x, y); it closes on an outside click, Esc or when the window loses focus.
function openPopup(menu, x, y) {
  closeMenu();
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(x, window.innerWidth - r.width - 6)) + 'px';
  menu.style.top = Math.max(6, Math.min(y, window.innerHeight - r.height - 6)) + 'px';
  S.menu = menu;
  // Menus open from click/contextmenu, after the opening mousedown's capture phase.
  // Bind now so a fast click/drag outside cannot pass through a still-open menu.
  document.addEventListener('mousedown', menuOutside, true);
  window.addEventListener('blur', closeMenu);
}
function menuOutside(e) { if (S.menu && !S.menu.contains(e.target)) closeMenu(); }
function closeMenu() {
  if (S.menu) S.menu.remove();
  S.menu = null;
  document.removeEventListener('mousedown', menuOutside, true);
  window.removeEventListener('blur', closeMenu);
}
const menuBelow = (el, items) => { const r = el.getBoundingClientRect(); showMenu(r.left, r.bottom + 4, items); };
const popupBelow = (el, popup) => { const r = el.getBoundingClientRect(); openPopup(popup, r.left, r.bottom + 4); };
const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function lessFileName(a, b) { return a.length !== b.length ? a.length - b.length : a.localeCompare(b); }

function formatSize(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
  return (n / 1024 / 1024).toFixed(2) + ' MiB';
}

// One row of a grouped form: the label, then the control with an optional hint below it.
const field = (label, input, hint) => [h('label', null, label), h('div', { class: 'field' }, input, hint ? h('div', { class: 'hint' }, hint) : null)];

// ---------- colors: port of ColorTheme::getColorPer / getColorGrand ----------
function makePer(p, l, r, bound, distanRate = 1, resComp = 0) {
  const distan = distanRate * (r - l) / bound / 110;
  let res = (resComp + l) / bound + 100 * p * distan;
  if (p > 0) res += distan * 5;
  if (p >= 1 - 1e-12) res += distan * 5;
  while (res < -1e-12) res += 1;
  while (res > 1 + 1e-12) res -= 1;
  return Math.max(0, Math.min(res, 1));
}
function theme() {
  const t = (S.settings && S.settings.colorTheme && S.settings.colorTheme.mx) ? S.settings.colorTheme : {
    mx: [120, 28.9, 64.7], mi: [120, 28.9, 100], nf: [0, 0, 75], ce: [320, 60, 75], grandComp: [0, 1.1, 0], grandRate: [1, 1, 64.7 / 55],
  };
  if (!isDark()) return t;
  // Like ColorTheme::invertLightness() (used by the desktop ResultViewer in dark mode),
  // but compressed into a mid range so low scores don't turn pitch black.
  const inv = (a) => [a[0], a[1], 22 + (100 - a[2]) * 0.55];
  return { ...t, mx: inv(t.mx), mi: inv(t.mi), nf: inv(t.nf), ce: inv(t.ce) };
}
function colorPer(score, full) {
  const t = theme();
  let p = full > 0 ? score / full : 0;
  if (!isFinite(p)) p = 0;
  return `hsl(${makePer(p, t.mi[0], t.mx[0], 360) * 360},${makePer(p, t.mi[1], t.mx[1], 100) * 100}%,${makePer(p, t.mi[2], t.mx[2], 100) * 100}%)`;
}
function colorGrand(score, full) {
  const t = theme();
  let p = full > 0 ? score / full : 0;
  if (!isFinite(p)) p = 0;
  return `hsl(${makePer(p, t.mi[0], t.mx[0], 360, t.grandRate[0], t.grandComp[0]) * 360},${makePer(p, t.mi[1], t.mx[1], 100, t.grandRate[1], t.grandComp[1]) * 100}%,${makePer(p, t.mi[2], t.mx[2], 100, t.grandRate[2], t.grandComp[2]) * 100}%)`;
}
const hslOf = (a) => `hsl(${a[0]},${a[1]}%,${a[2]}%)`;
const resultTag = (state) => {
  const [txt, fg, bg] = RESULT[state] || ['?', '#1c1c1e', '#ddd'];
  return h('span', { class: 'tag', style: { color: fg, background: bg } }, txt);
};

// ------------------------------------------------------------------------------------------------
// Boot / routing
// ------------------------------------------------------------------------------------------------
async function boot() {
  const session = S.session;
  try {
    const status = await api('GET', '/api/auth/status', undefined, { noLoginRedirect: true });
    if (S.session !== session) return;
    S.status = status;
  } catch (e) {
    document.body.textContent = '无法连接服务器：' + e.message;
    return;
  }
  if (!isAdmin()) resetSession();
  if (isAdmin() && S.status.setupRequired) return renderSetup();
  route();
  S.statusTimer ||= setInterval(() => { if (isAdmin() && S.session && !S.judge.timer && !document.hidden) checkJudgeStatus(); }, 5000);
}

window.addEventListener('hashchange', () => {
  for (const m of [...document.querySelectorAll('#modal-root > .modal-back')]) if (m._close) m._close();
  route();
});
window.addEventListener('beforeunload', (event) => {
  if (LemonAutosave.pending) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (S.menu) { closeMenu(); return; }
  const all = document.querySelectorAll('#modal-root > .modal-back');
  const top = all[all.length - 1];
  if (top && top._close) top._close();
});

async function go(hash) {
  try {
    await LemonAutosave.flushAll();
    if (hash === '#/login') rememberLoginReturn(location.hash);
    if (location.hash === hash) route(); else location.hash = hash;
  } catch (error) { fail(error); }
}

async function route() {
  try { await LemonAutosave.flushAll(); } catch (error) { fail(error); return; }
  stopPublicPolling();
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  S.section = ['settings', 'api', 'archives'].includes(parts[0]) ? parts[0] : 'contests';
  try {
    if (parts[0] === 'login') return renderLogin();
    if (!isAdmin()) {
      if (parts[0] === 'contest' && parts[1]) return await renderPublicContest(parts[1]);
      if (parts[0] === 'settings' || parts[0] === 'api') return renderLogin();
      return await renderContestList(parts[0] === 'archives');
    }
    if (!S.settings) await loadSettings();
    if (!isAdmin()) return route();
    if (parts[0] === 'contest' && parts[1]) return await renderContest(parts[1], parts[2] || 'tasks');
    if (parts[0] === 'settings') return await renderSettings(parts[1] || 'general');
    if (parts[0] === 'api') return renderApiDoc();
    return await renderContestList(parts[0] === 'archives');
  } catch (e) {
    if (e.status !== 401) {
      fail(e);
      if (parts[0] === 'contest') { S.contest = null; $('#app').replaceChildren(); go('#/contests'); }
    }
  }
}

async function loadSettings() {
  const session = S.session;
  const data = await Promise.all([api('GET', '/api/settings'), api('GET', '/api/compilers')]);
  if (isAdmin() && S.session === session) [S.settings, S.compilers] = data;
}

function shell(content, title) {
  const app = $('#app');
  app.innerHTML = '';
  app.appendChild(h('div', { class: 'topbar' },
    h('div', { class: 'brand', onclick: () => go('#/contests') }, h('img', { src: 'logo.png', alt: '' }), 'LemonServer'),
    title ? h('div', { class: 'title' }, title) : null,
    h('div', { class: 'spacer' }),
    isAdmin() ? h('span', { class: 'judging-badge hidden', id: 'judge-badge', onclick: () => openJudgeDialog() }) : null,
    [['contests', '比赛', '#/contests'], ['archives', '存档', '#/archives'], ...(isAdmin() ? [['settings', '设置', '#/settings/general'], ['api', 'API', '#/api']] : [])].map(([k, label, hash]) =>
      h('button', { class: S.section === k ? 'active' : '', onclick: () => go(hash) }, label)),
    themeButton(),
    h('button', { onclick: () => isAdmin() ? logout() : go('#/login') }, isAdmin() ? '退出' : '登录')));
  app.appendChild(h('div', { class: 'main' }, content));
  updateJudgeBadge();
}

async function logout() {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  try { await api('POST', '/api/auth/logout'); } catch (e) { /* ignore */ }
  resetSession();
  if (location.hash.startsWith('#/login')) location.hash = '#/contests'; else route();
}

function resetSession() {
  publicResponses.clear();
  const previous = S.session;
  S.session = '';
  if (localStorage.getItem('lemonserver.session') === previous) localStorage.removeItem('lemonserver.session');
  S.status = { version: S.status?.version, authenticated: false, session: false, role: 'guest' };
  S.settings = null; S.compilers = []; S.contest = null; S.fsView = null; S.pageKeys = null;
  S.dataFiles = []; $('#datafiles')?.remove();
  S.fs = { path: '', expanded: new Set(['']), cache: new Map(), selected: new Set() };
  S.resultSel.clear(); S.resultRows = null; S.judgeTasks = null;
  S.publicProgress = null;
  stopJudgePolling(); stopPublicPolling();
  S.judge.status = null; S.judge.log = []; S.judge.since = 0; S.judge.contest = ''; S.judge.panelOpen = false;
  $('#modal-root').replaceChildren();
  $('#app').replaceChildren();
}

// ------------------------------------------------------------------------------------------------
// Login & first time setup
// ------------------------------------------------------------------------------------------------
function renderLogin() {
  if (!location.hash.startsWith('#/login')) rememberLoginReturn(location.hash);
  stopJudgePolling();
  stopPublicPolling();
  $('#modal-root').innerHTML = '';
  const app = $('#app');
  app.innerHTML = '';
  const input = h('input', { type: 'password', placeholder: '访问令牌', autocomplete: 'current-password' });
  const err = h('div', { class: 'error-text' });
  const submit = async () => {
    err.textContent = '';
    try {
      const r = await api('POST', '/api/auth/login', { token: input.value }, { noLoginRedirect: true });
      S.session = r.session;
      localStorage.setItem('lemonserver.session', r.session);
      S.settings = null;
      if (r.tokenIsDefault) toast('仍是默认令牌，请在设置中修改');
      S.status = { ...S.status, authenticated: true, role: 'admin', setupRequired: r.setupRequired };
      stopPublicPolling();
      if (!r.setupRequired) history.replaceState(null, '', loginReturn(true));
      boot();
    } catch (e) { err.textContent = e.message; input.select(); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  app.appendChild(h('div', { class: 'login-wrap' }, h('div', { class: 'login-box' },
    h('img', { src: 'logo.png', alt: '' }),
    h('h2', null, 'LemonServer'),
    h('div', { class: 'login-fields' }, input, err,
      h('button', { class: 'primary', onclick: submit }, '登录'), themeButton()),
    h('a', { class: 'login-back', href: /^#\/(contests|archives|contest\/)/.test(loginReturn()) ? loginReturn() : '#/contests' }, '返回比赛'))));
  input.focus();
}

async function renderSetup() {
  const app = $('#app');
  app.innerHTML = '';
  const setup = await api('GET', '/api/setup');
  const root = h('input', { type: 'text', value: setup.contestRoot || setup.suggestedRoot, style: { maxWidth: 'none' } });
  const t1 = h('input', { type: 'password', placeholder: '留空则不修改' });
  const t2 = h('input', { type: 'password' });
  const err = h('div', { class: 'error-text' });
  const submit = async () => {
    err.textContent = '';
    if (t1.value && t1.value !== t2.value) { err.textContent = '两次输入的令牌不一致'; return; }
    try {
      await api('PUT', '/api/setup', { contestRoot: root.value.trim() });
      if (t1.value) {
        const r = await api('PUT', '/api/auth/token', { currentToken: '123456', newToken: t1.value });
        S.session = r.session;
        localStorage.setItem('lemonserver.session', r.session);
      }
      S.status.setupRequired = false;
      go(loginReturn(true));
    } catch (e) { err.textContent = e.message; }
  };
  app.appendChild(h('div', { class: 'login-wrap' }, h('div', { class: 'card', style: { width: '600px', padding: '26px 28px' } },
    h('h2', null, '首次使用'),
    h('p', { class: 'muted', style: { marginTop: 0 } }, '新建的比赛会保存在默认比赛位置下的同名文件夹中。'),
    h('div', { class: 'form-grid', style: { gridTemplateColumns: '110px 1fr' } },
      field('默认比赛位置', root, '服务器上的绝对路径'),
      field('新访问令牌', t1),
      field('确认令牌', t2)),
    err,
    h('div', { class: 'row', style: { marginTop: '18px' } }, h('button', { class: 'primary right', onclick: submit }, '完成')))));
}

// ------------------------------------------------------------------------------------------------
// Contest list
// ------------------------------------------------------------------------------------------------
async function renderContestList(archived = false) {
  const admin = isAdmin(), generation = publicGeneration;
  const data = await api('GET', admin ? '/api/contests' : '/api/public/contests' + qs({ archived: archived ? 1 : 0 }));
  if (admin !== isAdmin() || generation !== publicGeneration) return;
  const contests = data.contests.filter(contest => !!contest.archived === archived);
  const name = h('input', { type: 'text', placeholder: '比赛名', style: { width: '320px' } });
  const create = async () => {
    const n = name.value.trim();
    if (!n) return name.focus();
    try {
      await api('POST', '/api/contests', { name: n });
      go('#/contest/' + enc(n) + '/tasks');
    } catch (e) { fail(e); }
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
  const destination = c => '#/contest/' + enc(c.name) + (admin && !c.archived ? '/tasks' : '/results');
  if (contestPick.archived !== archived) contestPick = { archived, names: new Set(), anchor: null };
  const picked = contestPick.names, order = contests.map(c => c.name);
  for (const n of [...picked]) if (!order.includes(n)) picked.delete(n);
  const pick = (n, shift) => {
    const on = !picked.has(n), from = order.indexOf(contestPick.anchor), to = order.indexOf(n);
    const range = shift && from >= 0 ? order.slice(Math.min(from, to), Math.max(from, to) + 1) : [n];
    for (const x of range) if (on) picked.add(x); else picked.delete(x);
    contestPick.anchor = n;
    drawBulk();
  };
  const bulk = h('div', { class: 'bulk-bar' });
  const drawBulk = () => {
    for (const item of document.querySelectorAll('.list-item[data-contest]')) {
      const on = picked.has(item.dataset.contest);
      item.classList.toggle('picked', on);
      const box = item.querySelector('input[data-pick]'); if (box) box.checked = on;
    }
    const all = h('input', { type: 'checkbox', 'data-pick-all': true, 'aria-label': '全选', checked: picked.size === order.length && order.length > 0,
      onclick: () => { if (picked.size) picked.clear(); else order.forEach(n => picked.add(n)); contestPick.anchor = null; drawBulk(); } });
    all.indeterminate = picked.size > 0 && picked.size < order.length;
    const names = order.filter(n => picked.has(n));
    bulk.replaceChildren(...[all, h('span', { class: picked.size ? '' : 'muted' }, picked.size ? `已选 ${picked.size} 场` : `全选 ${order.length} 场`),
      picked.size ? h('span', { class: 'muted small-text' }, 'Shift 连选') : null, h('div', { class: 'grow' }),
      ...(picked.size ? [
        h('button', { class: 'small', 'data-bulk': 'public', onclick: () => bulkContests(names, 'public') }, '公开'),
        h('button', { class: 'small', 'data-bulk': 'private', onclick: () => bulkContests(names, 'private') }, '取消公开'),
        archived ? h('button', { class: 'small', 'data-bulk': 'unarchive', onclick: () => bulkContests(names, 'unarchive') }, '取消存档')
          : h('button', { class: 'small', 'data-bulk': 'archive', onclick: () => bulkContests(names, 'archive') }, '存档'),
        h('button', { class: 'small plain', onclick: () => { picked.clear(); drawBulk(); } }, '取消选择')] : [])].filter(Boolean));
  };
  const items = contests.map((c) => h('div', { class: 'list-item', 'data-contest': c.name },
    admin ? h('input', { type: 'checkbox', 'data-pick': c.name, 'aria-label': '选择 ' + c.name, checked: picked.has(c.name),
      onmousedown: e => { if (e.shiftKey) e.preventDefault(); }, onclick: e => pick(c.name, e.shiftKey) }) : null,
    h('div', { class: 'grow', style: { cursor: 'pointer' }, onmousedown: e => { if (admin && e.shiftKey) e.preventDefault(); }, onclick: e => admin && (picked.size || e.shiftKey || e.ctrlKey || e.metaKey) ? pick(c.name, e.shiftKey) : go(destination(c)) },
      h('div', { class: 'title' }, c.title || c.name,
        admin ? h('span', { class: 'muted small-text', style: { marginLeft: '8px' } }, c.public ? '公开' : '未公开') : null,
        c.judging ? h('span', { class: 'pill', style: { marginLeft: '8px' } }, '评测中') : c.queuedJobs ? h('span', { class: 'pill', style: { marginLeft: '8px' } }, '排队中') : null),
      h('div', { class: 'muted small-text' }, [c.title && c.title !== c.name ? c.name : null, `${c.tasks ?? '-'} 题`, `${c.contestants ?? '-'} 名选手`, c.modified].filter(Boolean).join(' · '))),
    h('button', { class: 'primary', onclick: () => go(destination(c)) }, '打开'),
    admin && archived ? h('button', { 'data-unarchive': c.name, onclick: () => changeArchive(c.name, false) }, '取消存档') : null,
    admin ? h('button', { 'data-public': c.name, onclick: () => changePublic(c.name, !c.public) }, c.public ? '取消公开' : '公开') : null,
    admin && !archived ? h('button', { disabled: c.busy, onclick: () => changeArchive(c.name, true) }, '存档') : null,
    admin ? h('button', { 'data-clone': c.name, onclick: () => cloneContestDlg(c) }, '克隆') : null,
    admin && !archived ? h('button', {
      class: 'danger', onclick: async () => {
        if (!await confirmDlg(`删除比赛“${c.name}”及其全部文件？无法恢复。`, '删除')) return;
        try { await api('DELETE', cpath(c.name)); route(); } catch (e) { fail(e); }
      },
    }, '删除') : null));
  const importCard = h('div', { class: 'card' },
    h('h2', null, '导入比赛'),
    h('div', { class: 'row' },
      h('button', { onclick: () => pickContestUpload({ accept: '.zip' }, (fs) => fs.length && importContestZip(fs[0])) }, '上传 zip'),
      h('button', { onclick: () => pickContestUpload({ webkitdirectory: true, multiple: true }, (fs) => fs.length && importContestFolder(fs.map((f) => ({ file: f, rel: f.webkitRelativePath || f.name })))) }, '上传文件夹'),
      h('span', { class: 'hint' }, '含 .cdf 的比赛文件夹或 zip，可直接拖到这里')));
  importCard.addEventListener('dragover', (e) => { e.preventDefault(); importCard.style.boxShadow = '0 0 0 2px var(--blue)'; });
  importCard.addEventListener('dragleave', () => { importCard.style.boxShadow = ''; });
  importCard.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();
    importCard.style.boxShadow = '';
    try {
      const items = await collectDroppedFiles(e);
      if (items.length === 1 && /\.zip$/i.test(items[0].file.name)) importContestZip(items[0].file);
      else if (items.length) importContestFolder(items);
    } catch (error) { fail(error); }
  });
  shell(h('div', { class: 'page' }, h('div', { class: 'narrow' },
    admin && !archived ? h('div', { class: 'card' },
      h('h2', null, '新建比赛'),
      h('div', { class: 'row' }, name, h('button', { class: 'primary', onclick: create }, '新建')),
      h('div', { class: 'hint', style: { marginTop: '8px' } }, '保存在 ', h('code', null, data.contestRoot), ' · ', h('a', { href: '#/settings/folder' }, '更改'))) : null,
    admin && !archived ? importCard : null,
    h('div', { class: 'card' },
      h('h2', null, archived ? '已存档比赛' : admin ? '当前比赛' : '公开比赛'),
      admin && contests.length ? bulk : null,
      contests.length ? items : h('div', { class: 'empty' }, archived ? '暂无存档比赛' : admin ? '暂无比赛' : '暂无公开比赛')))));
  if (admin && contests.length) drawBulk();
  if (admin && !archived) {
    const page = document.querySelector('#app .page');
    const acceptFiles = async event => {
      event.preventDefault();
      try {
        const items = await collectDroppedFiles(event);
        if (items.length === 1 && /\.zip$/i.test(items[0].file.name)) importContestZip(items[0].file);
        else if (items.length) importContestFolder(items);
      } catch (error) { fail(error); }
    };
    page.addEventListener('dragover', event => { if ([...event.dataTransfer.types].includes('Files')) event.preventDefault(); });
    page.addEventListener('drop', acceptFiles);
    page.addEventListener('paste', event => {
      const clipboard = event.clipboardData;
      if (!typing(event) && !$('#modal-root').childElementCount && (clipboard?.files.length || [...(clipboard?.items || [])].some(item => item.kind === 'file')))
        acceptFiles({ preventDefault: () => event.preventDefault(), dataTransfer: clipboard });
    });
  }
  if (admin && !archived) name.focus();
  if (admin) checkJudgeStatus();
}

function rememberLoginReturn(hash) {
  if (typeof hash === 'string' && hash.startsWith('#/') && !hash.startsWith('#/login') && hash.length <= 2048) sessionStorage.setItem('lemonserver.loginReturn', hash);
}
function loginReturn(remove = false) {
  const value = sessionStorage.getItem('lemonserver.loginReturn');
  if (remove) sessionStorage.removeItem('lemonserver.loginReturn');
  return typeof value === 'string' && value.startsWith('#/') && !value.startsWith('#/login') ? value : '#/contests';
}

// Re-render the page after an action without jumping back to the top: the scroll positions of the
// page's scrolling areas are restored (matched by their order on the page).
const SCROLL_AREAS = '#app :is(.page, .editor, .results-wrap, .tree-list, .fs-tree, .fs-list)';
async function routeKeepingScroll() {
  const saved = [...document.querySelectorAll(SCROLL_AREAS)].map(el => ({ cls: el.className, top: el.scrollTop, left: el.scrollLeft }));
  const hash = location.hash;
  await route();
  if (location.hash !== hash) return;
  const restore = () => {
    const now = [...document.querySelectorAll(SCROLL_AREAS)];
    saved.forEach((s, i) => { if (now[i] && now[i].className === s.cls) { now[i].scrollTop = s.top; now[i].scrollLeft = s.left; } });
  };
  restore();
  requestAnimationFrame(restore); // content laid out after an asynchronous render
}

async function changePublic(name, visible, refresh = true) {
  try { await LemonAutosave.flushAll(); } catch (error) { fail(error); return false; }
  if (visible && !await confirmDlg('公开比赛的成绩和评测详情？源代码不会公开。', '公开', false)) return false;
  try {
    const contest = await api('PUT', cpath(name), { public: visible });
    if (S.contest?.name === name) Object.assign(S.contest, contest);
    if (refresh) await routeKeepingScroll();
    return true;
  } catch (error) { fail(error); return false; }
}

// contests selected on the list page (current or archived contests), kept while that page re-renders
let contestPick = { archived: null, names: new Set(), anchor: null };

// Publish, unpublish, archive or unarchive several contests one after another. A contest that
// fails (e.g. one being judged cannot be archived) is reported and stays selected; the others change.
async function bulkContests(names, action) {
  try { await LemonAutosave.flushAll(); } catch (error) { fail(error); return; }
  const text = {
    public: [`公开 ${names.length} 场比赛的成绩和评测详情？源代码不会公开。`, '公开'],
    private: [`取消公开 ${names.length} 场比赛？`, '取消公开'],
    archive: [`存档 ${names.length} 场比赛？存档后只能查看，不能修改或评测；以后可取消存档。`, '存档'],
    unarchive: [`取消存档 ${names.length} 场比赛？之后可继续修改和评测。`, '取消存档'],
  }[action];
  if (!await confirmDlg(text[0], text[1], false)) return;
  const failed = [];
  for (const name of names) {
    try {
      const contest = action === 'public' || action === 'private' ? await api('PUT', cpath(name), { public: action === 'public' })
        : await api(action === 'archive' ? 'POST' : 'DELETE', cpath(name) + '/archive?summary=1');
      if (S.contest?.name === name) S.contest = action === 'public' || action === 'private' ? Object.assign(S.contest, contest) : contest;
      contestPick.names.delete(name);
    } catch (error) { failed.push(`${name}：${error.message}`); }
  }
  if (failed.length) toast(`${names.length - failed.length} 场已${text[1]}，${failed.length} 场失败：${failed.join('；')}`, 'error');
  else toast(`已${text[1]} ${names.length} 场比赛`);
  await routeKeepingScroll();
}

async function changeArchive(name, archived) {
  try { await LemonAutosave.flushAll(); } catch (error) { fail(error); return; }
  if (!await confirmDlg(archived ? '存档后只能查看，不能修改或评测；以后可取消存档。' : '取消存档后可继续修改和评测。', archived ? '存档' : '取消存档', false)) return;
  try {
    const contest = await api(archived ? 'POST' : 'DELETE', cpath(name) + '/archive?summary=1');
    if (S.contest?.name === name) S.contest = contest;
    await routeKeepingScroll();
  } catch (error) { fail(error); }
}

let publicGeneration = 0;
function stopPublicPolling() {
  if (S.publicTimer) clearInterval(S.publicTimer);
  S.publicTimer = null; publicGeneration++;
}

function renderPublicStatus() {
  const node = $('#public-status'), c = S.contest;
  if (!node || !c) return;
  const status = c.status || {}, percent = status.progressMaximum > 0 ? Math.min(100, status.progress / status.progressMaximum * 100).toFixed(0) + '%' : '';
  node.textContent = c.archived ? '已存档' : c.judging ? '评测中 ' + percent : c.busy ? '排队中' : '未在评测';
}

async function renderPublicContest(name) {
  const generation = publicGeneration;
  const contest = await api('GET', publicPath(name));
  if (generation !== publicGeneration || isAdmin()) return;
  history.replaceState(null, '', '#/contest/' + enc(name) + '/results');
  if (S.contest?.name !== name) { S.resultSort = { key: 'total', direction: -1 }; S.resultRows = null; S.resultSel.clear(); }
  S.contest = contest; S.fsView = null; S.pageKeys = null;
  if (S.publicProgress?.name !== name) S.publicProgress = { name, open: false, events: [], last: 0, started: '', status: null, loading: false };
  const page = h('div', { class: 'tabpage' });
  shell(h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } },
    h('div', { class: 'subbar' }, h('span', null, '比赛结果'), h('span', { class: 'pill', id: 'public-status' }),
      h('button', { class: 'small right', 'data-public-progress': true, onclick: () => { S.publicProgress.open = !S.publicProgress.open; renderPublicProgress(); if (S.publicProgress.open) refreshPublicProgress(generation); } }, '评测进度')),
    h('div', { class: 'contest-body' }, page, h('div', { id: 'public-progress-slot', style: { display: 'contents' } }))), contest.title);
  renderPublicStatus(); renderResultsTab(page);
  renderPublicProgress();
  if (S.publicProgress.open) refreshPublicProgress(generation);
  let refreshing = false;
  S.publicTimer = setInterval(async () => {
    if (refreshing || document.hidden || isAdmin() || generation !== publicGeneration) return;
    refreshing = true;
    try {
      const value = await api('GET', publicPath(name));
      if (generation !== publicGeneration || isAdmin()) return;
      if (S.contest !== value) {
        S.contest = value; renderPublicStatus(); rerenderResults();
      }
      if (S.publicProgress?.open) refreshPublicProgress(generation);
    } catch (error) {
      if (generation !== publicGeneration || isAdmin()) return;
      stopPublicPolling(); S.contest = null; $('#modal-root').replaceChildren(); $('#app').replaceChildren(); fail(error); go('#/contests');
    } finally { refreshing = false; }
  }, 1500);
}

async function refreshPublicProgress(generation) {
  const progress = S.publicProgress;
  if (!progress?.open || progress.loading || isAdmin()) return;
  progress.loading = true;
  try {
    let status = await api('GET', publicPath(progress.name) + '/judge/status' + qs({ since: progress.last }));
    if (generation !== publicGeneration || isAdmin() || S.publicProgress !== progress) return;
    if (progress.status === status) return;
    if (status.started && status.started !== progress.started) {
      const previous = progress.started;
      progress.events = []; progress.last = 0; progress.started = status.started;
      if (previous) status = await api('GET', publicPath(progress.name) + '/judge/status?since=0');
    }
    if (generation !== publicGeneration || isAdmin() || S.publicProgress !== progress) return;
    for (const event of status.events || []) if (event.id > progress.last) progress.events.push(event);
    progress.events = progress.events.slice(-1000);
    progress.last = Math.max(progress.last, status.lastEventId || 0); progress.status = status;
    renderPublicProgress();
  } catch (error) { if (generation === publicGeneration) fail(error); }
  finally { progress.loading = false; }
}

function renderPublicProgress() {
  const slot = $('#public-progress-slot'), progress = S.publicProgress;
  if (!slot) return;
  const previous = slot.querySelector('.judge-log'), top = previous?.scrollTop || 0;
  const atBottom = !previous || previous.scrollHeight - previous.clientHeight - top < 30;
  slot.replaceChildren();
  if (!progress?.open) return;
  const status = progress.status || {}, percent = status.progressMaximum > 0 ? Math.min(100, status.progress / status.progressMaximum * 100) : 0;
  const log = h('div', { class: 'judge-log', id: 'public-progress-log' }, progress.events.length ? progress.events.map(judgeLine) : h('div', { class: 'empty' }, '暂无评测记录'));
  slot.appendChild(h('aside', { class: 'judge-panel public-progress' },
    h('div', { class: 'jp-head' }, h('b', null, '评测进度'), h('button', { class: 'x', title: '关闭', onclick: () => { progress.open = false; renderPublicProgress(); } }, '×')),
    h('div', { class: 'jp-progress' }, h('div', { class: 'jp-progress-label' }, `${status.tasksDone || 0} / ${status.tasksTotal || 0}`, percent.toFixed(1) + '%'), h('div', { class: 'progress' }, h('div', { style: { width: percent + '%' } }))), log));
  log.scrollTop = atBottom ? log.scrollHeight : top;
}

// Copy a contest: tasks and data; optionally also the contestants' programs and results.
function cloneContestDlg(c) {
  const name = h('input', { type: 'text', value: c.name + ' 副本', style: { width: '320px' } });
  const subs = h('input', { type: 'checkbox' });
  const submit = async () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return false; }
    await api('POST', cpath(c.name) + '/clone', { name: n, withSubmissions: subs.checked });
    toast('已克隆为 ' + n);
    go('#/contest/' + enc(n) + '/tasks');
  };
  const dlg = modal({
    title: `克隆“${c.title || c.name}”`,
    body: h('div', { class: 'form-grid', style: { gridTemplateColumns: '80px 1fr' } },
      field('新比赛名', name),
      h('span'), h('label', { class: 'inline' }, subs, '同时复制选手程序和成绩')),
    buttons: [{ label: '取消' }, { label: '克隆', primary: true, onClick: submit }],
  });
  name.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    try { if (await submit() !== false) dlg.close(true); } catch (err) { fail(err); }
  });
  setTimeout(() => name.select(), 40);
}

function pickContestUpload(attrs, cb) {
  const inp = h('input', { type: 'file', ...attrs, style: { display: 'none' } });
  inp.addEventListener('change', () => { cb([...inp.files]); inp.remove(); });
  document.body.appendChild(inp);
  inp.click();
}

// Collect dropped files and folders as [{file, rel}]
async function collectDroppedFiles(e) {
  return LemonUpload.collectFiles(e.dataTransfer);
}

// Ask for the contest name (and whether to overwrite) before importing
function importOptions(defaultName) {
  return new Promise((resolve) => {
    let result = null;
    const name = h('input', { type: 'text', value: defaultName, style: { width: '320px' } });
    const over = h('input', { type: 'checkbox' });
    modal({
      title: '导入比赛',
      body: h('div', { class: 'form-grid', style: { gridTemplateColumns: '80px 1fr' } },
        field('比赛名', name, '保存为默认比赛位置下的同名文件夹'),
        field('', h('label', { class: 'inline' }, over, '同名比赛已存在时覆盖'))),
      buttons: [{ label: '取消' }, { label: '导入', primary: true, onClick: () => { result = { name: name.value.trim(), overwrite: over.checked }; } }],
      onClose: () => resolve(result),
    });
  });
}

async function finishImport(r) {
  toast(`已导入比赛 ${r.name}`);
  go('#/contest/' + enc(r.name) + '/tasks');
}

async function importContestZip(file) {
  const opt = await importOptions(file.name.replace(/\.zip$/i, ''));
  if (!opt) return;
  const bar = h('div', { style: { width: '0%' } }), label = h('div', { class: 'progress-label' }, '准备上传…');
  const dlg = modal({ title: '上传比赛', body: h('div', { style: { width: 'min(400px, 80vw)' } }, h('div', { class: 'progress' }, bar), label), closable: false });
  try {
    const r = await api('POST', '/api/import-contest' + qs({ name: opt.name, overwrite: opt.overwrite ? 1 : 0 }), undefined, { raw: file,
      onUploadProgress: (sent, total) => { bar.style.width = (total ? sent / total * 100 : 0) + '%'; label.textContent = sent === total ? '正在导入…' : `${formatSize(sent)} / ${formatSize(total)}`; } });
    dlg.close(true);
    finishImport(r);
  } catch (e) { dlg.close(true); fail(e); }
}

async function importContestFolder(items) {
  // a picked/dropped folder arrives as "<folder>/<path>"; the folder name is the default contest name
  const tops = new Set(items.map((it) => it.rel.split('/')[0]));
  const single = tops.size === 1 && items.every((it) => it.rel.includes('/'));
  const top = single ? [...tops][0] : '';
  if (!items.some((it) => /\.cdf$/i.test(it.rel))) return toast('文件夹中没有 .cdf 文件', 'error');
  const opt = await importOptions(top || (items.find((it) => /\.cdf$/i.test(it.rel)).rel.split('/').pop().replace(/\.cdf$/i, '')));
  if (!opt) return;
  const id = 'web-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const label = h('div', { class: 'progress-label' });
  const bar = h('div', { style: { width: '0%' } });
  const dlg = modal({ title: '正在上传比赛…', body: h('div', { style: { width: 'min(420px, 80vw)' } }, h('div', { class: 'progress' }, bar), label), closable: false });
  try {
    let n = 0, sent = 0;
    const total = items.reduce((sum, item) => sum + item.file.size, 0);
    for (const it of items) {
      const rel = single ? it.rel.slice(top.length + 1) : it.rel;
      label.textContent = `${n + 1} / ${items.length} · ${rel}`;
      await api('PUT', '/api/import-contest/file' + qs({ id, path: rel }), undefined, { raw: it.file, onUploadProgress: loaded => {
        bar.style.width = (total ? (sent + loaded) / total * 100 : n / items.length * 100) + '%';
        label.textContent = `${n + 1} / ${items.length} · ${rel} · ${formatSize(sent + loaded)} / ${formatSize(total)}`;
      } });
      sent += it.file.size; n++;
    }
    label.textContent = '正在导入…';
    const r = await api('POST', '/api/import-contest/finish' + qs({ id, name: opt.name, overwrite: opt.overwrite ? 1 : 0 }));
    dlg.close(true);
    finishImport(r);
  } catch (e) {
    dlg.close(true);
    fail(e);
    api('DELETE', '/api/import-contest' + qs({ id })).catch(() => {});
  }
}

// ------------------------------------------------------------------------------------------------
// Contest page
// ------------------------------------------------------------------------------------------------
async function reloadContest() {
  const name = S.contest?.name, session = S.session;
  if (!name || !isAdmin()) return S.contest;
  const contest = await api('GET', cpath(name));
  if (!isAdmin() || S.session !== session || S.contest?.name !== name) return S.contest;
  S.contest = contest;
  return S.contest;
}

async function loadDataFiles() {
  const name = S.contest.name, session = S.session;
  try {
    const r = await api('GET', cpath(name) + '/files' + qs({ root: 'data', recursive: 1 }));
    if (!isAdmin() || S.session !== session || S.contest?.name !== name) return;
    S.dataFiles = r.entries.map((e) => e.path).sort(lessFileName);
  } catch (e) { if (!isAdmin() || S.session !== session) return; S.dataFiles = []; }
  let dl = $('#datafiles');
  if (!dl) { dl = h('datalist', { id: 'datafiles' }); document.body.appendChild(dl); }
  dl.innerHTML = '';
  for (const f of S.dataFiles) dl.appendChild(h('option', { value: f }));
}

async function renderContest(name, tab) {
  const generation = publicGeneration;
  const prev = S.contest && S.contest.name;
  const loaded = await api('GET', cpath(name));
  if (!isAdmin() || generation !== publicGeneration) return;
  S.contest = loaded;
  if (loaded.archived) S.section = 'archives';
  if (prev !== name) {
    S.sel = { task: S.contest.tasks.length ? 0 : -1, testCase: -1, expanded: new Set() };
    S.resultSel = new Set();
    S.resultAnchor = null;
    S.resultSort = { key: 'total', direction: -1 };
    S.resultRows = null;
    S.judgeTasks = null;
    S.fs = { path: '', expanded: new Set(['']), cache: new Map(), selected: new Set() };
  }
  await loadDataFiles();
  if (!isAdmin() || S.contest !== loaded) return;
  const tabs = [['tasks', '试题'], ['results', '结果'], ['statistics', '统计'], ['files', '文件']];
  const title = h('span', null, loaded.archived ? S.contest.title : h('span', { class: 'editable', title: '修改比赛名称', onclick: renameContest }, S.contest.title));
  const page = h('div', { class: 'tabpage' });
  if (S.fsView && tab !== 'files') S.fsView = null;
  shell(h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } },
    h('div', { class: 'subbar' },
      h('div', { class: 'segmented' }, tabs.map(([k, label]) => h('div', {
        class: k === tab ? 'active' : '', onclick: () => go('#/contest/' + enc(name) + '/' + k),
      }, label))),
      h('button', { class: 'small', onclick: openContestProperties }, '比赛设置'),
      loaded.archived ? h('button', { class: 'small', 'data-unarchive': name, onclick: () => changeArchive(name, false) }, '取消存档') : null,
      h('span', { id: 'busy-slot', style: { display: 'contents' } }),
      h('div', { class: 'path', title: S.contest.directory }, S.contest.directory),
      h('button', { class: 'small hidden', id: 'judge-panel-toggle', onclick: () => { S.judge.panelOpen = true; renderJudgePanel(); } }, '评测日志')),
    h('div', { class: 'contest-body' }, page, h('div', { id: 'judge-panel-slot', style: { display: 'contents' } }))), title);
  renderBusyBar();
  renderJudgePanel();
  if (tab === 'tasks') renderTasksTab(page);
  else if (tab === 'results') renderResultsTab(page);
  else if (tab === 'statistics') await renderStatisticsTab(page);
  else if (tab === 'files') await renderFilesTab(page);
  checkJudgeStatus();
}

function renderBusyBar() {
  const slot = $('#busy-slot');
  if (!slot) return;
  const c = S.contest;
  slot.replaceChildren(...(c.busy ? [h('span', { class: 'busy-bar' }, c.judging ? '评测中，不能修改' : `排队中（${c.queuedJobs} 项），不能修改`,
    h('button', { class: 'small', onclick: dequeueContest }, '全部出队'))] : []));
}

async function renameContest() {
  const t = await promptDlg('比赛名称', S.contest.title);
  if (t === null || !t.trim()) return;
  try { await api('PUT', cpath(), { title: t.trim() }); route(); } catch (e) { fail(e); }
}

// down.zip (LemonServer's own contest property)
function openContestProperties() {
  if (!isAdmin()) return;
  const readOnly = !!S.contest.archived;
  let changed = false;
  const published = h('input', { type: 'checkbox', checked: S.contest.public, onchange: async () => {
    published.disabled = true;
    try { changed = await changePublic(S.contest.name, published.checked, false) || changed; published.checked = !!S.contest.public; }
    finally { published.disabled = false; }
  } });
  const down = h('div');
  const zipList = h('datalist', { id: 'contest-zip-files' });
  api('GET', cpath() + '/files' + qs({ root: 'contest', recursive: 1 })).then((r) => {
    for (const e of r.entries) if (/\.zip$/i.test(e.path)) zipList.appendChild(h('option', { value: e.path }));
  }).catch(() => {});

  const setDown = async (fn) => {
    try { const p = await fn(); Object.assign(S.contest, p.downZip !== undefined ? { downZip: p.downZip } : {}); changed = true; renderDown(); } catch (e) { fail(e); }
  };
  const renderDown = () => {
    const d = S.contest.downZip;
    const pathInput = h('input', { type: 'text', disabled: readOnly, list: 'contest-zip-files', placeholder: '文件路径', style: { width: '260px' } });
    const upload = () => pickContestUpload({ accept: '.zip' }, (fs) => fs.length && setDown(() => api('PUT', cpath() + '/down-zip', undefined, { raw: fs[0] })));
    down.innerHTML = '';
    down.appendChild(h('div', { class: 'row', style: { marginBottom: '8px' } },
      d ? h('span', null, h('code', null, d.path), ' ', h('span', { class: d.exists ? 'muted small-text' : 'error-text small-text' }, d.exists ? `${formatSize(d.size)} · ${d.modified}` : '文件不存在'))
        : h('span', { class: 'muted' }, '未设置'),
      d && d.exists ? h('button', { class: 'small', onclick: () => download(cpath() + '/down-zip', 'down.zip') }, '下载') : null,
      d ? h('button', { class: 'small danger', disabled: readOnly, onclick: () => setDown(() => api('DELETE', cpath() + '/down-zip')) }, '清除') : null));
    down.appendChild(h('div', { class: 'row' },
      h('button', { class: 'small', disabled: readOnly, onclick: upload }, d ? '重新上传' : '上传 zip'),
      h('span', { class: 'muted small-text' }, '或'),
      pathInput,
      h('button', {
        class: 'small', disabled: readOnly, onclick: () => pathInput.value.trim() && setDown(async () => (await api('PUT', cpath(), { downZip: pathInput.value.trim() }))),
      }, '设定')));
  };
  renderDown();

  const dialog = modal({
    title: '比赛设置',
    wide: '560px',
    body: h('div', null,
      h('div', { class: 'row', style: { marginBottom: '16px' } }, h('label', { class: 'inline' }, published, '公开结果'),
        h('button', { class: 'small right', disabled: S.contest.busy || readOnly, onclick: () => { const name = S.contest.name; dialog.close(true); changeArchive(name, true); } }, readOnly ? '已存档' : '存档比赛')),
      h('div', { class: 'section-title', style: { marginTop: 0, textTransform: 'none' } }, 'down.zip'),
      h('div', { class: 'hint', style: { margin: '-4px 0 10px' } }, '供 CodeHub 导入的试题包，可不设置'),
      down,
      zipList),
    buttons: [{ label: '完成', primary: true }],
    onClose: () => { if (changed) routeKeepingScroll(); },
  });
}

// ---------------------------------------- tasks tab (SummaryTree + TaskEditWidget) -----------
function renderTasksTab(page) {
  const treeList = h('div', { class: 'tree-list' });
  const editor = h('div', { class: 'editor' });
  const judging = S.contest.busy || S.contest.archived;
  const noTask = S.sel.task < 0;
  const onCase = S.sel.testCase >= 0;
  const tree = h('div', { class: 'tree' },
    h('div', { class: 'tree-head' }, '试题', h('span', { class: 'right muted small-text', style: { fontWeight: 400 } }, '总分 ' + scoreText(S.contest.totalScore))),
    treeList,
    h('div', { class: 'tree-actions' },
      h('div', { class: 'row' },
        h('button', { class: 'small', onclick: addTask, disabled: judging, title: 'Ctrl+Insert' }, '＋ 试题'),
        h('button', { class: 'small', onclick: () => addTestCase(), disabled: judging || noTask, title: 'Insert' }, '＋ 测试点'),
        h('button', { class: 'small', onclick: autoAddTasks, disabled: judging, title: '添加 data 中的新试题' }, '自动添加')),
      h('div', { class: 'row' },
        h('button', { class: 'small', onclick: () => moveTask(-1), disabled: judging || S.sel.task <= 0 || onCase, title: 'Alt+↑' }, '↑ 上移'),
        h('button', { class: 'small', onclick: () => moveTask(1), disabled: judging || noTask || onCase || S.sel.task >= S.contest.tasks.length - 1, title: 'Alt+↓' }, '↓ 下移'),
        h('button', { class: 'small danger right', onclick: deleteSelected, disabled: judging || noTask, title: 'Delete' }, '删除'))));
  page.appendChild(h('div', { class: 'split' }, tree, editor));

  // SummaryTree::contextMenuEvent(): the item under the mouse becomes the current one first
  const treeMenu = (e) => {
    const t = S.sel.task >= 0 ? S.contest.tasks[S.sel.task] : null;
    const items = [{ label: '新建试题', kbd: 'Ctrl+Insert', disabled: judging, onClick: addTask }];
    if (t) {
      items.push({ label: '删除试题', kbd: S.sel.testCase < 0 ? 'Delete' : null, danger: true, disabled: judging, onClick: () => deleteTask(S.sel.task) },
        'sep',
        { label: '新建测试点', kbd: 'Insert', disabled: judging, onClick: () => addTestCase() },
        { label: '批量添加测试点…', disabled: judging, onClick: () => addTestCasesWizard() });
      if (S.sel.testCase >= 0) items.push({ label: '删除测试点', kbd: 'Delete', danger: true, disabled: judging, onClick: () => deleteTestCase(S.sel.task, S.sel.testCase) });
      else items.push('sep', { label: '测试点管理器', disabled: judging, onClick: () => openTestCaseManager(S.sel.task) },
        { label: '导入 Hydro 配置…', disabled: judging, onClick: () => importHydroConfig(S.sel.task) });
      items.push('sep', { label: '评测此题', disabled: judging || !S.contest.contestants.length, onClick: () => {
        const task = S.sel.task;
        S.judgeTasks = new Set([task]); // the results page then shows the same scope
        startJudge('all', undefined, { tasks: [task] });
      } });
    }
    showMenu(e.clientX, e.clientY, items);
  };
  const pick = (i, j) => async (e) => {
    e.preventDefault();
    if (S.sel.task !== i || S.sel.testCase !== j) {
      S.sel.task = i; S.sel.testCase = j;
      await rerenderTasks();
    }
    treeMenu(e);
  };
  treeList.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    showMenu(e.clientX, e.clientY, [{ label: '新建试题', kbd: 'Ctrl+Insert', disabled: judging, onClick: addTask }]);
  });
  S.pageKeys = {
    root: tree,
    keydown: (e) => {
      // Alt+↑ / Alt+↓ moves the selected task, like dragging it
      if (!judging && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && S.sel.task >= 0 && S.sel.testCase < 0) {
        e.preventDefault(); moveTask(e.key === 'ArrowUp' ? -1 : 1); return;
      }
      if (judging || (e.key !== 'Insert' && e.key !== 'Delete')) return;
      e.preventDefault();
      if (e.key === 'Insert' && (e.ctrlKey || e.metaKey)) addTask();
      else if (e.key === 'Insert') { if (S.sel.task >= 0) addTestCase(); }
      else if (S.sel.task >= 0) deleteSelected();
    },
  };

  const tasks = S.contest.tasks;
  let draggedTask = null;
  const clearDrop = () => treeList.querySelectorAll('.task-drop-before,.task-drop-after').forEach(row => row.classList.remove('task-drop-before', 'task-drop-after'));
  if (!tasks.length) treeList.appendChild(h('div', { class: 'empty' }, '暂无试题'));
  tasks.forEach((t, i) => {
    const open = S.sel.expanded.has(i);
    // the whole row is dragged; the grip only shows that it can be (Alt+↑/↓ and the buttons move it too)
    const taskRow = h('div', {
      class: 'tree-item task-row' + (S.sel.task === i && S.sel.testCase < 0 ? ' selected' : ''),
      'data-task': i, draggable: String(!judging),
      onclick: () => { S.sel.task = i; S.sel.testCase = -1; rerenderTasks(); },
      oncontextmenu: pick(i, -1),
    }, h('span', {
      class: 'twisty' + (open ? ' open' : ''), onclick: (e) => { e.stopPropagation(); if (S.sel.expanded.has(i)) S.sel.expanded.delete(i); else S.sel.expanded.add(i); rerenderTasks(); },
    }), h('span', { class: 'label' }, t.problemTitle || '(未命名)'), h('span', { class: 'score' }, scoreText(t.totalScore)),
    judging ? null : h('span', { class: 'reorder-grip', 'aria-hidden': 'true' }));
    taskRow.addEventListener('dragstart', e => {
      if (judging) { e.preventDefault(); return; }
      draggedTask = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-lemon-task', String(i));
      taskRow.classList.add('task-dragging');
    });
    taskRow.addEventListener('dragover', e => {
      if (draggedTask === null || judging) return;
      e.preventDefault(); clearDrop();
      taskRow.classList.add(e.clientY < taskRow.getBoundingClientRect().top + taskRow.offsetHeight / 2 ? 'task-drop-before' : 'task-drop-after');
    });
    taskRow.addEventListener('drop', e => {
      if (draggedTask === null || judging) return;
      e.preventDefault(); e.stopPropagation();
      const from = draggedTask;
      const insertion = i + (e.clientY >= taskRow.getBoundingClientRect().top + taskRow.offsetHeight / 2 ? 1 : 0);
      draggedTask = null; clearDrop();
      moveTaskTo(from, insertion > from ? insertion - 1 : insertion);
    });
    taskRow.addEventListener('dragend', () => { draggedTask = null; taskRow.classList.remove('task-dragging'); clearDrop(); });
    treeList.appendChild(taskRow);
    if (open) {
      t.testCases.forEach((tc, j) => {
        treeList.appendChild(h('div', {
          class: 'tree-item child' + (S.sel.task === i && S.sel.testCase === j ? ' selected' : ''),
          onclick: () => { S.sel.task = i; S.sel.testCase = j; rerenderTasks(); },
          oncontextmenu: pick(i, j),
        }, h('span', { class: 'label' }, '#' + (j + 1)), h('span', { class: 'score' }, scoreText(tc.fullScore) + (tc.inputFiles.length > 1 ? ` · ${tc.inputFiles.length} 组` : ''))));
      });
    }
  });
  treeList.addEventListener('dragover', e => { if (draggedTask !== null && e.target === treeList) e.preventDefault(); });
  treeList.addEventListener('drop', e => {
    if (draggedTask === null || e.target !== treeList || judging) return;
    e.preventDefault(); const from = draggedTask; draggedTask = null; clearDrop(); moveTaskTo(from, tasks.length - 1);
  });

  if (S.sel.task >= 0 && tasks[S.sel.task]) {
    if (onCase && tasks[S.sel.task].testCases[S.sel.testCase]) renderTestCaseEditor(editor, S.sel.task, S.sel.testCase);
    else renderTaskEditor(editor, S.sel.task);
  } else {
    editor.appendChild(h('div', { class: 'empty' }, '数据放在 data/<题目名>/ 后点“自动添加”，或新建试题'));
  }
}

async function rerenderTasks() {
  try {
    await LemonAutosave.flushAll();
    const page = $('.tabpage');
    if (!page) return;
    page.innerHTML = '';
    renderTasksTab(page);
  } catch (error) { fail(error); }
}

async function saveTask(i, patch, editorSave = false) {
  if (!editorSave) await LemonAutosave.flushAll();
  const t = await api('PUT', cpath() + '/tasks/' + i, patch);
  S.contest.tasks[i] = t;
  S.contest.totalScore = S.contest.tasks.reduce((a, x) => a + x.totalScore, 0);
  return t;
}

async function addTask() {
  try {
    await LemonAutosave.flushAll();
    const r = await api('POST', cpath() + '/tasks', {});
    await reloadContest();
    S.sel.task = r.index; S.sel.testCase = -1;
    rerenderTasks();
  } catch (e) { fail(e); }
}

async function addTestCase() {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  const i = S.sel.task;
  const t = S.contest.tasks[i];
  const tc = { fullScore: S.settings.defaultFullScore, timeLimit: S.settings.defaultTimeLimit, memoryLimit: S.settings.defaultMemoryLimit, inputFiles: [], outputFiles: [], dependenceSubtask: [] };
  try {
    await saveTask(i, { testCases: [...t.testCases, tc] });
    S.sel.testCase = S.contest.tasks[i].testCases.length - 1;
    S.sel.expanded.add(i);
    rerenderTasks();
  } catch (e) { fail(e); }
}

async function moveTask(d) {
  return moveTaskTo(S.sel.task, S.sel.task + (d < 0 ? -1 : 1));
}

async function moveTaskTo(from, to) {
  if (S.contest.busy || from === to || from < 0 || to < 0 || to >= S.contest.tasks.length) return;
  try {
    await LemonAutosave.flushAll();
    const remap = index => index === from ? to : from < to && index > from && index <= to ? index - 1 : from > to && index >= to && index < from ? index + 1 : index;
    const selected = remap(S.sel.task), expanded = new Set([...S.sel.expanded].map(remap));
    await api('POST', cpath() + '/tasks/' + from + '/move', { to });
    await reloadContest();
    S.sel.task = selected; S.sel.expanded = expanded;
    remapResultTasks(remap);
    rerenderTasks();
  } catch (e) { fail(e); }
}

const deleteSelected = () => (S.sel.testCase >= 0 ? deleteTestCase(S.sel.task, S.sel.testCase) : deleteTask(S.sel.task));

async function deleteTestCase(i, j) {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  const t = S.contest.tasks[i];
  if (!t || !await confirmDlg(`删除测试点 #${j + 1}？`, '删除')) return;
  try {
    const cases = t.testCases.filter((_, k) => k !== j).map((tc) => ({ ...tc, dependenceSubtask: [] }));
    await saveTask(i, { testCases: cases });
    S.sel.task = i; S.sel.testCase = -1;
    rerenderTasks();
  } catch (e) { fail(e); }
}

async function deleteTask(i) {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  const t = S.contest.tasks[i];
  if (!t || !await confirmDlg(`删除试题“${t.problemTitle}”？数据文件会保留。`, '删除')) return;
  try {
    await api('DELETE', cpath() + '/tasks/' + i);
    await reloadContest();
    remapResultTasks(index => index === i ? -1 : index > i ? index - 1 : index);
    S.sel.task = Math.min(i, S.contest.tasks.length - 1);
    S.sel.testCase = -1;
    rerenderTasks();
  } catch (e) { fail(e); }
}

async function autoAddTasks() {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  let found;
  try { found = await api('GET', cpath() + '/scan-tasks'); } catch (e) { return fail(e); }
  if (!found.length) {
    return modal({
      title: '自动添加试题',
      body: h('div', { style: { maxWidth: '420px', lineHeight: 1.6 } }, 'data 中没有发现新的试题。每道题放在 ', h('code', null, 'data/<题目名>/'), '，输入输出文件同名配对。'),
      buttons: [{ label: '去上传', onClick: () => go('#/contest/' + enc(S.contest.name) + '/files') }, { label: '好', primary: true }],
    });
  }
  const rows = found.map((t) => ({
    t, use: h('input', { type: 'checkbox', checked: true }),
    source: h('input', { type: 'text', value: t.sourceFileName, maxlength: 64, style: { width: '140px' } }),
    score: h('input', { type: 'number', step: 'any', value: t.fullScore, style: { width: '80px' } }),
    time: h('input', { type: 'number', value: t.timeLimit, style: { width: '90px' } }),
    mem: h('input', { type: 'number', value: t.memoryLimit, style: { width: '90px' } }),
  }));
  modal({
    title: '自动添加试题',
    body: h('table', { class: 'grid' },
      h('tr', null, h('th', null, ''), h('th', null, '试题'), h('th', null, '源程序名'), h('th', null, '测试点'), h('th', null, '总分'), h('th', null, '时限 ms'), h('th', null, '内存 MiB')),
      rows.map((r) => h('tr', null, h('td', null, r.use), h('td', null, r.t.name), h('td', null, r.source), h('td', { class: 'center' }, r.t.testCases.length), h('td', null, r.score), h('td', null, r.time), h('td', null, r.mem)))),
    buttons: [{ label: '取消' }, {
      label: '添加', primary: true, onClick: async () => {
        const tasks = rows.filter((r) => r.use.checked).map((r) => ({ name: r.t.name, sourceFileName: r.source.value, fullScore: +r.score.value, timeLimit: +r.time.value, memoryLimit: +r.mem.value }));
        if (!tasks.length) return;
        const res = await api('POST', cpath() + '/add-tasks', { tasks });
        toast(`已添加 ${res.added} 道试题`);
        await reloadContest();
        rerenderTasks();
      },
    }],
  });
}

function renderTaskEditor(editor, i) {
  const t = JSON.parse(JSON.stringify(S.contest.tasks[i]));
  const status = h('span', { class: 'status-saved' });
  const disabled = S.contest.busy || S.contest.archived;
  const save = LemonAutosave.create(async (patch) => {
      await saveTask(i, patch, true);
      const label = document.querySelectorAll('.tree-item:not(.child) .label')[i];
      if (label) label.textContent = S.contest.tasks[i].problemTitle || '(未命名)';
  }, { onState: state => { status.textContent = { pending: '待保存', saving: '保存中…', saved: '已保存', failed: '保存失败（点击重试）' }[state]; }, onError: fail });
  status.onclick = () => save.flush().catch(fail);
  const set = (k, v) => { t[k] = v; save.schedule({ [k]: v }); };
  const saveNow = async (patch) => {
    try { await save.flush(); await saveTask(i, patch); rerenderEditor(); } catch (e) { fail(e); }
  };
  function rerenderEditor() { editor.innerHTML = ''; renderTaskEditor(editor, i); }

  const text = (k, attrs = {}) => h('input', { type: 'text', value: t[k] ?? '', disabled, oninput: (e) => set(k, e.target.value), ...attrs });
  const num = (k, attrs = {}) => h('input', { type: 'number', value: t[k], disabled, oninput: (e) => set(k, +e.target.value), ...attrs });
  const check = (k, label) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: t[k], disabled, onchange: (e) => set(k, e.target.checked) }), label);
  const dataPath = (k) => text(k, { list: 'datafiles', placeholder: 'data 中的路径' });
  const checkerControl = () => {
    const source = h('input', { type: 'checkbox', disabled, 'aria-label': '从源文件编译' });
    const path = h('input', { type: 'text', value: t.specialJudge || '', list: 'datafiles', disabled, class: 'mono', 'aria-label': '校验器文件', style: { maxWidth: 'none', flex: '1 1 240px' }, oninput: () => { if (!source.checked) set('specialJudge', path.value); } });
    const build = h('button', { class: 'small primary hidden', disabled, onclick: async () => {
      if (!path.value) return toast('请选择源文件', 'error');
      try {
        await save.flush();
        compileDialog('data/' + path.value, async executable => {
          await saveTask(i, { specialJudge: executable.replace(/^data\//, '') });
          rerenderEditor();
        }, { assign: false, closeOnSuccess: true });
      } catch (error) { fail(error); }
    } }, '编译并使用');
    source.addEventListener('change', () => { build.classList.toggle('hidden', !source.checked); path.value = source.checked ? '' : t.specialJudge || ''; });
    const fromServer = async () => {
      const value = await pickDataFile(source.checked ? '选择校验器源文件' : '选择校验器', source.checked ? /\.(?:cpp|cc|cxx|c)$/i : null, taskDataFolder(t));
      if (!value) return;
      path.value = value; if (!source.checked) set('specialJudge', value);
    };
    const fromLocal = () => {
      const file = h('input', { type: 'file', accept: source.checked ? '.cpp,.cc,.cxx,.c' : null });
      file.onchange = async () => {
        const chosen = file.files[0]; if (!chosen) return;
        // next to the task's data, so that checkers of different tasks do not overwrite each other
        const target = taskDataFolder(t) + '/' + chosen.name;
        if (S.dataFiles.includes(target) && !await confirmDlg(`替换 ${chosen.name}？`, '替换')) return;
        try {
          await api('PUT', cpath() + '/files/upload' + qs({ root: 'data', path: target }), undefined, { raw: chosen });
          if (!S.dataFiles.includes(target)) S.dataFiles.push(target);
          path.value = target; if (!source.checked) set('specialJudge', target);
        } catch (error) { fail(error); }
      };
      file.click();
    };
    return h('div', null, h('div', { class: 'row' }, path,
      h('button', { class: 'small', disabled, onclick: fromServer }, '选择文件'),
      h('button', { class: 'small', disabled, onclick: fromLocal }, '本地上传')),
      h('div', { class: 'row', style: { marginTop: '6px' } }, h('label', { class: 'inline' }, source, '从源文件编译'), build));
  };

  const typeSeg = h('div', { class: 'segmented' }, TASK_TYPES.map((label, v) => h('div', {
    class: t.taskType === v ? 'active' : '', onclick: () => { if (!disabled && t.taskType !== v) saveNow({ taskType: v }); },
  }, label)));
  // Testlib checkers compiled here also run as Lemon checkers; the Testlib mode stays only for tasks still using it.
  const cmpSelect = h('select', { disabled, onchange: (e) => saveNow({ comparisonMode: +e.target.value }) },
    COMPARISON_MODES.map((label, v) => (v === 5 && t.comparisonMode !== 5 ? null : h('option', { value: v, selected: t.comparisonMode === v }, label))));

  const isProgram = t.taskType !== 1;
  const isComm = t.taskType === 3 || t.taskType === 4;
  const titleInput = text('problemTitle', {
    oninput: (e) => set('problemTitle', e.target.value),
  });

  const grid = h('div', { class: 'form-grid' },
    field('显示名称', titleInput, '可用中文，不影响源文件名'),
    field('类型', typeSeg),
    isProgram && !isComm ? field('源程序名', text('sourceFileName', { id: 'f-src', placeholder: '英文文件名，不含扩展名', maxlength: 64 })) : null,
    isProgram ? field('', check('subFolderCheck', '源程序在选手的同名子文件夹中')) : null,
    isProgram ? field('输入文件', h('div', { class: 'row' }, h('div', { style: { flex: '0 1 260px' } }, text('inputFileName')), check('standardInputCheck', '标准输入'))) : null,
    isProgram ? field('输出文件', h('div', { class: 'row' }, h('div', { style: { flex: '0 1 260px' } }, text('outputFileName')), check('standardOutputCheck', '标准输出'))) : null,
    !isProgram ? field('答案扩展名', text('answerFileExtension')) : null,
    field('比较方式', cmpSelect),
    t.comparisonMode === 2 ? field('diff 参数', text('diffArguments')) : null,
    t.comparisonMode === 3 ? field('精度（位）', num('realPrecision', { min: 0, max: 18 })) : null,
    t.comparisonMode >= 4 ? field('校验器', checkerControl(), t.comparisonMode === 5 ? '旧方式；本服务器编译的校验器可直接改用“校验器”' : '支持本服务器编译的 Testlib 校验器') : null,
    t.taskType === 2 ? field('交互库', dataPath('interactor')) : null,
    t.taskType === 2 ? field('交互库文件名', text('interactorName')) : null,
    t.taskType === 2 ? field('Grader', dataPath('grader')) : null,
  );

  const pairTable = (pathKey, nameKey, label, pathHeader) => {
    const rows = t[pathKey].map((p, j) => [p, t[nameKey][j] || '']);
    const update = () => { set(pathKey, rows.map((r) => r[0])); set(nameKey, rows.map((r) => r[1])); };
    const body = h('tbody');
    const draw = () => {
      body.innerHTML = '';
      rows.forEach((r, j) => body.appendChild(h('tr', null,
        h('td', null, h('input', { type: 'text', value: r[0], list: pathKey.startsWith('grader') ? 'datafiles' : null, style: { width: '100%' }, oninput: (e) => { r[0] = e.target.value; update(); } })),
        h('td', null, h('input', { type: 'text', value: r[1], style: { width: '100%' }, oninput: (e) => { r[1] = e.target.value; update(); } })),
        h('td', { style: { width: '40px' } }, h('button', { class: 'small danger', disabled, onclick: () => { rows.splice(j, 1); update(); draw(); } }, '✕')))));
    };
    draw();
    return h('div', { class: 'section' }, h('div', { class: 'section-title' }, label),
      h('table', { class: 'grid boxed' }, h('tr', null, h('th', null, pathHeader), h('th', null, '编译时文件名'), h('th', null, '')), body),
      h('button', { class: 'small plain', disabled, style: { marginTop: '6px' }, onclick: () => { rows.push(['', '']); draw(); } }, '＋ 添加'));
  };

  editor.appendChild(h('div', { class: 'editor-head' }, h('h2', null, t.problemTitle || '试题'), status,
    h('button', { class: 'small right', disabled, onclick: () => importHydroConfig(i) }, '导入 Hydro 配置'),
    disabled ? h('span', { class: 'error-text small-text' }, S.contest.archived ? '已存档，只读' : '评测中，暂不可修改') : null));
  editor.appendChild(grid);
  if (isComm) {
    editor.appendChild(pairTable('sourceFilesPath', 'sourceFilesName', '选手源文件', '选手目录中的文件'));
    editor.appendChild(pairTable('graderFilesPath', 'graderFilesName', 'Grader 文件', 'data 中的路径'));
  }
  if (isProgram) {
    editor.appendChild(h('div', { class: 'section' }, h('div', { class: 'section-title' }, '编译器'),
      S.compilers.length ? h('div', { class: 'group' }, h('div', { class: 'form-grid', style: { gridTemplateColumns: '116px 1fr' } }, S.compilers.map((c) => field(c.compilerName,
        h('select', {
          disabled, onchange: (e) => set('compilerConfiguration', { ...t.compilerConfiguration, [c.compilerName]: e.target.value }),
        }, h('option', { value: 'disable', selected: t.compilerConfiguration[c.compilerName] === 'disable' }, '禁用'),
        c.configurationNames.map((n) => h('option', { value: n, selected: (t.compilerConfiguration[c.compilerName] || 'default') === n }, n))))))) :
        h('div', { class: 'muted' }, '尚未配置编译器 · ', h('a', { href: '#/settings/compilers' }, '去设置'))));
  }
  editor.appendChild(h('div', { class: 'section' }, h('div', { class: 'section-title' }, '测试点'),
    h('div', { class: 'row' },
      h('span', null, `${t.testCases.length} 个，共 ${scoreText(t.totalScore)} 分`),
      h('button', { class: 'small primary', disabled, onclick: () => openTestCaseManager(i) }, '测试点管理器'),
      h('button', { class: 'small', disabled, onclick: () => addTestCasesWizard() }, '批量添加'))));
}

function renderTestCaseEditor(editor, i, j) {
  const t = S.contest.tasks[i];
  const tc = JSON.parse(JSON.stringify(t.testCases[j]));
  const status = h('span', { class: 'status-saved' });
  const disabled = S.contest.busy || S.contest.archived;
  const queue = LemonAutosave.create(async (patch) => {
      const cases = S.contest.tasks[i].testCases.map((x, k) => (k === j ? { ...x, ...patch } : x));
      await saveTask(i, { testCases: cases }, true);
      const sel = $('.tree-item.child.selected .score');
      if (sel) sel.textContent = scoreText(tc.fullScore) + (tc.inputFiles.length > 1 ? ` · ${tc.inputFiles.length} 组` : '');
  }, { onState: state => { status.textContent = { pending: '待保存', saving: '保存中…', saved: '已保存', failed: '保存失败（点击重试）' }[state]; }, onError: fail });
  status.onclick = () => queue.flush().catch(fail);
  const save = () => queue.schedule(tc);
  const num = (k) => h('input', { type: 'number', step: k === 'fullScore' ? 'any' : 1, value: tc[k], disabled, oninput: (e) => { tc[k] = +e.target.value; save(); } });
  const deps = h('input', {
    type: 'text', value: tc.dependenceSubtask.join(', '), disabled: disabled || j === 0, placeholder: j === 0 ? '—' : '如 1, 2',
    oninput: (e) => {
      const list = e.target.value.split(/[\s,，;]+/).filter(Boolean).map(Number);
      if (list.every((x) => Number.isInteger(x) && x >= 1 && x <= j)) { tc.dependenceSubtask = [...new Set(list)]; e.target.classList.remove('invalid'); save(); } else e.target.classList.add('invalid');
    },
  });
  const body = h('tbody');
  const draw = () => {
    body.innerHTML = '';
    tc.inputFiles.forEach((_, k) => body.appendChild(h('tr', null,
      h('td', { class: 'center muted', style: { width: '36px' } }, k + 1),
      h('td', null, h('input', { type: 'text', list: 'datafiles', value: tc.inputFiles[k], disabled, style: { width: '100%' }, oninput: (e) => { tc.inputFiles[k] = e.target.value; save(); } })),
      h('td', null, h('input', { type: 'text', list: 'datafiles', value: tc.outputFiles[k], disabled, style: { width: '100%' }, oninput: (e) => { tc.outputFiles[k] = e.target.value; save(); } })),
      h('td', { style: { width: '40px' } }, h('button', { class: 'small danger', disabled, onclick: () => { tc.inputFiles.splice(k, 1); tc.outputFiles.splice(k, 1); draw(); save(); } }, '✕')))));
  };
  draw();
  editor.appendChild(h('div', { class: 'editor-head' }, h('h2', null, `${t.problemTitle} · #${j + 1}`), status));
  editor.appendChild(h('div', { class: 'form-grid' },
    field('满分', num('fullScore')),
    field('时限 (ms)', num('timeLimit')),
    field('内存 (MiB)', num('memoryLimit')),
    field('依赖', deps, '依赖的测试点未通过时跳过本测试点')));
  editor.appendChild(h('div', { class: 'section' }, h('div', { class: 'section-title' }, '数据（取最低分）'),
    h('table', { class: 'grid boxed' }, h('tr', null, h('th', { class: 'center' }, '#'), h('th', null, '输入文件'), h('th', null, '输出文件'), h('th', null, '')), body),
    h('button', { class: 'small plain', disabled, style: { marginTop: '6px' }, onclick: () => { tc.inputFiles.push(''); tc.outputFiles.push(''); draw(); } }, '＋ 添加一组')));
}

async function addTestCasesWizard() {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  // AddTestCasesWizard
  const i = S.sel.task;
  const t = S.contest.tasks[i];
  const base = t.sourceFileName || t.problemTitle;
  const score = h('input', { type: 'number', step: 'any', value: S.settings.defaultFullScore });
  const time = h('input', { type: 'number', value: S.settings.defaultTimeLimit });
  const mem = h('input', { type: 'number', value: S.settings.defaultMemoryLimit });
  const inPat = h('input', { type: 'text', value: `${base}/${base}<1>.${S.settings.defaultInputFileExtension}`, class: 'mono' });
  const outPat = h('input', { type: 'text', value: `${base}/${base}<1>.${S.settings.defaultOutputFileExtension}`, class: 'mono' });
  const newArg = () => ({ re: h('input', { type: 'text', value: '\\d+', class: 'mono', oninput: () => search() }), key: h('input', { type: 'checkbox', checked: true, onchange: () => search() }) });
  const args = [newArg()];
  const argBody = h('tbody');
  const drawArgs = () => {
    argBody.innerHTML = '';
    args.forEach((a, k) => argBody.appendChild(h('tr', null, h('td', { class: 'center mono' }, `<${k + 1}>`), h('td', null, a.re), h('td', { class: 'center' }, a.key),
      h('td', null, args.length > 1 ? h('button', { class: 'small danger', onclick: () => { args.splice(k, 1); drawArgs(); search(); } }, '✕') : null))));
  };
  drawArgs();
  const preview = h('div', { style: { maxHeight: '240px', overflow: 'auto', marginTop: '10px' } });
  let matched = [];
  const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  const build = (pattern) => {
    const order = [];
    const re = escape(pattern).replace(/<([1-9])>/g, (m, d) => {
      const k = +d - 1;
      if (!args[k]) throw new Error(`参数 <${d}> 未定义`);
      order.push(k);
      return '(' + args[k].re.value + ')';
    });
    return { re: new RegExp('^' + re + '$'), order };
  };
  function search() {
    preview.innerHTML = '';
    matched = [];
    let inR, outR;
    try { inR = build(inPat.value); outR = build(outPat.value); } catch (e) { preview.appendChild(h('div', { class: 'error-text' }, e.message)); return; }
    const parts = (file, r) => {
      const m = r.re.exec(file);
      if (!m) return null;
      const vals = args.map(() => '');
      r.order.forEach((k, idx) => { vals[k] = m[idx + 1]; });
      return vals;
    };
    const inputs = new Map();
    for (const f of S.dataFiles) { const p = parts(f, inR); if (p) inputs.set(p.join('*'), f); }
    const groups = new Map();
    for (const f of S.dataFiles.slice().sort(lessFileName)) {
      const p = parts(f, outR);
      if (!p || !inputs.has(p.join('*'))) continue;
      const key = args.map((a, k) => (a.key.checked ? p[k] : null)).filter((x) => x !== null).join('*');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ input: inputs.get(p.join('*')), output: f });
    }
    matched = [...groups.keys()].sort(lessFileName).map((k) => groups.get(k));
    if (!matched.length) { preview.appendChild(h('div', { class: 'muted' }, '没有匹配的文件')); return; }
    preview.appendChild(h('table', { class: 'grid boxed' }, h('tr', null, h('th', null, '测试点'), h('th', null, '输入'), h('th', null, '输出')),
      matched.map((g, n) => g.map((s, m) => h('tr', null, m === 0 ? h('td', { rowspan: g.length }, '#' + (t.testCases.length + n + 1)) : null, h('td', { class: 'mono' }, s.input), h('td', { class: 'mono' }, s.output))))));
  }
  inPat.addEventListener('input', debounce(search, 250));
  outPat.addEventListener('input', debounce(search, 250));
  modal({
    title: '批量添加测试点',
    wide: '720px',
    body: h('div', null,
      h('div', { class: 'form-grid', style: { gridTemplateColumns: '100px 1fr' } },
        field('每点满分', score), field('时限 ms', time), field('内存 MiB', mem),
        field('输入文件', inPat, 'data 中的路径，<1> <2> … 为参数'),
        field('输出文件', outPat)),
      h('div', { class: 'section' }, h('div', { class: 'section-title' }, '参数'),
        h('table', { class: 'grid boxed' }, h('tr', null, h('th', null, ''), h('th', null, '正则'), h('th', { class: 'center' }, '区分测试点'), h('th', null, '')), argBody),
        h('div', { class: 'row', style: { marginTop: '6px' } },
          h('button', { class: 'small plain', onclick: () => { if (args.length < 9) { args.push(newArg()); drawArgs(); } } }, '＋ 参数'),
          h('span', { class: 'hint' }, '不区分的参数会把文件合并到同一测试点'))),
      h('div', { class: 'section-title' }, '预览'), preview),
    buttons: [{ label: '取消' }, {
      label: '添加', primary: true, onClick: async () => {
        search();
        if (!matched.length) return false;
        const cases = matched.map((g) => ({ fullScore: +score.value, timeLimit: +time.value, memoryLimit: +mem.value, inputFiles: g.map((s) => s.input), outputFiles: g.map((s) => s.output), dependenceSubtask: [] }));
        await saveTask(i, { testCases: [...S.contest.tasks[i].testCases, ...cases] });
        toast(`已添加 ${cases.length} 个测试点`);
        S.sel.expanded.add(i);
        rerenderTasks();
      },
    }],
  });
  search();
}

async function importHydroConfig(taskIndex) {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  const task = S.contest.tasks[taskIndex];
  const firstInput = task.testCases[0]?.inputFiles[0] || '';
  const defaultBase = firstInput.includes('/') ? firstInput.slice(0, firstInput.lastIndexOf('/'))
    : S.dataFiles.some(file => file.startsWith(task.sourceFileName + '/')) ? task.sourceFileName : '';
  let parsed = null, busy = false;
  const status = h('div', { class: 'small-text', style: { marginTop: '8px' } });
  const warnings = h('ul', { class: 'import-warnings' });
  const compile = h('input', { type: 'checkbox', checked: true });
  const compileRow = h('label', { class: 'inline hidden' }, compile, '编译配置中的校验器源码');
  const invalidate = () => { parsed = null; apply.disabled = true; status.textContent = ''; warnings.replaceChildren(); compileRow.classList.add('hidden'); };
  const area = h('textarea', { class: 'code-editor hydro-config', spellcheck: 'false', 'aria-label': 'Hydro 配置', placeholder: '在此粘贴 config.yaml', oninput: invalidate });
  const base = h('input', { type: 'text', class: 'mono', value: defaultBase, placeholder: 'data 内目录，可留空', 'aria-label': '数据目录', oninput: invalidate });
  const preview = () => {
    try {
      parsed = LemonHydro.parse(area.value, { task: S.contest.tasks[taskIndex], files: S.dataFiles, base: base.value.trim(), defaults: S.settings });
      const count = parsed.patch.testCases?.length;
      status.className = 'small-text';
      status.textContent = count === undefined ? '配置已解析' : `${count} 个子任务，${parsed.tests} 个测试点`;
      warnings.replaceChildren(...parsed.warnings.map(message => h('li', null, message)));
      compileRow.classList.toggle('hidden', !parsed.checkerSource);
      apply.disabled = !Object.keys(parsed.patch).length && !parsed.checkerSource;
      if (apply.disabled) status.textContent = '没有可导入的配置';
    } catch (error) {
      parsed = null; apply.disabled = true; status.className = 'small-text error-text'; status.textContent = error.message;
      warnings.replaceChildren(); compileRow.classList.add('hidden');
    }
  };
  const local = h('button', { class: 'small', onclick: () => {
    const file = h('input', { type: 'file', accept: '.yaml,.yml,.json' });
    file.onchange = async () => {
      const selected = file.files[0]; if (!selected) return;
      if (selected.size > 512 * 1024) return toast('配置不能超过 512 KiB', 'error');
      try { area.value = await (await LemonUpload.prepare(selected)).text(); serverPath.value = loaded = ''; source.textContent = '已载入本地文件 ' + selected.name; invalidate(); preview(); } catch (error) { fail(error); }
    };
    file.click();
  } }, '选择本地文件');
  // Like the checker field: the configuration files of data/ are suggested under the input, .yaml first.
  const configs = h('datalist', { id: 'hydro-configs' });
  const rank = name => (/\.yaml$/i.test(name) ? 0 : /\.yml$/i.test(name) ? 1 : 2) - (defaultBase && name.startsWith(defaultBase + '/') ? 0.5 : 0);
  const suggest = () => {
    configs.replaceChildren(...S.dataFiles.filter(name => /\.(ya?ml|json)$/i.test(name))
      .sort((a, b) => rank(a) - rank(b) || lessFileName(a, b)).map(name => h('option', { value: name })));
    serverPath.placeholder = 'data 中的配置文件，如 ' + (configs.firstChild?.value || 'sum/config.yaml');
  };
  const source = h('div', { class: 'muted small-text hydro-source', 'aria-live': 'polite' }, '或粘贴 YAML / JSON，或选择本地文件');
  let loaded = '', reading = 0;
  const load = async (file) => {
    const serial = ++reading;
    try {
      const content = await api('GET', cpath() + '/files/download' + qs({ root: 'data', path: file, text: 1 }));
      if (serial !== reading || !area.isConnected) return;
      if (content.binary || content.truncated || content.size > 512 * 1024) throw Error('配置须为不超过 512 KiB 的文本文件');
      area.value = content.content; base.value = parentPath(file); loaded = file;
      source.textContent = '已载入 data/' + file;
      invalidate(); preview();
    } catch (error) { if (serial === reading) fail(error); }
  };
  const serverPath = h('input', { type: 'text', class: 'mono', list: 'hydro-configs', 'aria-label': '服务器上的 Hydro 配置', autocomplete: 'off', style: { flex: '1 1 300px' },
    oninput: () => { const value = serverPath.value.trim(); if (value !== loaded && S.dataFiles.includes(value)) load(value); },
    onkeydown: event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const value = serverPath.value.trim();
      if (S.dataFiles.includes(value)) load(value); else if (value) toast('data 中没有 ' + value, 'error');
    } });
  suggest();
  loadDataFiles().then(() => { if (configs.isConnected) suggest(); }).catch(() => {});
  let apply;
  const dialog = modal({ title: '导入 Hydro 配置',
    body: h('div', { style: { width: 'min(800px, 84vw)' } },
      h('div', { class: 'row' }, serverPath, local), configs, source,
      area, h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', null, '数据目录'), base,
        h('button', { class: 'small', onclick: preview }, '解析')),
      status, warnings, compileRow),
    buttons: [{ label: '取消' }, { label: '导入', primary: true, onClick: async () => {
      if (!parsed || busy) return false;
      busy = true; area.disabled = base.disabled = local.disabled = serverPath.disabled = compile.disabled = true;
      try {
        const patch = { ...parsed.patch };
        let compileFailed = false;
        if (parsed.checkerSource && compile.checked) {
          status.textContent = '编译校验器…';
          const result = await api('POST', cpath() + '/files/compile', { root: 'data', path: parsed.checkerSource.path });
          if (result.ok) { patch.specialJudge = result.executable; patch.comparisonMode = parsed.checkerSource.comparisonMode; }
          else {
            compileFailed = true;
            warnings.appendChild(h('li', { class: 'error-text' }, '校验器编译失败，已跳过：', h('pre', null, result.output)));
          }
        }
        if (Object.keys(patch).length) await saveTask(taskIndex, patch);
        await reloadContest(); await rerenderTasks();
        toast('配置已导入');
        if (compileFailed) { status.textContent = '其余配置已导入，可关闭或修正后重试'; return false; }
        return true;
      } catch (error) { status.className = 'small-text error-text'; status.textContent = error.message; return false; }
      finally { busy = false; area.disabled = base.disabled = local.disabled = serverPath.disabled = compile.disabled = false; }
    } }],
    beforeClose: () => !busy,
  });
  apply = dialog.foot.lastChild; apply.disabled = true;
}

// ---------------------------------------- test case manager (ExtTestCaseModifier) ----------
async function openTestCaseManager(taskIndex) {
  try { await LemonAutosave.flushAll(); } catch (error) { return fail(error); }
  const task = S.contest.tasks[taskIndex];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let cases = clone(task.testCases);
  let original = JSON.stringify(cases);
  const undo = [], redo = [];
  let sel = { subs: new Set(), cases: new Set() };   // cases: "i:k"
  let anchor = null;
  const dataSet = new Set(S.dataFiles);
  const D = S.settings;

  const snapshot = () => { undo.push(JSON.stringify(cases)); if (undo.length > 200) undo.shift(); redo.length = 0; };
  const commit = (fn) => {
    const before = JSON.stringify(cases), previous = { subs: new Set(sel.subs), cases: new Set(sel.cases) };
    try {
      fn();
      if (JSON.stringify(cases) !== before) { undo.push(before); if (undo.length > 200) undo.shift(); redo.length = 0; anchor = null; }
      draw();
    } catch (error) { cases = JSON.parse(before); sel = previous; fail(error); draw(); }
  };
  const doUndo = () => { if (!undo.length) return; redo.push(JSON.stringify(cases)); cases = JSON.parse(undo.pop()); sel = { subs: new Set(), cases: new Set() }; anchor = null; draw(); };
  const doRedo = () => { if (!redo.length) return; undo.push(JSON.stringify(cases)); cases = JSON.parse(redo.pop()); sel = { subs: new Set(), cases: new Set() }; anchor = null; draw(); };

  // Rebuild the list keeping dependencies consistent. items: [{tc, from:[old indices]}]
  const rebuild = (items) => {
    const where = new Map();
    items.forEach((it, j) => it.from.forEach((o) => { if (!where.has(o)) where.set(o, []); where.get(o).push(j); }));
    return items.map((it, j) => {
      const tc = clone(it.tc);
      if (it.from.length) {
        const deps = new Set();
        for (const o of it.from) for (const d of cases[o].dependenceSubtask) for (const m of (where.get(d - 1) || [])) {
          if (m > j) throw new Error('依赖的子任务须排在前面');
          if (m < j) deps.add(m + 1);
        }
        tc.dependenceSubtask = [...deps].sort((a, b) => a - b);
      }
      return tc;
    });
  };
  const keep = () => cases.map((tc, i) => ({ tc, from: [i] }));
  const selectedSubs = () => [...new Set([...sel.subs, ...[...sel.cases].map(key => +key.split(':')[0])])].sort((a, b) => a - b);
  const newCase = () => ({ fullScore: D.defaultFullScore, timeLimit: D.defaultTimeLimit, memoryLimit: D.defaultMemoryLimit, inputFiles: [], outputFiles: [], dependenceSubtask: [] });

  // ---------- operations ----------
  const moveSubs = (dir) => {
    if (sel.cases.size) return moveCases(dir);
    const s = selectedSubs();
    if (!s.length) return moveCases(dir);
    if (dir < 0 ? s[0] === 0 : s[s.length - 1] === cases.length - 1) return;
    commit(() => {
      const items = keep();
      const order = dir < 0 ? s : s.slice().reverse();
      for (const i of order) [items[i], items[i + dir]] = [items[i + dir], items[i]];
      cases = rebuild(items);
      sel.subs = new Set(s.map((i) => i + dir));
    });
  };
  const moveCases = (dir) => {
    const list = [...sel.cases].map((x) => x.split(':').map(Number));
    if (!list.length) return;
    const sub = list[0][0];
    if (list.some(([i]) => i !== sub)) return toast('只能在同一子任务内移动测试点', 'error');
    const ks = list.map(([, k]) => k).sort((a, b) => a - b);
    const tc = cases[sub];
    if (dir < 0 ? ks[0] === 0 : ks[ks.length - 1] === tc.inputFiles.length - 1) return;
    commit(() => {
      for (const k of dir < 0 ? ks : ks.slice().reverse()) {
        for (const key of ['inputFiles', 'outputFiles']) [tc[key][k], tc[key][k + dir]] = [tc[key][k + dir], tc[key][k]];
      }
      sel.cases = new Set(ks.map((k) => `${sub}:${k + dir}`));
    });
  };
  const removeSel = () => {
    if (!sel.subs.size && !sel.cases.size) return;
    commit(() => {
      const byCase = new Map();
      for (const x of sel.cases) { const [i, k] = x.split(':').map(Number); if (!byCase.has(i)) byCase.set(i, new Set()); byCase.get(i).add(k); }
      const items = keep().filter((_, i) => !sel.subs.has(i)).map((it) => {
        const drop = byCase.get(it.from[0]);
        if (!drop) return it;
        const tc = clone(it.tc);
        tc.inputFiles = tc.inputFiles.filter((_, k) => !drop.has(k));
        tc.outputFiles = tc.outputFiles.filter((_, k) => !drop.has(k));
        return { tc, from: it.from };
      });
      cases = rebuild(items);
      sel = { subs: new Set(), cases: new Set() };
    });
  };
  const merge = () => {
    const s = selectedSubs();
    if (s.length < 2) return toast('请选择至少两个子任务', 'error');
    commit(() => {
      const first = s[0];
      const merged = clone(cases[first]);
      for (const i of s.slice(1)) {
        merged.fullScore += cases[i].fullScore;
        merged.inputFiles.push(...cases[i].inputFiles);
        merged.outputFiles.push(...cases[i].outputFiles);
      }
      const items = [];
      cases.forEach((tc, i) => {
        if (i === first) items.push({ tc: merged, from: s });
        else if (!s.includes(i)) items.push({ tc, from: [i] });
      });
      cases = rebuild(items);
      sel = { subs: new Set([first]), cases: new Set() };
    });
  };
  const split = () => {
    const s = selectedSubs().filter((i) => cases[i].inputFiles.length > 1);
    if (!s.length) return toast('所选子任务没有可拆分的测试点', 'error');
    commit(() => {
      const items = [];
      const newSel = new Set();
      cases.forEach((tc, i) => {
        if (!s.includes(i)) { items.push({ tc, from: [i] }); return; }
        const n = tc.inputFiles.length;
        const base = n - (tc.fullScore % n);   // first `base` pieces get floor, the rest ceil (as in LemonLime)
        tc.inputFiles.forEach((f, k) => {
          newSel.add(items.length);
          const points = Number.isInteger(tc.fullScore) ? Math.floor(tc.fullScore / n) + (k >= base ? 1 : 0) : k + 1 === n ? tc.fullScore - (tc.fullScore / n) * k : tc.fullScore / n;
          items.push({ tc: { ...tc, fullScore: points, inputFiles: [f], outputFiles: [tc.outputFiles[k]] }, from: [i] });
        });
      });
      cases = rebuild(items);
      sel = { subs: newSel, cases: new Set() };
    });
  };
  const addSub = () => commit(() => {
    const s = selectedSubs();
    const at = s.length ? s[s.length - 1] + 1 : cases.length;
    const items = keep();
    const tc = s.length ? { ...clone(cases[s[s.length - 1]]), inputFiles: [''], outputFiles: [''], dependenceSubtask: [] } : { ...newCase(), inputFiles: [''], outputFiles: [''] };
    items.splice(at, 0, { tc, from: [] });
    cases = rebuild(items);
    sel = { subs: new Set([at]), cases: new Set() };
  });
  const addCase = () => {
    const s = selectedSubs();
    const target = s.length ? s[s.length - 1] : [...sel.cases].length ? +[...sel.cases][0].split(':')[0] : -1;
    if (target < 0) return toast('先选择子任务', 'error');
    commit(() => {
      cases[target].inputFiles.push('');
      cases[target].outputFiles.push('');
      sel = { subs: new Set(), cases: new Set([`${target}:${cases[target].inputFiles.length - 1}`]) };
    });
  };
  const moveCasesTo = (target) => {
    const list = [...sel.cases].map((x) => x.split(':').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (!list.length) return;
    commit(() => {
      const moved = [];
      const drop = new Map();
      for (const [i, k] of list) { moved.push([cases[i].inputFiles[k], cases[i].outputFiles[k]]); if (!drop.has(i)) drop.set(i, new Set()); drop.get(i).add(k); }
      for (const [i, ks] of drop) {
        cases[i].inputFiles = cases[i].inputFiles.filter((_, k) => !ks.has(k));
        cases[i].outputFiles = cases[i].outputFiles.filter((_, k) => !ks.has(k));
      }
      const start = cases[target].inputFiles.length;
      for (const [a, b] of moved) { cases[target].inputFiles.push(a); cases[target].outputFiles.push(b); }
      const emptied = [...drop.keys()].filter(i => i !== target && !cases[i].inputFiles.length);
      for (const i of emptied) cases[target].fullScore += cases[i].fullScore;
      const items = keep().filter((_, i) => !emptied.includes(i));
      const nextTarget = items.findIndex(item => item.from[0] === target);
      items[nextTarget].from.push(...emptied);
      cases = rebuild(items);
      sel = { subs: new Set(), cases: new Set(moved.map((_, n) => `${nextTarget}:${start + n}`)) };
    });
  };
  const moveSubsBefore = (target) => {
    const s = selectedSubs();
    if (!s.length || s.includes(target)) return;
    commit(() => {
      const items = keep();
      const moving = s.map((i) => items[i]);
      const rest = items.filter((_, i) => !sel.subs.has(i));
      let at = target === cases.length ? rest.length : rest.indexOf(items[target]);
      rest.splice(at, 0, ...moving);
      cases = rebuild(rest);
      sel.subs = new Set(moving.map((m) => rest.indexOf(m)));
    });
  };
  const batch = () => {
    const selected = selectedSubs();
    const targets = selected.length ? selected : cases.map((_, i) => i);
    if (!targets.length) return;
    const mk = (label, value) => {
      const c = h('input', { type: 'checkbox' });
      const v = h('input', { type: 'number', value, oninput: () => { c.checked = true; } });
      return { c, v, row: field(label, h('div', { class: 'row' }, c, v)) };
    };
    const t0 = cases[targets[0]];
    const sc = mk('分值', t0.fullScore), tl = mk('时限 ms', t0.timeLimit), ml = mk('内存 MiB', t0.memoryLimit), tot = mk('总分平均分配', '');
    const apply = () => {
      if ([sc, tot].some(item => item.c.checked && (!Number.isFinite(+item.v.value) || +item.v.value < 0))
        || [tl, ml].some(item => item.c.checked && (!Number.isInteger(+item.v.value) || +item.v.value <= 0))) {
        toast('分值须为非负数，时限和内存须为正整数', 'error'); return false;
      }
      commit(() => {
        const total = +tot.v.value, n = targets.length, per = Number.isInteger(total) ? Math.floor(total / n) : total / n;
        targets.forEach((i, j) => {
          if (sc.c.checked) cases[i].fullScore = +sc.v.value;
          if (tl.c.checked) cases[i].timeLimit = +tl.v.value;
          if (ml.c.checked) cases[i].memoryLimit = +ml.v.value;
          if (tot.c.checked) cases[i].fullScore = Number.isInteger(total) ? per + (j < total - per * n ? 1 : 0) : j + 1 === n ? total - per * j : per;
        });
      });
    };
    const body = h('div', { class: 'form-grid', style: { gridTemplateColumns: '110px 1fr' } }, sc.row, tl.row, ml.row, tot.row);
    const applyAndSave = async close => { if (apply() !== false) { close(true); await save(); } };
    const dialog = modal({
      title: selected.length ? `修改 ${targets.length} 个子任务` : `修改全部 ${targets.length} 个子任务`,
      body,
      buttons: [{ label: '取消' }, { label: '应用', primary: true, onClick: apply }],
      onSaveKey: applyAndSave,
    });
    body.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); event.stopPropagation(); applyAndSave(dialog.close).catch(fail); }
    });
  };

  // Clicking a cell (not its input) only changes the row selection: with Shift/Ctrl the browser would
  // otherwise extend a text selection over the inputs in between.
  const noTextSelect = (e) => {
    e.preventDefault();
    if (document.activeElement && document.activeElement.tagName === 'INPUT' && tbody.contains(document.activeElement)) document.activeElement.blur();
    const s = window.getSelection();
    if (s && s.rangeCount) s.removeAllRanges();
  };

  // ---------- selection ----------
  const flatCases = () => cases.flatMap((tc, i) => tc.inputFiles.map((_, k) => `${i}:${k}`));
  const selectedData = () => sel.cases.size ? [...sel.cases] : flatCases().filter(key => sel.subs.has(+key.split(':')[0]));
  const editData = () => {
    const keys = selectedData();
    if (!keys.length) return;
    const rows = keys.map(key => {
      const [i, k] = key.split(':').map(Number);
      const input = h('input', { class: 'mono', value: cases[i].inputFiles[k], list: 'datafiles', 'aria-label': '输入文件' });
      const output = h('input', { class: 'mono', value: cases[i].outputFiles[k], list: 'datafiles', 'aria-label': '输出文件' });
      return { i, k, input, output };
    });
    const apply = () => commit(() => {
      for (const row of rows) { cases[row.i].inputFiles[row.k] = row.input.value; cases[row.i].outputFiles[row.k] = row.output.value; }
    });
    modal({ title: keys.length === 1 ? '修改测试点' : `修改 ${keys.length} 个测试点`,
      body: h('table', { class: 'grid boxed' }, h('thead', null, h('tr', null, h('th', null, '测试点'), h('th', null, '输入文件'), h('th', null, '输出文件'))),
        h('tbody', null, rows.map(row => h('tr', null, h('td', null, `${row.i + 1}:${row.k + 1}`), h('td', null, row.input), h('td', null, row.output))))),
      buttons: [{ label: '取消' }, { label: '应用', primary: true, onClick: apply }],
      onSaveKey: async (close) => { apply(); close(true); await save(); },
    });
  };
  const clickSub = (i, e) => {
    sel.cases = new Set();
    if (e.shiftKey && anchor && anchor.type === 'sub') {
      const [a, b] = [Math.min(anchor.i, i), Math.max(anchor.i, i)];
      if (!(e.ctrlKey || e.metaKey)) sel.subs = new Set();
      for (let x = a; x <= b; x++) sel.subs.add(x);
    } else if (e.ctrlKey || e.metaKey) {
      if (sel.subs.has(i)) sel.subs.delete(i); else sel.subs.add(i);
      anchor = { type: 'sub', i };
    } else { sel.subs = new Set([i]); anchor = { type: 'sub', i }; }
    paint();
  };
  const clickCase = (key, e) => {
    sel.subs = new Set();
    const flat = flatCases();
    if (e.shiftKey && anchor && anchor.type === 'case') {
      const [a, b] = [flat.indexOf(anchor.key), flat.indexOf(key)].sort((x, y) => x - y);
      if (!(e.ctrlKey || e.metaKey)) sel.cases = new Set();
      for (let x = a; x <= b; x++) sel.cases.add(flat[x]);
    } else if (e.ctrlKey || e.metaKey) {
      if (sel.cases.has(key)) sel.cases.delete(key); else sel.cases.add(key);
      anchor = { type: 'case', key };
    } else { sel.cases = new Set([key]); anchor = { type: 'case', key }; }
    paint();
  };

  let selectionDrag = null;
  const startSelection = (e, type, key) => {
    if (e.button !== 0 || e.target.closest('.tcm-grip') || (e.target.tagName === 'INPUT' && !e.target.readOnly)) return;
    noTextSelect(e);
    const base = e.ctrlKey || e.metaKey ? new Set(type === 'sub' ? sel.subs : sel.cases) : new Set();
    const origin = e.shiftKey && anchor?.type === type ? (type === 'sub' ? anchor.i : anchor.key) : key;
    if (type === 'sub') clickSub(key, e); else clickCase(key, e);
    selectionDrag = { type, origin, base, last: key };
  };
  const extendSelection = e => {
    if (!selectionDrag) return;
    if (!(e.buttons & 1)) { selectionDrag = null; return; }
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('td');
    if (!cell || !tbody.contains(cell)) return;
    const drag = selectionDrag;
    const key = drag.type === 'sub' ? +(cell.dataset.sub ?? cell.closest('tr').dataset.case?.split(':')[0]) : cell.closest('tr').dataset.case;
    if (key === undefined || Number.isNaN(key) || key === drag.last) return;
    drag.last = key;
    const order = drag.type === 'sub' ? cases.map((_, i) => i) : flatCases();
    const [a, b] = [order.indexOf(drag.origin), order.indexOf(key)].sort((x, y) => x - y);
    if (a < 0) return;
    const selected = new Set([...drag.base, ...order.slice(a, b + 1)]);
    sel = drag.type === 'sub' ? { subs: selected, cases: new Set() } : { subs: new Set(), cases: selected };
    window.getSelection()?.removeAllRanges();
    e.preventDefault(); paint();
    const bounds = wrap.getBoundingClientRect();
    if (e.clientY > bounds.bottom - 24) wrap.scrollTop += 20;
    else if (e.clientY < bounds.top + 24) wrap.scrollTop -= 20;
  };
  const endSelection = () => { selectionDrag = null; };
  const inlineEdit = (input) => {
    input.readOnly = true;
    input.addEventListener('blur', () => { input.readOnly = true; });
    input.addEventListener('keydown', e => {
      if (e.key === 'F2') { e.preventDefault(); input.readOnly = false; }
      else if (e.key === 'Enter' || e.key === 'Escape') input.blur();
    });
    return input;
  };

  // ---------- rendering ----------
  const tbody = h('tbody');
  const info = h('span', { class: 'tcm-foot-info' });
  const btn = {};
  const mkBtn = (key, label, fn, title) => (btn[key] = h('button', { class: 'small', onclick: fn, title }, label));
  const toolbar = h('div', { class: 'tcm-toolbar' },
    mkBtn('addSub', '＋ 子任务', addSub), mkBtn('addCase', '＋ 测试点', addCase),
    h('div', { class: 'sep' }),
    mkBtn('up', '上移', () => moveSubs(-1), 'Alt+↑'), mkBtn('down', '下移', () => moveSubs(1), 'Alt+↓'),
    mkBtn('merge', '合并子任务', merge), mkBtn('split', '拆分子任务', split),
    mkBtn('batch', '批量修改', batch), mkBtn('moveTo', '绑定到…', (e) => menuBelow(e.currentTarget, cases.map((tc, i) => ({ label: `子任务 #${i + 1}`, count: `${tc.inputFiles.length} 点`, onClick: () => moveCasesTo(i) })))),
    h('div', { class: 'sep' }),
    h('button', { class: 'small danger', onclick: removeSel, title: 'Delete' }, '删除'),
    h('div', { class: 'right row' }, mkBtn('undo', '↶ 撤销', doUndo, 'Ctrl+Z'), mkBtn('redo', '↷ 重做', doRedo, 'Ctrl+Y')));

  const numInput = (i, key, cls = 'num') => inlineEdit(h('input', {
    type: 'number', step: key === 'fullScore' ? 'any' : 1, class: cls, value: cases[i][key],
    onfocus: snapshotOnce, oninput: (e) => { cases[i][key] = +e.target.value; updateInfo(); },
  }));
  let focusSnap = false;
  function snapshotOnce() { if (!focusSnap) { snapshot(); focusSnap = true; setTimeout(() => { focusSnap = false; }, 1500); } }
  const pathInput = (i, k, key) => {
    const inp = inlineEdit(h('input', {
      type: 'text', class: 'path mono' + (cases[i][key][k] && !dataSet.has(cases[i][key][k]) ? ' missing' : ''), value: cases[i][key][k], list: 'datafiles',
      title: cases[i][key][k] && !dataSet.has(cases[i][key][k]) ? '文件不存在' : '',
      onfocus: snapshotOnce,
      oninput: (e) => { cases[i][key][k] = e.target.value; e.target.classList.toggle('missing', !!e.target.value && !dataSet.has(e.target.value)); updateInfo(); },
    }));
    return inp;
  };
  const depInput = (i) => inlineEdit(h('input', {
    type: 'text', class: 'num', value: cases[i].dependenceSubtask.join(','), placeholder: i ? '—' : '', disabled: i === 0, title: '依赖的测试点编号',
    onfocus: snapshotOnce,
    oninput: (e) => {
      const list = e.target.value.split(/[\s,，;]+/).filter(Boolean).map(Number);
      const ok = list.every((x) => Number.isInteger(x) && x >= 1 && x <= i);
      e.target.classList.toggle('missing', !ok);
      if (ok) cases[i].dependenceSubtask = [...new Set(list)].sort((a, b) => a - b);
    },
  }));

  let dragInfo = null;
  function draw() {
    tbody.innerHTML = '';
    cases.forEach((tc, i) => {
      const n = Math.max(1, tc.inputFiles.length);
      const subCell = (content, extra = {}) => {
        const td = h('td', { class: 'sub', rowspan: n, 'data-sub': i, ...extra }, content);
        td.addEventListener('mousedown', e => startSelection(e, 'sub', i));
        return td;
      };
      for (let k = 0; k < n; k++) {
        const row = h('tr', { class: 'case' + (k === 0 ? ' group-start' : '') + (i % 2 ? ' group-alt' : '') });
        if (k === 0) {
          const grip = h('span', { class: 'tcm-grip', draggable: 'true', title: '拖动排序' }, '⠿');
          const handle = subCell(h('div', { class: 'tcm-subhead' }, grip, h('span', { class: 'idx' }, '#' + (i + 1)), h('span', { class: 'muted small-text' }, tc.inputFiles.length + ' 点')));
          grip.addEventListener('dragstart', (e) => { endSelection(); if (!sel.subs.has(i)) clickSub(i, {}); dragInfo = { type: 'sub' }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'sub'); });
          row.append(handle, subCell(numInput(i, 'fullScore')), subCell(numInput(i, 'timeLimit')), subCell(numInput(i, 'memoryLimit')), subCell(depInput(i)));
          row.dataset.subStart = i;
        }
        const key = `${i}:${k}`;
        if (tc.inputFiles.length) {
          const grip = h('span', { class: 'tcm-grip', draggable: 'true', title: '拖动绑定' }, '⠿');
          const idx = h('td', { class: 'c center muted' }, grip, k + 1);
          grip.addEventListener('dragstart', (e) => { endSelection(); if (!sel.cases.has(key)) clickCase(key, {}); dragInfo = { type: 'case' }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'case'); });
          const c1 = h('td', { class: 'c' }, pathInput(i, k, 'inputFiles'));
          const c2 = h('td', { class: 'c' }, pathInput(i, k, 'outputFiles'));
          for (const td of [idx, c1, c2]) td.addEventListener('mousedown', e => startSelection(e, 'case', key));
          row.append(idx, c1, c2);
          row.dataset.case = key;
        } else row.append(h('td', { colspan: 3, class: 'muted small-text c' }, '暂无测试点'));
        row.addEventListener('dragover', (e) => { if (!dragInfo) return; e.preventDefault(); tbody.querySelectorAll('.tcm-drop-before').forEach((x) => x.classList.remove('tcm-drop-before')); const start = tbody.querySelector(`tr[data-sub-start="${i}"]`); if (start) start.classList.add('tcm-drop-before'); });
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          tbody.querySelectorAll('.tcm-drop-before').forEach((x) => x.classList.remove('tcm-drop-before'));
          if (!dragInfo) return;
          if (dragInfo.type === 'sub') moveSubsBefore(i); else moveCasesTo(i);
          dragInfo = null;
        });
        tbody.appendChild(row);
      }
    });
    // drop zone at the end
    const end = h('tr', null, h('td', { colspan: 8, class: 'muted small-text center', style: { padding: '8px' } }, cases.length ? '移到末尾' : '暂无子任务'));
    end.addEventListener('dragover', (e) => { if (dragInfo && dragInfo.type === 'sub') e.preventDefault(); });
    end.addEventListener('drop', (e) => { e.preventDefault(); if (dragInfo && dragInfo.type === 'sub') moveSubsBefore(cases.length); dragInfo = null; });
    tbody.appendChild(end);
    paint();
  }
  function paint() {
    const s = selectedSubs();
    tbody.querySelectorAll('td.sub').forEach((td) => td.classList.toggle('selected', s.includes(+td.dataset.sub)));
    tbody.querySelectorAll('tr.case').forEach((tr) => tr.classList.toggle('selected', !!tr.dataset.case && (sel.cases.has(tr.dataset.case) || sel.subs.has(+tr.dataset.case.split(':')[0]))));
    btn.up.disabled = !(sel.cases.size || s.length && s[0] > 0);
    btn.down.disabled = !(sel.cases.size || s.length && s[s.length - 1] < cases.length - 1);
    btn.merge.disabled = s.length < 2;
    btn.split.disabled = !s.some((i) => cases[i].inputFiles.length > 1);
    btn.addCase.disabled = !s.length && !sel.cases.size;
    btn.moveTo.disabled = !sel.cases.size;
    btn.undo.disabled = !undo.length;
    btn.redo.disabled = !redo.length;
    btn.batch.textContent = s.length ? `修改子任务（${s.length}）` : '修改全部子任务';
    updateInfo();
  }
  function updateInfo() {
    const total = cases.reduce((a, tc) => a + (+tc.fullScore || 0), 0);
    const files = cases.reduce((a, tc) => a + tc.inputFiles.length, 0);
    const missing = cases.reduce((a, tc) => a + [...tc.inputFiles, ...tc.outputFiles].filter((f) => f && !dataSet.has(f)).length, 0);
    const empty = cases.reduce((a, tc) => a + [...tc.inputFiles, ...tc.outputFiles].filter((f) => !f).length, 0);
    info.textContent = `${cases.length} 个子任务 · ${files} 个测试点 · 总分 ${scoreText(total)}` + (missing ? ` · ${missing} 个文件不存在` : '') + (empty ? ` · ${empty} 个路径为空` : '') + (JSON.stringify(cases) !== original ? ' · 未保存' : '');
  }

  const table = h('table', { class: 'tcm-table' },
    h('thead', null, h('tr', null, h('th', { style: { width: '110px' } }, '子任务'), h('th', null, '分值'), h('th', null, '时限 ms'), h('th', null, '内存 MiB'), h('th', null, '依赖'), h('th', { style: { width: '54px' } }, '点'), h('th', null, '输入文件'), h('th', null, '输出文件'))),
    tbody);
  const wrap = h('div', { class: 'tcm-wrap' }, table);
  wrap.addEventListener('dragend', () => { dragInfo = null; tbody.querySelectorAll('.tcm-drop-before').forEach(row => row.classList.remove('tcm-drop-before')); });
  tbody.addEventListener('dblclick', e => {
    const input = e.target.closest('td')?.querySelector('input');
    if (!input || input.disabled) return;
    input.readOnly = false; input.focus(); if (input.type === 'text') input.select();
  });
  tbody.addEventListener('contextmenu', e => {
    const cell = e.target.closest('td'); if (!cell) return;
    e.preventDefault(); endSelection();
    const key = cell.closest('tr').dataset.case, sub = +(cell.dataset.sub ?? key?.split(':')[0]);
    if (Number.isNaN(sub)) return;
    if (cell.classList.contains('sub')) { if (!selectedSubs().includes(sub)) clickSub(sub, {}); }
    else if (key && !sel.cases.has(key) && !sel.subs.has(sub)) clickCase(key, {});
    showMenu(e.clientX, e.clientY, [
      { label: selectedData().length > 1 ? '批量修改测试点…' : '修改测试点…', disabled: !selectedData().length, onClick: editData },
      { label: '修改子任务…', onClick: batch },
      { label: '绑定到子任务…', disabled: !sel.cases.size, onClick: () => showMenu(e.clientX, e.clientY, cases.map((tc, i) => ({ label: `#${i + 1}`, onClick: () => moveCasesTo(i) }))) },
      'sep', { label: '合并子任务', disabled: selectedSubs().length < 2, onClick: merge },
      { label: '拆分子任务', disabled: !selectedSubs().some(i => cases[i].inputFiles.length > 1), onClick: split },
      { label: '上移', onClick: () => moveSubs(-1) }, { label: '下移', onClick: () => moveSubs(1) },
      'sep', { label: '新增子任务', onClick: addSub }, { label: '新增测试点', onClick: addCase },
      { label: sel.cases.size ? '删除测试点' : '删除子任务', danger: true, onClick: removeSel },
    ]);
  });
  document.addEventListener('mousemove', extendSelection);
  document.addEventListener('mouseup', endSelection);
  const save = async () => {
    const empty = cases.some((tc) => tc.inputFiles.some((f, k) => !f || !tc.outputFiles[k]));
    if (empty && !await confirmDlg('有数据路径为空，仍要保存吗？', '保存', false)) return false;
    try {
      await saveTask(taskIndex, { testCases: cases });
      original = JSON.stringify(cases);
      updateInfo();
      toast('测试点已保存');
      rerenderTasks();
      return true;
    } catch (e) { fail(e); return false; }
  };
  const keyHandler = (e) => {
    if (dlg && $('#modal-root').lastElementChild !== dlg.el.parentNode) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); save().then((ok) => ok && dlg.close(true)); return; }
    if (typing(e)) return;
    if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); }
    else if (ctrl && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); doRedo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveSubs(e.key === 'ArrowUp' ? -1 : 1); }
    else if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = { subs: new Set(cases.map((_, i) => i)), cases: new Set() }; paint(); }
  };
  const dlg = modal({
    title: `测试点管理 · ${task.problemTitle}`,
    body: h('div', { class: 'tcm' }, toolbar, wrap,
      h('div', { class: 'row', style: { marginTop: '8px' } }, info, h('span', { class: 'right muted small-text' }, '拖动选择 · 双击编辑 · 右键操作'))),
    buttons: [{ label: '取消' }, { label: '保存', primary: true, onClick: save }],
    beforeClose: async () => JSON.stringify(cases) === original || confirmDlg('放弃对测试点的修改？', '放弃'),
    onClose: () => { document.removeEventListener('keydown', keyHandler, true); document.removeEventListener('mousemove', extendSelection); document.removeEventListener('mouseup', endSelection); },
  });
  document.addEventListener('keydown', keyHandler, true);
  draw();
}

// ---------------------------------------- results tab (ResultViewer) ------------------------
function remapResultTasks(remap) {
  const key = value => {
    if (!value || value.endsWith('|*')) return value;
    const divider = value.lastIndexOf('|'), index = remap(Number(value.slice(divider + 1)));
    return index < 0 ? null : value.slice(0, divider + 1) + index;
  };
  S.resultSel = new Set([...S.resultSel].map(key).filter(Boolean));
  S.resultAnchor = key(S.resultAnchor);
  S.resultDrag = null;
  if (S.judgeTasks) S.judgeTasks = new Set([...S.judgeTasks].map(remap).filter(index => index >= 0));
  if (S.resultSort.key.startsWith('task:')) {
    const index = remap(Number(S.resultSort.key.slice(5)));
    S.resultSort = index < 0 ? { key: 'total', direction: -1 } : { ...S.resultSort, key: 'task:' + index };
  }
}

function computeRanks(contestants) {
  const sorted = contestants.filter((c) => c.totalScore !== -1).map((c) => [-c.totalScore, c.name]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
  const rank = {};
  sorted.forEach((x, i) => { rank[x[1]] = i > 0 && x[0] === sorted[i - 1][0] ? rank[sorted[i - 1][1]] : i; });
  return rank;
}

// A click selects one cell or deselects it if already selected; Ctrl/⌘-click adds or
// removes one, Shift-click selects the rectangle from the last clicked cell, dragging selects a rectangle
// (Ctrl/⌘ + drag adds it). The name column stands for the whole row. A right click on a cell outside the
// selection selects it, then opens onMenu(event). Returns bind(td, row, col), with bind.selectAll().
function resultGridSelection(list, onChange, onMenu) {
  const cells = new Map(); // key -> td
  const keyOf = (r, col) => list[r].name + '|' + (col < 0 ? '*' : col);
  const posOf = (key) => {
    const i = key.lastIndexOf('|');
    const r = list.findIndex((x) => x.name === key.slice(0, i));
    return r < 0 ? null : { r, col: key.slice(i + 1) === '*' ? -1 : +key.slice(i + 1) };
  };
  const rect = (a, b) => {
    const keys = [];
    for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
      if (a.col < 0 || b.col < 0) keys.push(keyOf(r, -1));
      else for (let col = Math.min(a.col, b.col); col <= Math.max(a.col, b.col); col++) keys.push(keyOf(r, col));
    }
    return keys;
  };
  const select = (base, keys) => {
    S.resultSel = new Set(base);
    for (const k of keys) S.resultSel.add(k);
    for (const [k, td] of cells) { td.classList.toggle('selected', S.resultSel.has(k)); td.setAttribute('aria-selected', String(S.resultSel.has(k))); }
    onChange();
  };
  const bind = (td, r, col) => {
    const key = keyOf(r, col);
    cells.set(key, td);
    td.classList.toggle('selected', S.resultSel.has(key));
    td.setAttribute('aria-selected', String(S.resultSel.has(key)));
    td.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!S.resultSel.has(key)) {
        S.resultAnchor = key;
        select([], [key]);
      }
      onMenu(e);
    });
    td.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // no text selection
      window.getSelection()?.removeAllRanges();
      const add = e.ctrlKey || e.metaKey;
      const anchor = S.resultAnchor && posOf(S.resultAnchor);
      const before = new Set(add ? S.resultSel : []);
      if (e.shiftKey && anchor) {
        select(before, rect(anchor, { r, col })); // the anchor stays where it was
        S.resultDrag = { start: anchor, base: before, rect, select };
        return;
      }
      S.resultAnchor = key;
      if (S.resultSel.has(key) && (add || S.resultSel.size === 1)) {
        const remaining = new Set(S.resultSel);
        remaining.delete(key);
        select(remaining, []);
      } else select(before, [key]);
      S.resultDrag = { start: { r, col }, base: add ? new Set(S.resultSel) : before, rect, select };
    });
    td.addEventListener('mouseenter', (e) => {
      const d = S.resultDrag;
      if (!d || !(e.buttons & 1)) return;
      d.select(d.base, d.rect(d.start, { r, col }));
    });
  };
  bind.selectAll = () => select([], list.map((_, r) => keyOf(r, -1)));
  return bind;
}
window.addEventListener('mouseup', () => { S.resultDrag = null; });

// Ctrl+S on a contest page: save pending edits now (task and subtask settings are saved automatically).
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || !location.hash.startsWith('#/contest/')) return;
  if ($('#modal-root').childElementCount) return; // dialogs handle it themselves
  e.preventDefault();
  LemonAutosave.flushAll().then(() => toast('已保存')).catch(fail);
});

// Keyboard shortcuts of the task tree and the results table (as in LemonLime), while that page is shown.
document.addEventListener('keydown', (e) => {
  const v = S.pageKeys;
  if (!v || !document.body.contains(v.root)) return;
  if (S.menu || $('#modal-root').childElementCount || typing(e)) return;
  v.keydown(e);
});

// The tasks the judge buttons of the results page work on (null: all of them).
const judgeTaskList = () => S.contest.tasks.map((_, i) => i).filter(i => !S.judgeTasks || S.judgeTasks.has(i));
const judgeScope = () => (S.judgeTasks && judgeTaskList().length < S.contest.tasks.length ? { tasks: judgeTaskList() } : {});

function taskScopeLabel() {
  const c = S.contest, list = judgeTaskList();
  if (list.length === c.tasks.length) return '全部题目';
  if (!list.length) return '未选题目';
  const names = list.map(i => c.tasks[i].problemTitle || c.tasks[i].sourceFileName);
  return names.join('、').length <= 16 ? names.join('、') : `${list.length} / ${c.tasks.length} 题`;
}

// Multi-select of the judged tasks, as a compact popover with check boxes.
function taskScopePicker(onChange) {
  const c = S.contest;
  const label = h('span', { class: 'scope-label' }, taskScopeLabel());
  const button = h('button', { class: 'scope-button', 'data-judge-scope': true, title: '评测哪些题目', disabled: c.archived || !c.tasks.length }, label, h('span', { class: 'scope-caret' }));
  const open = () => {
    const boxes = [];
    const allBox = h('input', { type: 'checkbox' });
    const sync = () => {
      const n = judgeTaskList().length;
      allBox.checked = n === c.tasks.length;
      allBox.indeterminate = n > 0 && n < c.tasks.length;
      boxes.forEach((box, i) => { box.checked = !S.judgeTasks || S.judgeTasks.has(i); });
      label.textContent = taskScopeLabel();
      onChange();
    };
    const set = (next) => { S.judgeTasks = next.size === c.tasks.length ? null : next; sync(); };
    allBox.addEventListener('change', () => set(new Set(allBox.checked ? c.tasks.map((_, i) => i) : [])));
    const rows = c.tasks.map((task, i) => {
      const box = h('input', { type: 'checkbox', 'data-judge-task': i });
      box.addEventListener('change', () => {
        const next = new Set(judgeTaskList());
        if (box.checked) next.add(i); else next.delete(i);
        set(next);
      });
      boxes.push(box);
      return h('label', { class: 'scope-item' }, box, h('span', { class: 'grow' }, task.problemTitle || '(未命名)'), h('span', { class: 'muted mono' }, task.sourceFileName));
    });
    const popup = h('div', { class: 'menu scope-menu' },
      h('label', { class: 'scope-item scope-all' }, allBox, h('span', { class: 'grow' }, '全部题目')),
      h('div', { class: 'msep' }),
      h('div', { class: 'scope-list' }, rows));
    sync();
    popupBelow(button, popup);
  };
  button.addEventListener('click', () => (S.menu && S.menu.classList.contains('scope-menu') ? closeMenu() : open()));
  return button;
}

// Re-render the results tab in place: the scroll position stays and nothing flickers.
function rerenderResults(options = {}) {
  const page = $('.tabpage');
  if (!page || !location.hash.includes('/results') || !S.contest) return;
  // not in the middle of a drag selection: try again when it is done
  if (S.resultDrag) { setTimeout(() => rerenderResults(options), 300); return; }
  const wrap = page.querySelector('.results-wrap');
  const pageTop = page.scrollTop, windowTop = window.scrollY;
  const top = wrap ? wrap.scrollTop : 0, left = wrap ? wrap.scrollLeft : 0;
  const next = h('div');
  renderResultsTab(next, options);
  page.replaceChildren(...next.childNodes);
  const fresh = page.querySelector('.results-wrap');
  if (fresh) { fresh.scrollTop = top; fresh.scrollLeft = left; }
  page.scrollTop = pageTop; window.scrollTo(window.scrollX, windowTop);
}

function renderResultsTab(page, options = {}) {
  const c = S.contest;
  const admin = isAdmin(), editable = admin && !c.archived;
  if (S.resultSort.key.startsWith('task:') && +S.resultSort.key.slice(5) >= c.tasks.length) S.resultSort = { key: 'total', direction: -1 };
  if (S.judgeTasks) S.judgeTasks = new Set([...S.judgeTasks].filter(i => i < c.tasks.length));
  const names = new Set(c.contestants.map(contestant => contestant.name));
  for (const key of S.resultSel) {
    const divider = key.lastIndexOf('|'), column = key.slice(divider + 1);
    if (!names.has(key.slice(0, divider)) || column !== '*' && (!/^\d+$/.test(column) || +column >= c.tasks.length)) S.resultSel.delete(key);
  }
  const judging = c.busy; // being judged or queued: no editing (judging can still be queued)
  const exportMenu = h('select', {
    'data-public-export': !admin,
    onchange: async (e) => {
      const v = e.target.value;
      e.target.value = '';
      if (!v) return;
      if (v === 'save') {
        if (!editable) return;
        try { const r = await api('GET', cpath() + '/export' + qs({ format: 'html', save: 1 })); toast('已保存到 ' + r.file); } catch (err) { fail(err); }
      } else if (v === 'view') {
        const w = window.open('', '_blank');
        try { const html = await api('GET', cpath() + '/export' + qs({ format: 'html', inline: 1 })); w.document.write(html); w.document.close(); } catch (err) { w.close(); fail(err); }
      } else download((admin ? cpath() : publicPath()) + '/export' + qs({ format: v }), 'result.' + v);
    },
  }, h('option', { value: '' }, '导出…'), h('option', { value: 'html' }, 'result.html'), admin ? h('option', { value: 'view' }, '在新窗口查看') : null,
  h('option', { value: 'htm' }, 'result.htm（精简）'), h('option', { value: 'csv' }, 'CSV'), editable ? h('option', { value: 'save' }, '保存到比赛文件夹') : null);

  const selectedList = () => {
    const map = new Map();
    for (const k of S.resultSel) {
      const divider = k.lastIndexOf('|'), name = k.slice(0, divider), t = k.slice(divider + 1);
      if (!map.has(name)) map.set(name, new Set());
      if (t === '*') c.tasks.forEach((_, i) => map.get(name).add(i)); else map.get(name).add(+t);
    }
    return [...map.entries()].map(([contestant, set]) => ({ contestant, tasks: [...set] }));
  };

  const deleteSelected = () => deleteContestants(selectedList().map((x) => x.contestant));
  // every judge button works on the tasks chosen in the picker on their left
  const judgeIn = (mode, items) => startJudge(mode, items, judgeScope());
  const noScope = () => !judgeTaskList().length;
  const selBtn = h('button', { class: 'primary', onclick: () => judgeIn('selected', selectedList()) }, '评测选中');
  const allBtn = h('button', { onclick: () => judgeIn('all') }, '全部');
  const unjudgedBtn = h('button', { onclick: () => judgeIn('unjudged') }, '未评测');
  const stateBtn = h('button', { onclick: (e) => rejudgeByStateMenu(e.currentTarget) }, '按状态重测', h('span', { class: 'scope-caret' }));
  const updateJudgeButtons = () => {
    selBtn.disabled = !editable || !S.resultSel.size || noScope();
    allBtn.disabled = stateBtn.disabled = !editable || !c.contestants.length || noScope();
    unjudgedBtn.disabled = !editable || noScope();
  };
  updateJudgeButtons();
  const delBtn = h('button', { class: 'danger', disabled: !editable || judging || !S.resultSel.size, onclick: deleteSelected }, '删除选中');
  page.appendChild(admin ? h('div', { class: 'toolbar' },
    h('button', { onclick: refreshContestants, disabled: !editable || judging }, '刷新选手'),
    h('div', { class: 'sep' }),
    taskScopePicker(updateJudgeButtons),
    selBtn, allBtn, unjudgedBtn, stateBtn,
    h('div', { class: 'sep' }),
    delBtn,
    h('button', { disabled: !editable || judging, onclick: cleanupFiles }, '整理文件'),
    h('div', { class: 'right' }, exportMenu)) : h('div', { class: 'toolbar' },
      h('span', { class: 'muted' }, c.archived ? '已存档，只读' : '公开结果'), h('span', { class: 'muted right' }, '双击查看结果详情'), exportMenu));

  if (!c.contestants.length) {
    page.appendChild(editable ? h('div', { class: 'empty' }, '暂无选手。把程序放到 ', h('code', null, 'source/<选手>/'), ' 后点“刷新选手”。') : h('div', { class: 'empty' }, '暂无结果'));
    return;
  }

  const rank = computeRanks(c.contestants);
  let list = LemonResultOrder.sort(c.contestants, S.resultSort.key, S.resultSort.direction);
  // While results come in, rows keep their places instead of jumping; new contestants go last.
  if (options.keepOrder && S.resultRows && S.resultRows.contest === c.name) {
    const at = new Map(S.resultRows.names.map((name, i) => [name, i]));
    list = list.slice().sort((a, b) => (at.get(a.name) ?? Infinity) - (at.get(b.name) ?? Infinity));
  }
  S.resultRows = { contest: c.name, names: list.map(ct => ct.name) };
  const sortHeader = (label, key) => h('th', { 'aria-sort': S.resultSort.key === key ? S.resultSort.direction > 0 ? 'ascending' : 'descending' : 'none' },
    h('button', { class: 'result-sort', 'data-result-sort': key, onclick: () => {
      S.resultSort = { key, direction: S.resultSort.key === key ? -S.resultSort.direction : key === 'name' ? 1 : -1 };
      rerenderResults();
      } }, label, sortIcon(S.resultSort.key === key ? S.resultSort.direction : 0)));
  const nf = hslOf(theme().nf), ce = hslOf(theme().ce);
  // ResultViewer::contextMenuEvent(): details (one contestant), judge, delete
  const resultMenu = (e) => {
    const sel = selectedList();
    const one = sel.length === 1 ? sel[0] : null;
    const cell = one && one.tasks.length === 1 && ![...S.resultSel].some((k) => k.endsWith('|*')) ? one.tasks[0] : -1;
    showMenu(e.clientX, e.clientY, [
      one ? { label: h('b', null, '详情'), kbd: '双击', onClick: () => showDetail(one.contestant, cell >= 0 ? cell : undefined) } : null,
      cell >= 0 && c.tasks[cell].taskType !== 1 ? { label: '源程序', onClick: () => showSource(one.contestant, cell) } : null,
      { label: sel.length > 1 ? `评测（${sel.length} 名选手）` : '评测', disabled: !editable || noScope(), onClick: () => judgeIn('selected', sel) },
      'sep',
      { label: sel.length > 1 ? `删除 ${sel.length} 名选手` : '删除选手', kbd: 'Delete', danger: true, disabled: !editable || judging, onClick: deleteSelected },
    ]);
  };
  const bind = admin ? resultGridSelection(list, () => {
    updateJudgeButtons();
    delBtn.disabled = !editable || judging || !S.resultSel.size;
  }, resultMenu) : () => {};
  const table = h('table', { class: 'grid results' },
    h('tr', null, h('th', null, '排名'), sortHeader('选手', 'name'), sortHeader('总分', 'total'),
      c.tasks.map((t, i) => sortHeader([t.problemTitle, h('span', { class: 'muted', style: { fontWeight: 400, marginLeft: '4px' } }, scoreText(t.totalScore))], 'task:' + i)),
      h('th', null, '用时 (s)'), h('th', null, '评测时间')),
    list.map((ct, row) => {
      const nameCell = h('td', { class: 'name', title: '双击查看详情' }, ct.name);
      bind(nameCell, row, -1);
      nameCell.addEventListener('dblclick', () => showDetail(ct.name));
      return h('tr', { 'data-contestant': ct.name },
        h('td', null, rank[ct.name] !== undefined ? rank[ct.name] + 1 : '—'),
        nameCell,
        h('td', { class: 'total', style: { background: ct.totalScore >= 0 ? colorGrand(ct.totalScore, c.totalScore) : '' } }, ct.totalScore >= 0 ? scoreText(ct.totalScore) : '—'),
        ct.tasks.map((r, j) => {
          let bg = '';
          if (r.score !== -1) {
            if (c.tasks[j].taskType !== 1 && r.compileState !== 0) bg = r.compileState === 1 ? nf : ce;
            else bg = colorPer(r.score, c.tasks[j].totalScore);
          }
          const failed = r.score !== -1 && c.tasks[j].taskType !== 1 && r.compileState !== 0;
          const td = h('td', {
            class: 'cell', style: { background: bg }, 'data-result-key': ct.name + '|' + j,
            title: r.score === -1 ? (!admin || r.submitted ? '未评测' : '未提交') : (failed ? COMPILE_STATE[r.compileState] : (r.sourceFile || '')),
          }, r.score === -1 ? h('span', { class: 'unjudged' + (r.submitted ? ' submitted' : '') }, !admin || r.submitted ? '未评测' : '未提交') : scoreText(r.score),
          failed ? h('span', { class: 'small-text', style: { opacity: 0.75, marginLeft: '5px' } }, COMPILE_ABBR[r.compileState]) : null);
          bind(td, row, j);
          td.addEventListener('dblclick', () => showDetail(ct.name, j));
          return td;
        }),
        h('td', { class: 'muted' }, ct.totalScore >= 0 ? (ct.totalUsedTime / 1000).toFixed(3) : '—'),
        h('td', { class: 'muted' }, ct.totalScore >= 0 ? ct.judgingTime : '—'));
    }));
  page.appendChild(h('div', { class: 'results-wrap' }, table,
    editable ? h('div', { class: 'legend' },
      h('span', null, h('i', { style: { background: nf } }), 'NS 未找到源程序'),
      h('span', null, h('i', { style: { background: ce } }), 'CE 等编译失败'),
      h('span', { class: 'right' }, '拖动或 Shift 框选 · Ctrl 多选 · 双击查看详情')) : null));
  S.pageKeys = admin ? {
    root: table,
    keydown: (e) => {
      if (e.key === 'Delete' && S.resultSel.size && !judging && editable) { e.preventDefault(); deleteSelected(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); bind.selectAll(); }
    },
  } : null;
}

async function rejudgeByStateMenu(anchor) {
  let sum;
  const scope = judgeScope();
  try { sum = await api('GET', cpath() + '/state-summary' + (scope.tasks ? qs({ tasks: scope.tasks.join(',') }) : '')); } catch (e) { return fail(e); }
  const item = (abbr, text, count, payload) => ({
    label: h('span', null, h('b', { style: { display: 'inline-block', minWidth: '52px' } }, abbr), text),
    count: count || 0, disabled: !count, onClick: () => startJudge('state', undefined, { ...payload, ...scope }),
  });
  menuBelow(anchor, [
    { head: '编译' },
    ...REJUDGE_COMPILE.map((s) => item(COMPILE_ABBR[s], COMPILE_STATE[s], sum.compile[s], { compileStates: [s] })),
    'sep',
    { head: '测试点结果' },
    ...REJUDGE_RESULT.map((s) => item(RESULT_ABBR[s], RESULT[s][0], sum.result[s], { resultStates: [s] })),
  ]);
}

async function refreshContestants() {
  try { S.contest = await api('POST', cpath() + '/refresh'); route(); toast(`${S.contest.contestants.length} 名选手`); } catch (e) { fail(e); }
}

async function deleteContestants(names) {
  const box = h('input', { type: 'checkbox' });
  let ok = false;
  await new Promise((resolve) => modal({
    title: `删除 ${names.length} 名选手`,
    body: h('div', null, h('p', { class: 'muted', style: { marginTop: 0 } }, names.join('、')), h('label', { class: 'inline' }, box, '同时删除选手文件夹')),
    buttons: [{ label: '取消' }, { label: '删除', danger: true, onClick: () => { ok = true; } }],
    onClose: resolve,
  }));
  if (!ok) return;
  try {
    for (const n of names) await api('DELETE', cpath() + '/contestants/' + enc(n) + qs({ deleteFiles: box.checked ? 1 : 0 }));
    S.resultSel.clear();
    route();
  } catch (e) { fail(e); }
}

async function cleanupFiles() {
  const backup = h('input', { type: 'checkbox', checked: true });
  let ok = false;
  await new Promise((resolve) => modal({
    title: '整理选手文件',
    body: h('div', { style: { maxWidth: '420px', lineHeight: 1.6 } },
      h('p', { style: { marginTop: 0 } }, '删除可执行文件，并把源程序按试题归入子文件夹。'),
      h('label', { class: 'inline' }, backup, '先备份 source')),
    buttons: [{ label: '取消' }, { label: '整理', primary: true, onClick: () => { ok = true; } }],
    onClose: resolve,
  }));
  if (!ok) return;
  try {
    const r = await api('POST', cpath() + '/cleanup', { backup: backup.checked });
    toast(`已整理 ${r.contestants} 名选手` + (r.backupFolder ? `，备份于 ${r.backupFolder}` : ''));
  } catch (e) { fail(e); }
}

async function showDetail(name, focusTask) {
  // DetailDialog
  const c = S.contest, admin = isAdmin();
  let d;
  try { d = await api('GET', (admin ? cpath(c.name) : publicPath(c.name)) + '/contestants/' + enc(name)); } catch (e) { return fail(e); }
  if (admin !== isAdmin() || c.name !== S.contest?.name) return;
  const body = h('div', { style: { minWidth: '700px' } });
  c.tasks.forEach((t, i) => {
    const det = d.details[i];
    const sec = h('div', { class: 'detail-task', id: 'detail-task-' + i });
    sec.appendChild(h('div', { class: 'row', style: { marginBottom: '8px' } }, h('h3', null, t.problemTitle),
      h('span', { class: 'muted' }, det.judged ? `${scoreText(det.taskScore)} / ${scoreText(t.totalScore)}` : '未评测'),
      det.sourceFile ? h('span', { class: 'muted small-text' }, det.sourceFile) : null,
      h('div', { class: 'right row' },
        admin && t.taskType !== 1 ? h('button', { class: 'small', onclick: () => showSource(name, i) }, '源程序') : null,
        admin && !c.archived ? h('button', { class: 'small', onclick: () => { dlg.close(true); startJudge('selected', [{ contestant: name, tasks: [i] }]); } }, '重测') : null)));
    body.appendChild(sec);
    if (!det.judged) return;
    if (t.taskType !== 1 && det.compileState !== 0) {
      sec.appendChild(h('div', { class: 'error-text' }, COMPILE_STATE[det.compileState]));
      if (det.compileMessage) sec.appendChild(h('pre', { class: 'compile-msg' }, det.compileMessage));
      return;
    }
    // Each subtask is one group (its # and score span the rows); every other group is tinted.
    const table = h('table', { class: 'grid detail-grid' },
      h('tr', null, h('th', { class: 'center first' }, '#'), h('th', null, '输入'), h('th', null, '结果'), h('th', null, '用时'), h('th', null, '内存'), h('th', { class: 'center' }, '得分')));
    det.inputFiles.forEach((files, j) => {
      const scores = det.score[j] || [];
      const tc = t.testCases[j];
      const minv = Math.min(...scores.slice(0, files.length));
      const dep = scores.length !== files.length && scores.length ? scores[scores.length - 1] : null;
      const span = 'center span' + (j === det.inputFiles.length - 1 ? ' last' : '');
      files.forEach((f, k) => {
        const msg = (det.message[j] || [])[k];
        table.appendChild(h('tr', { class: [k < files.length - 1 ? 'in-group' : '', j % 2 ? 'group-alt' : ''].filter(Boolean).join(' ') || null },
          k === 0 ? h('td', { rowspan: files.length, class: span + ' first' }, j + 1, dep !== null ? h('div', { class: 'muted small-text' }, dep >= 1000000 ? 'Pure' : dep < 0 ? 'Lost' : (dep / 10000).toFixed(1) + '%') : null) : null,
          h('td', { class: 'mono' }, f),
          h('td', null, resultTag(det.result[j][k]), msg ? h('div', { class: 'muted small-text', style: { whiteSpace: 'pre-wrap', maxWidth: '340px', marginTop: '3px' } }, msg) : null),
          h('td', null, fmtTime(det.timeUsed[j][k])),
          h('td', null, fmtMem(det.memoryUsed[j][k])),
          k === 0 ? h('td', { rowspan: files.length, class: span }, h('b', null, isFinite(minv) ? scoreText(minv) : 0), h('span', { class: 'muted' }, ' / ' + (tc ? scoreText(tc.fullScore) : '?'))) : null));
      });
    });
    sec.appendChild(table);
  });
  const dlg = modal({ title: `${name} · ${d.totalScore >= 0 ? scoreText(d.totalScore) + ' 分' : '未完成评测'}`, body, wide: '880px' });
  if (focusTask !== undefined) setTimeout(() => { const el = $('#detail-task-' + focusTask); if (el) el.scrollIntoView(); }, 50);
}

async function showSource(name, task) {
  if (!isAdmin()) return;
  const contest = S.contest;
  try {
    const r = await api('GET', cpath(contest.name) + '/contestants/' + enc(name) + '/source/' + task);
    if (!isAdmin() || S.contest?.name !== contest.name) return;
    modal({
      title: `${name} · ${S.contest.tasks[task].problemTitle}`,
      body: r.files.length ? r.files.map((f) => h('div', null,
        h('div', { class: 'row source-head' }, h('div', { class: 'section-title' }, f.name), h('button', { class: 'small right', 'data-copy-source': true, onclick: async event => {
          const button = event.currentTarget; button.disabled = true;
          try { await copySourceText(f.content); toast('已复制代码'); } catch (error) { fail(error); } finally { button.disabled = false; }
        } }, '复制代码')),
        h('pre', { class: 'source-view' }, f.content))) : h('div', { class: 'empty' }, '未找到源程序'),
    });
  } catch (e) { fail(e); }
}

async function copySourceText(text) {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; } } catch { /* HTTP/permissions: use the selection fallback. */ }
  const previous = document.activeElement, selection = window.getSelection();
  const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
  const area = h('textarea', { readonly: true, tabindex: '-1', 'aria-hidden': 'true', 'data-clipboard-copy': true, style: { position: 'fixed', left: '-10000px', top: '0' }, value: text });
  document.body.appendChild(area);
  try {
    area.focus({ preventScroll: true }); area.select();
    if (!document.execCommand('copy')) throw new Error('复制失败，请手动选择代码复制');
  } finally {
    area.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    if (selection) { selection.removeAllRanges(); for (const range of ranges) selection.addRange(range); }
  }
}

// ---------------------------------------- statistics tab -----------------------------------
async function renderStatisticsTab(page) {
  const html = await api('GET', cpath() + '/statistics');
  page.appendChild(h('div', { class: 'toolbar' },
    h('button', { onclick: () => route() }, '刷新'),
    h('button', { class: 'right', onclick: () => download(cpath() + '/statistics' + qs({ download: 1 }), 'statistics.html') }, '导出 statistics.html')));
  const css = `<style>:root{color-scheme:${isDark() ? 'dark' : 'light'}}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Segoe UI","Noto Sans CJK SC",sans-serif;padding:8px 22px;margin:0;${isDark() ? 'background:#1c1c1e;color:#f2f2f7' : ''}}table{border-collapse:collapse;margin:6px 0;border-radius:10px;overflow:hidden;background:${isDark() ? '#242426' : '#f5f5f8'}}th,td{border:0;padding:6px 12px;text-align:left}th{font-size:12px;color:#8e8e93}tr:nth-child(even) td{background:rgba(118,118,128,${isDark() ? '.12' : '.07'})}h1{font-size:22px}h2{font-size:18px}h3{font-size:15px}</style>`;
  const frame = h('iframe', { class: 'statistics-frame' });
  frame.srcdoc = html.startsWith('<html') ? html.replace('<head>', '<head>' + css) : `<html><head>${css}</head><body>${html}</body></html>`;
  page.appendChild(frame);
}

// ---------------------------------------- files tab: in-browser file system ----------------
async function fsList(path) {
  const r = await api('GET', cpath() + '/files' + qs({ root: 'contest', path }));
  S.fs.cache.set(path, r.entries);
  return r.entries;
}

const fsDownload = (path, name) => download(cpath() + '/files/download' + qs({ root: 'contest', path }), name);
const fsDownloadMany = paths => download(cpath() + '/files/download-selection', 'selection.zip', { root: 'contest', base: S.fs.path, paths });

async function fsTransfer(mode, paths, to) {
  const r = await api('POST', cpath() + '/files/' + mode, { root: 'contest', paths, to });
  toast(`已${mode === 'copy' ? '复制' : '移动'} ${r.items.length} 项到 /${to}`);
  return r.items;
}

// Folder chooser used by "move to / copy to"
function pickFolder(title, initial, excluded) {
  return new Promise((resolve) => {
    let chosen = initial;
    let result = null;
    const box = h('div', { class: 'folder-picker' });
    const expanded = new Set(['', ...(initial ? initial.split('/').map((_, i, a) => a.slice(0, i + 1).join('/')) : [])]);
    const draw = async () => {
      box.innerHTML = '';
      const node = async (path, label, depth) => {
        const bad = excluded.some((x) => path === x || path.startsWith(x + '/'));
        const open = expanded.has(path);
        box.appendChild(h('div', {
          class: 'tree-item' + (path === chosen ? ' selected' : ''), style: { paddingLeft: (8 + depth * 14) + 'px', opacity: bad ? 0.4 : 1 },
          onclick: () => { if (!bad) { chosen = path; draw(); } },
          ondblclick: () => { if (!bad) { chosen = path; result = path; dlg.close(true); } },
        }, h('span', { class: 'twisty' + (open ? ' open' : ''), onclick: (e) => { e.stopPropagation(); if (open) expanded.delete(path); else expanded.add(path); draw(); } }),
        h('span', { class: 'label' }, (depth === 0 ? '🍋 ' : '📁 ') + label)));
        if (!open) return;
        let list = S.fs.cache.get(path);
        if (!list) { try { list = await fsList(path); } catch (e) { list = []; } }
        for (const d of list.filter((x) => x.dir)) await node(joinPath(path, d.name), d.name, depth + 1);
      };
      await node('', S.contest.name, 0);
    };
    const dlg = modal({
      title, body: box,
      buttons: [{ label: '取消' }, { label: '确定', primary: true, onClick: () => { result = chosen; } }],
      onClose: () => resolve(result),
    });
    draw();
  });
}

const FS_SHORTCUTS = [
  ['双击 / Enter', '打开文件夹或编辑文件'], ['Backspace / Alt+↑', '返回上一级'], ['↑ ↓（+Shift）', '移动选择（扩展选择）'],
  ['Ctrl/Shift + 单击', '多选 / 连续选择'], ['Ctrl+A', '全选'], ['Esc', '取消选择'],
  ['Ctrl+C / Ctrl+X / Ctrl+V', '复制 / 剪切 / 粘贴（支持剪贴板文件上传）'], ['拖动到文件夹', '移动（按住 Ctrl 复制）'], ['M', '移动到…'],
  ['F2', '重命名'], ['Delete', '删除'], ['Ctrl+B', '用 Testlib for Lemons 编译选中的源文件'], ['Alt+N / Alt+Shift+N', '新建文件 / 文件夹'], ['Alt+U', '上传文件'],
  ['Ctrl+F 或 /', '查找（回车开始）'], ['右键', '更多操作'],
];

async function renderFilesTab(page) {
  const F = S.fs;
  const uploadContest = S.contest.name;
  const readOnly = !!S.contest.archived;
  if (readOnly) F.clip = null;
  F.sort = F.sort || { key: 'name', dir: 1 };
  F.filter = F.filter || '';
  let entries;
  try { entries = await fsList(F.path); } catch (e) {
    if (e.status === 404 && F.path) { F.path = parentPath(F.path); return renderFilesTab(page); }
    throw e;
  }
  const names = new Set(entries.map((e) => e.name));
  F.selected = new Set([...(F.selected || [])].filter((n) => names.has(n)));
  const reload = async (keep) => {
    if (S.contest?.name !== uploadContest || !page.isConnected) return;
    F.cache.clear();
    if (keep !== undefined) F.selected = new Set(keep);
    page.innerHTML = '';
    await renderFilesTab(page);
    loadDataFiles();
  };
  const go = (path) => { F.path = path; F.expanded.add(path); F.selected = new Set(); F.anchor = -1; F.filter = ''; F.filterDraft = undefined; reload(); };
  const full = (name) => joinPath(F.path, name);
  const isInternalDrag = (e) => [...e.dataTransfer.types].includes('application/x-lemonserver-paths');

  // ---------- visible rows ----------
  const sortKey = { name: (e) => e.name.toLowerCase(), size: (e) => e.size, modified: (e) => e.modified };
  const visible = entries
    .filter((e) => !F.filter || e.name.toLowerCase().includes(F.filter.toLowerCase()))
    .sort((a, b) => (b.dir - a.dir) || (sortKey[F.sort.key](a) < sortKey[F.sort.key](b) ? -1 : sortKey[F.sort.key](a) > sortKey[F.sort.key](b) ? 1 : 0) * F.sort.dir);

  // ---------- operations ----------
  const selectedPaths = () => visible.filter((e) => F.selected.has(e.name)).map((e) => full(e.name));
  const openEntry = (e) => {
    if (e.dir) go(full(e.name));
    else if (e.size < EDIT_LIMIT) openEditor(full(e.name), false, () => reload([e.name]));
    else fsDownload(full(e.name), e.name);
  };
  const remove = async () => {
    if (readOnly) return;
    const paths = selectedPaths();
    if (!paths.length) return;
    if (!await confirmDlg(paths.length === 1 ? `删除 ${paths[0].split('/').pop()}？` : `删除选中的 ${paths.length} 项？`, '删除')) return;
    try { await api('POST', cpath() + '/files/delete', { root: 'contest', paths }); reload([]); } catch (err) { fail(err); }
  };
  const rename = async () => {
    if (readOnly) return;
    const sel = visible.filter((e) => F.selected.has(e.name));
    if (sel.length !== 1) return;
    const old = sel[0].name;
    const n = await promptDlg('重命名', old);
    if (!n || n === old) return;
    try { await api('POST', cpath() + '/files/rename', { root: 'contest', from: full(old), to: full(n) }); reload([n]); } catch (err) { fail(err); }
  };
  const setClip = (mode) => {
    const paths = selectedPaths();
    if (!paths.length) return;
    // The paths also replace the system clipboard: files copied earlier in the file manager of the
    // computer would otherwise still be there and be uploaded by Ctrl+V instead of these.
    const clip = { mode, paths, text: paths.join('\n'), written: false };
    F.clip = clip;
    copySourceText(clip.text).then(() => { clip.written = true; }, () => {});
    toast(`已${mode === 'cut' ? '剪切' : '复制'} ${paths.length} 项，在目标文件夹按 Ctrl+V 粘贴`);
    paint();
  };
  const paste = async (dest = F.path) => {
    if (readOnly) return;
    if (!F.clip) return;
    const { mode, paths } = F.clip;
    try {
      const items = await fsTransfer(mode === 'cut' ? 'move' : 'copy', paths, dest);
      if (mode === 'cut') F.clip = null;
      reload(dest === F.path ? items.filter((p) => parentPath(p) === F.path).map((p) => p.split('/').pop()) : undefined);
    } catch (err) { fail(err); }
  };
  const moveTo = async (copy = false) => {
    const paths = selectedPaths();
    if (!paths.length) return;
    const dest = await pickFolder(`${copy ? '复制' : '移动'} ${paths.length} 项到…`, F.path, copy ? [] : paths);
    if (dest === null) return;
    try { await fsTransfer(copy ? 'copy' : 'move', paths, dest); reload([]); } catch (err) { fail(err); }
  };
  const newFile = async () => {
    const n = await promptDlg('新建文件', '', '文件名，如 checker.cpp');
    if (n) openEditor(full(n), true, () => reload([n]));
  };
  const newFolder = async () => {
    const n = await promptDlg('新建文件夹', '', '文件夹名');
    if (!n) return;
    try { await api('POST', cpath() + '/files/mkdir', { root: 'contest', path: full(n) }); F.expanded.add(F.path); reload([n]); } catch (err) { fail(err); }
  };
  const compilable = (e) => e && !e.dir && /\.(cpp|cc|cxx|c)$/i.test(e.name);
  const compileSelected = () => {
    const sel = visible.filter((x) => F.selected.has(x.name));
    if (sel.length === 1 && compilable(sel[0])) compileDialog(full(sel[0].name), (exe) => reload([exe.split('/').pop()]));
    else toast('请选择一个 C/C++ 源文件', 'error');
  };
  const fromTemplate = async () => {
    const name = await chooseTemplate();
    if (!name) return;
    try {
      const r = await api('POST', cpath() + '/files/template', { root: 'contest', path: F.path, template: name });
      toast('已创建 ' + r.name);
      reload([r.name]);
    } catch (err) { fail(err); }
  };
  const showHelp = () => modal({
    title: '快捷键',
    body: h('table', { class: 'grid' }, FS_SHORTCUTS.map(([k, v]) => h('tr', null, h('td', null, k.split(' / ').map((x, i) => [i ? ' / ' : '', h('kbd', null, x)])), h('td', { class: 'muted' }, v)))),
  });

  // ---------- upload ----------
  let pasteSerial = 0;
  const uploadTo = async (dir, items) => {
    if (readOnly) return;
    if (!items.length) return;
    const label = h('div', null, '准备上传…');
    const bar = h('div', { style: { width: '0%' }, 'data-upload-progress': true });
    const dlg = modal({ title: '上传到 /' + dir, body: h('div', { style: { width: 'min(420px, 80vw)' } }, h('div', { class: 'progress' }, bar), h('div', { class: 'progress-label' }, label)), closable: false });
    const base = cpath(uploadContest), total = items.reduce((sum, item) => sum + (item.file?.size || 0), 0), uploaded = [];
    let sent = 0, currentPath = '';
    try {
      for (const it of items) {
        currentPath = it.rel;
        label.textContent = `${uploaded.length + 1} / ${items.length} · ${it.rel}`;
        if (it.directory) {
          await api('POST', base + '/files/mkdir', { root: 'contest', path: joinPath(dir, it.rel) });
          uploaded.push(it); continue;
        }
        await api('PUT', base + '/files/upload' + qs({ root: 'contest', path: joinPath(dir, it.rel) }), undefined, { raw: it.file, onUploadProgress: loaded => {
          const count = sent + loaded;
          bar.style.width = (total ? count / total * 100 : (uploaded.length + 1) / items.length * 100) + '%';
          label.textContent = `${uploaded.length + 1} / ${items.length} · ${it.rel} · ${formatSize(count)} / ${formatSize(total)}` + (loaded === it.file.size ? ' · 处理中…' : '');
        } });
        sent += it.file.size; uploaded.push(it);
      }
      const directories = items.filter(item => item.directory).length;
      toast(`已上传 ${items.length - directories} 个文件` + (directories ? `、${directories} 个文件夹` : ''));
    } catch (e) { toast(`${currentPath}：${e.message}（已完成 ${uploaded.length}/${items.length} 项）`, 'error'); } finally {
      dlg.close(true);
      F.expanded.add(dir);
      reload(dir === F.path ? [...new Set(uploaded.map((it) => it.rel.split('/')[0]))] : undefined);
    }
  };
  const unzipTo = async (dir, file) => {
    if (readOnly) return;
    const strip = h('input', { type: 'checkbox', checked: true });
    let ok = false;
    await new Promise((resolve) => modal({
      title: '解压 ' + file.name,
      body: h('div', null, h('div', { class: 'muted', style: { marginBottom: '10px' } }, '解压到 /' + dir), h('label', { class: 'inline' }, strip, '去掉唯一的顶层文件夹')),
      buttons: [{ label: '取消' }, { label: '解压', primary: true, onClick: () => { ok = true; } }],
      onClose: resolve,
    }));
    if (!ok) return;
    const bar = h('div', { style: { width: '0%' } }), label = h('div', { class: 'progress-label' }, '准备上传…');
    const dlg = modal({ title: '上传并解压', body: h('div', { style: { width: 'min(400px, 80vw)' } }, h('div', { class: 'progress' }, bar), label), closable: false });
    try {
      const r = await api('POST', cpath(uploadContest) + '/files/unzip' + qs({ root: 'contest', path: dir, stripTop: strip.checked ? 1 : 0 }), undefined, { raw: file,
        onUploadProgress: (sent, total) => { bar.style.width = (total ? sent / total * 100 : 0) + '%'; label.textContent = sent === total ? '正在解压…' : `${formatSize(sent)} / ${formatSize(total)}`; } });
      toast(`已解压 ${r.files} 个文件`);
    } catch (e) { fail(e); } finally { dlg.close(true); reload(); }
  };
  const pick = (attrs, cb) => {
    const inp = h('input', { type: 'file', ...attrs, style: { display: 'none' } });
    inp.addEventListener('change', () => { cb([...inp.files]); inp.remove(); });
    document.body.appendChild(inp);
    inp.click();
  };
  const uploadFiles = (dir = F.path) => pick({ multiple: true }, (fs) => uploadTo(dir, fs.map((f) => ({ file: f, rel: f.name }))));
  const uploadFolder = (dir = F.path) => pick({ webkitdirectory: true, multiple: true }, (fs) => uploadTo(dir, fs.map((f) => ({ file: f, rel: f.webkitRelativePath || f.name }))));
  const uploadZip = (dir = F.path) => pick({ accept: '.zip' }, (fs) => fs.length && unzipTo(dir, fs[0]));
  const collectDrop = async (e) => {
    return LemonUpload.collectFiles(e.dataTransfer, { includeDirectories: true });
  };
  // Folder drop target: internal drags move/copy, external files upload.
  const dropTarget = (el, dirFn, cls = 'drop') => {
    if (readOnly) {
      el.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'none'; });
      el.addEventListener('drop', event => { event.preventDefault(); event.stopPropagation(); });
      return;
    }
    el.addEventListener('dragover', (e) => {
      const internal = isInternalDrag(e);
      if (internal && S.fsDragPaths && S.fsDragPaths.some((p) => dirFn() === p || dirFn().startsWith(p + '/'))) return;
      e.preventDefault(); e.stopPropagation();
      e.dataTransfer.dropEffect = internal ? (e.ctrlKey || e.altKey ? 'copy' : 'move') : 'copy';
      el.classList.add(cls);
    });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove(cls); });
    el.addEventListener('drop', async (e) => {
      e.preventDefault(); e.stopPropagation();
      el.classList.remove(cls);
      const dir = dirFn();
      if (isInternalDrag(e)) {
        const paths = JSON.parse(e.dataTransfer.getData('application/x-lemonserver-paths') || '[]');
        const copy = e.ctrlKey || e.altKey;
        if (!copy && paths.every((p) => parentPath(p) === dir)) return;
        try { await fsTransfer(copy ? 'copy' : 'move', paths, dir); reload(dir === F.path ? undefined : []); } catch (err) { fail(err); }
        return;
      }
      try {
        const items = await collectDrop(e);
        if (items.length === 1 && /\.zip$/i.test(items[0].file?.name || '')) {
          if (await confirmDlg(`解压 ${items[0].file.name}？选择“取消”则直接上传 zip 文件。`, '解压', false)) return unzipTo(dir, items[0].file);
        }
        uploadTo(dir, items);
      } catch (error) { fail(error); }
    });
  };

  // ---------- folder tree ----------
  const tree = h('div', { class: 'fs-tree' });
  const drawTree = async () => {
    const frag = document.createDocumentFragment();
    const node = async (path, label, depth) => {
      const open = F.expanded.has(path);
      const item = h('div', {
        class: 'tree-item' + (path === F.path ? ' selected' : ''), style: { paddingLeft: (8 + depth * 14) + 'px' },
        onclick: () => go(path),
        oncontextmenu: (e) => { e.preventDefault(); folderMenu(e.clientX, e.clientY, path); },
      }, h('span', {
        class: 'twisty' + (open ? ' open' : ''), onclick: (e) => { e.stopPropagation(); if (open) F.expanded.delete(path); else F.expanded.add(path); drawTree(); },
      }), h('span', { class: 'label' }, (depth === 0 ? '🍋 ' : '📁 ') + label));
      dropTarget(item, () => path);
      frag.appendChild(item);
      if (!open) return;
      let list = F.cache.get(path);
      if (!list) { try { list = await fsList(path); } catch (e) { list = []; } }
      for (const d of list.filter((x) => x.dir).sort((a, b) => a.name.localeCompare(b.name))) await node(joinPath(path, d.name), d.name, depth + 1);
    };
    await node('', S.contest.name, 0);
    tree.innerHTML = '';
    tree.appendChild(frag);
  };

  // ---------- context menus ----------
  const folderMenu = (x, y, dir) => showMenu(x, y, readOnly ? [
    { label: '下载为 zip', onClick: () => fsDownload(dir, (dir.split('/').pop() || S.contest.name) + '.zip') },
  ] : [
    { label: '新建文件', kbd: 'Alt+N', onClick: () => { if (dir !== F.path) { F.path = dir; } newFile(); } },
    { label: '新建文件夹', kbd: 'Alt+Shift+N', onClick: () => { if (dir !== F.path) { F.path = dir; } newFolder(); } },
    'sep',
    { label: '上传文件…', kbd: 'Alt+U', onClick: () => uploadFiles(dir) },
    { label: '上传文件夹…', onClick: () => uploadFolder(dir) },
    { label: '上传 zip 并解压…', onClick: () => uploadZip(dir) },
    'sep',
    { label: F.clip ? `粘贴 ${F.clip.paths.length} 项` : '粘贴', kbd: 'Ctrl+V', disabled: !F.clip, onClick: () => paste(dir) },
    { label: '下载为 zip', onClick: () => fsDownload(dir, (dir.split('/').pop() || S.contest.name) + '.zip') },
  ]);
  const itemMenu = (x, y) => {
    const sel = visible.filter((e) => F.selected.has(e.name));
    const one = sel.length === 1 ? sel[0] : null;
    if (readOnly) return showMenu(x, y, [
      one ? { label: one.dir ? '打开' : '查看', kbd: 'Enter', onClick: () => openEntry(one) } : null,
      { label: '下载', onClick: () => sel.length > 1 ? fsDownloadMany(sel.map(entry => full(entry.name))) : fsDownload(full(sel[0].name), sel[0].dir ? sel[0].name + '.zip' : sel[0].name) },
    ]);
    showMenu(x, y, [
      one ? { label: one.dir ? '打开' : one.size < EDIT_LIMIT ? '编辑' : '下载', kbd: 'Enter', onClick: () => openEntry(one) } : null,
      compilable(one) ? { label: '编译（Testlib for Lemons）…', kbd: 'Ctrl+B', onClick: compileSelected } : null,
      { label: sel.length > 1 ? `下载 ${sel.length} 项…` : '下载', onClick: () => sel.length > 1 ? fsDownloadMany(sel.map(entry => full(entry.name))) : fsDownload(full(sel[0].name), sel[0].dir ? sel[0].name + '.zip' : sel[0].name) },
      'sep',
      { label: '复制', kbd: 'Ctrl+C', onClick: () => setClip('copy') },
      { label: '剪切', kbd: 'Ctrl+X', onClick: () => setClip('cut') },
      one && one.dir && F.clip ? { label: `粘贴到 ${one.name}`, onClick: () => paste(full(one.name)) } : null,
      { label: '移动到…', kbd: 'M', onClick: () => moveTo(false) },
      { label: '复制到…', onClick: () => moveTo(true) },
      'sep',
      { label: '重命名', kbd: 'F2', disabled: !one, onClick: rename },
      { label: '删除', kbd: 'Delete', danger: true, onClick: remove },
    ]);
  };

  // ---------- breadcrumbs ----------
  const crumbs = h('div', { class: 'crumbs' });
  const addCrumb = (label, path) => {
    const a = h('a', { onclick: () => go(path) }, label);
    dropTarget(a, () => path);
    crumbs.appendChild(a);
  };
  addCrumb(S.contest.name, '');
  let acc = '';
  for (const part of (F.path ? F.path.split('/') : [])) {
    acc = joinPath(acc, part);
    crumbs.appendChild(h('span', { class: 'slash' }, '/'));
    addCrumb(part, acc);
  }

  // Searches when Enter or the button is pressed (not on every key), and keeps the focus in the box.
  const applyFilter = (value, keepFocus = true) => {
    F.filter = value.trim();
    F.filterDraft = undefined;
    F.focusFilter = keepFocus;
    reload([...F.selected]);
  };
  const filterInput = h('input', {
    type: 'search', class: 'fs-filter', placeholder: '查找文件', value: F.filterDraft ?? F.filter, 'aria-label': '查找文件',
    // typed text and focus survive the page being refreshed (e.g. when judging starts or ends)
    oninput: (e) => { F.filterDraft = e.target.value; },
    onfocus: () => { F.filterFocused = true; },
    onblur: (e) => { setTimeout(() => { if (e.target.isConnected) F.filterFocused = false; }); },
    onkeydown: (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applyFilter(e.target.value); }
      else if (e.key === 'Escape') { e.stopPropagation(); e.target.value = ''; if (F.filter) applyFilter(''); else e.target.blur(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); }
    },
    // the clear button of the search box
    onsearch: (e) => { if (!e.target.value && F.filter) applyFilter(''); },
  });
  const filterBox = h('div', { class: 'fs-search' }, filterInput,
    h('button', { class: 'small', 'data-fs-search': true, onclick: () => applyFilter(filterInput.value) }, '查找'));
  const toolbar = h('div', { class: 'toolbar' }, crumbs,
    h('div', { class: 'right row' }, filterBox,
      h('button', { disabled: readOnly, onclick: (e) => menuBelow(e.currentTarget, [
        { label: '上传文件…', kbd: 'Alt+U', onClick: () => uploadFiles() },
        { label: '上传文件夹…', onClick: () => uploadFolder() },
        { label: '上传 zip 并解压…', onClick: () => uploadZip() },
      ]) }, '上传', h('span', { class: 'scope-caret' })),
      h('button', { disabled: readOnly, onclick: (e) => menuBelow(e.currentTarget, [
        { label: '新建文件', kbd: 'Alt+N', onClick: newFile },
        { label: '新建文件夹', kbd: 'Alt+Shift+N', onClick: newFolder },
        'sep',
        { label: '从 Testlib 模板新建…', onClick: fromTemplate },
      ]) }, '新建', h('span', { class: 'scope-caret' })),
      h('button', { onclick: () => F.selected.size ? fsDownloadMany([...F.selected].map(full)) : fsDownload(F.path, (F.path.split('/').pop() || S.contest.name) + '.zip'), title: '打包下载选中项，未选择时下载当前文件夹' }, '下载'),
      h('button', { onclick: showHelp, title: '快捷键' }, '?')));

  // ---------- listing ----------
  const sortTh = (key, label, style) => h('th', {
    class: 'sortable', style,
    'aria-sort': F.sort.key === key ? F.sort.dir > 0 ? 'ascending' : 'descending' : 'none',
    onclick: () => { F.sort = { key, dir: F.sort.key === key ? -F.sort.dir : 1 }; reload([...F.selected]); },
  }, label, sortIcon(F.sort.key === key ? F.sort.dir : 0));
  const rows = [];
  const status = h('div', { class: 'fs-status' });
  const paint = () => {
    rows.forEach(({ e, row }) => {
      row.classList.toggle('selected', F.selected.has(e.name));
      row.classList.toggle('cut', !!(F.clip && F.clip.mode === 'cut' && F.clip.paths.includes(full(e.name))));
    });
    const sel = visible.filter((e) => F.selected.has(e.name));
    const size = sel.reduce((a, e) => a + (e.dir ? 0 : e.size), 0);
    status.innerHTML = '';
    status.append(...[
      h('span', null, `${visible.length} 项` + (F.filter ? `（查找“${F.filter}”，共 ${entries.length} 项）` : '')),
      sel.length ? h('span', null, `已选 ${sel.length} 项` + (size ? ` · ${formatSize(size)}` : '')) : null,
      F.clip ? h('span', null, `剪贴板：${F.clip.paths.length} 项（${F.clip.mode === 'cut' ? '剪切' : '复制'}）`, h('a', { style: { marginLeft: '6px' }, onclick: () => paste() }, '粘贴到这里'), h('a', { style: { marginLeft: '6px' }, onclick: () => { F.clip = null; paint(); } }, '清除')) : null,
      h('span', { class: 'right' }, '右键查看更多操作 · ', h('a', { onclick: showHelp }, '快捷键'))].filter(Boolean));
  };
  const selectIndex = (i, e) => {
    const item = visible[i];
    if (!item) return;
    if (e && e.shiftKey && F.anchor >= 0) {
      const [a, b] = [Math.min(F.anchor, i), Math.max(F.anchor, i)];
      if (!(e.ctrlKey || e.metaKey)) F.selected = new Set();
      for (let k = a; k <= b; k++) F.selected.add(visible[k].name);
    } else if (e && (e.ctrlKey || e.metaKey)) {
      if (F.selected.has(item.name)) F.selected.delete(item.name); else F.selected.add(item.name);
      F.anchor = i;
    } else {
      F.selected = new Set([item.name]);
      F.anchor = i;
    }
    F.cursor = i;
    paint();
    rows[i] && rows[i].row.scrollIntoView({ block: 'nearest' });
  };

  const table = h('table', { class: 'grid files' },
    h('tr', null, sortTh('name', '名称'), sortTh('size', '大小', { width: '110px' }), sortTh('modified', '最后修改', { width: '170px' })),
    F.path ? h('tr', { class: 'file-row', ondblclick: () => go(parentPath(F.path)) }, h('td', { class: 'name' }, h('span', { class: 'icon' }, '↩'), '..'), h('td'), h('td')) : null,
    visible.map((e, i) => {
      const row = h('tr', { class: 'file-row', draggable: !readOnly },
        h('td', { class: 'name', title: e.dir ? '' : e.size < EDIT_LIMIT ? '双击编辑' : '双击下载' }, h('span', { class: 'icon' }, e.dir ? '📁' : fileIcon(e.name)), e.name),
        h('td', { class: 'muted' }, e.dir ? '' : formatSize(e.size)),
        h('td', { class: 'muted' }, e.modified));
      row.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        // keep a multi-selection when starting to drag it
        if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey) && F.selected.has(e.name) && F.selected.size > 1) return;
        selectIndex(i, ev);
      });
      row.addEventListener('click', (ev) => {
        if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey) && F.selected.size > 1) selectIndex(i, ev);
      });
      row.addEventListener('dblclick', () => openEntry(e));
      row.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!F.selected.has(e.name)) selectIndex(i);
        itemMenu(ev.clientX, ev.clientY);
      });
      row.addEventListener('dragstart', (ev) => {
        if (readOnly) { ev.preventDefault(); return; }
        if (!F.selected.has(e.name)) selectIndex(i);
        const paths = selectedPaths();
        S.fsDragPaths = paths;
        ev.dataTransfer.setData('application/x-lemonserver-paths', JSON.stringify(paths));
        ev.dataTransfer.setData('text/plain', paths.join('\n'));
        ev.dataTransfer.effectAllowed = 'copyMove';
      });
      row.addEventListener('dragend', () => { S.fsDragPaths = null; });
      if (e.dir) dropTarget(row, () => full(e.name));
      rows.push({ e, row });
      return row;
    }));
  const list = h('div', { class: 'fs-list', tabindex: '-1' }, visible.length || F.path ? table : null,
    !visible.length ? h('div', { class: 'empty' }, F.filter ? '没有匹配的项目' : '空文件夹 · 拖入文件即可上传') : null);
  list.addEventListener('mousedown', (e) => { if (e.target === list || e.target.classList.contains('empty')) { F.selected = new Set(); paint(); } });
  list.addEventListener('contextmenu', (e) => { e.preventDefault(); F.selected = new Set(); paint(); folderMenu(e.clientX, e.clientY, F.path); });
  dropTarget(list, () => F.path, 'drag');

  const root = h('div', { class: 'fs' }, tree, h('div', { class: 'fs-main' }, toolbar, list, status));
  page.appendChild(root);
  paint();
  drawTree();
  if (F.focusFilter || F.filterFocused) {
    F.focusFilter = false;
    filterInput.focus();
    filterInput.setSelectionRange(filterInput.value.length, filterInput.value.length);
  }

  // ---------- keyboard ----------
  S.fsView = {
    root,
    paste: (event) => {
      if (readOnly) return;
      pasteSerial++;
      const clipboard = event.clipboardData;
      const hasFiles = clipboard?.files.length || [...(clipboard?.items || [])].some(item => item.kind === 'file');
      // Whatever was copied last wins. Ctrl+C here also writes the paths to the system clipboard, so
      // files or text found there instead were copied afterwards. If that write failed, the page's copy wins.
      const text = typeof clipboard?.getData === 'function' ? clipboard.getData('text/plain').replace(/\r\n/g, '\n') : '';
      if (F.clip?.written && (hasFiles || text && text !== F.clip.text)) { F.clip = null; paint(); }
      if (F.clip) { event.preventDefault(); paste(); }
      else if (hasFiles) {
        event.preventDefault();
        const destination = F.path;
        LemonUpload.collectFiles(clipboard, { includeDirectories: true }).then(items => uploadTo(destination, items)).catch(fail);
      }
    },
    keydown: (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key;
      const cur = F.cursor >= 0 && F.cursor < visible.length ? F.cursor : visible.findIndex((x) => F.selected.has(x.name));
      if (ctrl && k.toLowerCase() === 'f' || (k === '/' && !ctrl)) { e.preventDefault(); filterInput.focus(); filterInput.select(); return; }
      if (k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        if (e.altKey && k === 'ArrowUp') { if (F.path) go(parentPath(F.path)); return; }
        const next = cur < 0 ? 0 : Math.max(0, Math.min(visible.length - 1, cur + (k === 'ArrowDown' ? 1 : -1)));
        selectIndex(next, e.shiftKey ? { shiftKey: true } : null);
        return;
      }
      if (k === 'Home' || k === 'End') { e.preventDefault(); selectIndex(k === 'Home' ? 0 : visible.length - 1, e.shiftKey ? { shiftKey: true } : null); return; }
      if (k === 'Enter') { const sel = visible.filter((x) => F.selected.has(x.name)); if (sel.length === 1) { e.preventDefault(); openEntry(sel[0]); } return; }
      if (k === 'Backspace') { e.preventDefault(); if (F.path) go(parentPath(F.path)); return; }
      if (k === 'Delete') { e.preventDefault(); if (!readOnly) remove(); return; }
      if (k === 'F2') { e.preventDefault(); if (!readOnly) rename(); return; }
      if (k === 'Escape') { if (F.selected.size) { F.selected = new Set(); paint(); } return; }
      if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); F.selected = new Set(visible.map((x) => x.name)); paint(); return; }
      if (readOnly) return;
      if (ctrl && k.toLowerCase() === 'c') { e.preventDefault(); setClip('copy'); return; }
      if (ctrl && k.toLowerCase() === 'x') { e.preventDefault(); setClip('cut'); return; }
      if (ctrl && k.toLowerCase() === 'v') {
        // Leave the native paste event enabled so OS clipboard files can arrive.
        const serial = ++pasteSerial;
        setTimeout(() => { if (serial === pasteSerial && document.body.contains(root) && !$('#modal-root').childElementCount) paste(); }, 100);
        return;
      }
      if (e.altKey && k.toLowerCase() === 'n') { e.preventDefault(); if (e.shiftKey) newFolder(); else newFile(); return; }
      if (e.altKey && k.toLowerCase() === 'u') { e.preventDefault(); uploadFiles(); return; }
      if (ctrl && k.toLowerCase() === 'b') { e.preventDefault(); compileSelected(); return; }
      if (!ctrl && !e.altKey && k.toLowerCase() === 'm') { e.preventDefault(); moveTo(false); return; }
      if (k === '?') { e.preventDefault(); showHelp(); }
    },
  };
}

document.addEventListener('keydown', (e) => {
  const v = S.fsView;
  if (!v || !document.body.contains(v.root)) return;
  if (S.menu || $('#modal-root').childElementCount || typing(e)) return;
  v.keydown(e);
});
document.addEventListener('paste', event => {
  const view = S.fsView;
  if (!view || !document.body.contains(view.root) || $('#modal-root').childElementCount || typing(event)) return;
  view.paste(event);
});

async function chooseTemplate() {
  let names;
  try { names = await api('GET', '/api/testlib/templates'); } catch (e) { fail(e); return null; }
  return new Promise((resolve) => {
    let result = null;
    const groups = { checkers: '校验器 (checker)', interactors: '交互器', validators: '数据校验器', generators: '数据生成器' };
    const body = h('div', { style: { width: '460px', maxHeight: '56vh', overflow: 'auto' } },
      h('div', { class: 'tree-item', ondblclick: () => { result = 'testlib.h'; dlg.close(true); }, onclick: (e) => pickRow(e, 'testlib.h') }, '📝 testlib.h', h('span', { class: 'score' }, 'Testlib for Lemons')));
    let current = null;
    const pickRow = (e, name) => {
      body.querySelectorAll('.tree-item.selected').forEach((x) => x.classList.remove('selected'));
      e.currentTarget.classList.add('selected');
      current = name;
    };
    for (const [dir, label] of Object.entries(groups)) {
      const list = names.filter((n) => n.startsWith(dir + '/'));
      if (!list.length) continue;
      body.appendChild(h('div', { class: 'section-title', style: { marginTop: '12px' } }, label));
      for (const n of list) body.appendChild(h('div', { class: 'tree-item', onclick: (e) => pickRow(e, n), ondblclick: () => { result = n; dlg.close(true); } }, '📝 ' + n.split('/').pop()));
    }
    const dlg = modal({
      title: '从 Testlib for Lemons 模板新建', body,
      buttons: [{ label: '取消' }, { label: '创建', primary: true, onClick: () => { if (!current) return false; result = current; } }],
      onClose: () => resolve(result),
    });
  });
}

// Compile a source file on the server with Testlib for Lemons, optionally using it as a task's checker.
// The folder of a task in data/: where its test data is, else its source file name.
function taskDataFolder(task) {
  const input = task.testCases?.[0]?.inputFiles?.[0] || '';
  return input.includes('/') ? input.split('/')[0] : task.sourceFileName || 'checkers';
}

// Choose a file of data/. Files in `folder` come first; type to filter, ↑↓ / Enter / double-click.
function pickDataFile(title, accept = null, folder = '') {
  return new Promise(resolve => {
    let selected = null, current = '';
    const list = h('div', { class: 'file-pick', role: 'listbox', tabindex: '0', 'aria-label': '数据文件' });
    const filter = h('input', { type: 'search', class: 'file-pick-filter', placeholder: '筛选文件', oninput: () => draw() });
    const inFolder = file => folder && file.startsWith(folder + '/');
    function draw() {
      const needle = filter.value.toLowerCase();
      const matches = S.dataFiles.filter(file => (!accept || accept.test(file)) && file.toLowerCase().includes(needle))
        .sort((a, b) => (inFolder(b) - inFolder(a)) || lessFileName(a, b));
      if (!matches.includes(current)) current = matches[0] || '';
      list.replaceChildren(...(matches.length ? matches.map(file => {
        const cut = file.lastIndexOf('/');
        return h('div', { class: 'file-pick-item' + (file === current ? ' selected' : ''), role: 'option', title: file, 'data-file': file, 'aria-selected': String(file === current),
          onclick: () => { current = file; paint(); }, ondblclick: () => { current = file; if (choose() !== false) dialog.close(true); } },
        h('span', { class: 'icon' }, fileIcon(file)), h('span', { class: 'name' }, file.slice(cut + 1)), cut > 0 ? h('span', { class: 'dir' }, file.slice(0, cut + 1)) : null);
      }) : [h('div', { class: 'empty' }, '暂无匹配文件')]));
    }
    function paint() {
      list.querySelectorAll('.file-pick-item').forEach(item => {
        const on = item.dataset.file === current;
        item.classList.toggle('selected', on);
        item.setAttribute('aria-selected', String(on));
        if (on) item.scrollIntoView({ block: 'nearest' });
      });
    }
    const move = (step) => {
      const files = [...list.querySelectorAll('.file-pick-item')].map(item => item.dataset.file);
      if (!files.length) return;
      current = files[Math.max(0, Math.min(files.length - 1, files.indexOf(current) + step))];
      paint();
    };
    const keys = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (choose() !== false) dialog.close(true); }
    };
    filter.addEventListener('keydown', keys);
    list.addEventListener('keydown', keys);
    const choose = () => { if (!current) return false; selected = current; };
    const dialog = modal({ title, body: h('div', { class: 'file-pick-box' }, filter, list),
      buttons: [{ label: '取消' }, { label: '选择', primary: true, onClick: choose }], onClose: () => resolve(selected) });
    draw();
  });
}

function compileDialog(path, onDone, options = {}) {
  const ext = (path.split('.').pop() || '').toLowerCase();
  const out = h('input', { type: 'text', class: 'mono', value: path.replace(/\.[^./]+$/, ''), style: { maxWidth: 'none' } });
  const typical = S.compilers.filter((c) => c.compilerType === 0);
  const comp = h('select', null, h('option', { value: '' }, '自动（按扩展名）'), typical.map((c) => h('option', { value: c.compilerName }, c.compilerName)));
  const args = h('input', { type: 'text', class: 'mono', value: ext === 'c' ? '-O2 -std=c11 -lm' : '-O2 -std=c++17', style: { maxWidth: 'none' } });
  const bundled = h('input', { type: 'checkbox', checked: true });
  const status = h('div', { class: 'small-text', style: { minHeight: '18px' } });
  const log = h('pre', { class: 'compile-msg hidden', style: { maxHeight: '300px' } });
  const after = h('div');
  let built = null;
  const run = async (btn) => {
    if (btn) btn.disabled = true;
    status.textContent = '编译中…';
    status.className = 'small-text muted';
    after.innerHTML = '';
    try {
      const r = await api('POST', cpath() + '/files/compile', { root: 'contest', path, output: out.value.trim(), compiler: comp.value || undefined, arguments: args.value, bundledTestlib: bundled.checked });
      log.classList.remove('hidden');
      log.textContent = r.output.trim() || '(无输出)';
      if (r.ok) {
        built = r.executable;
        status.className = 'small-text status-saved';
        status.textContent = `✓ 已生成 ${r.executable} · ${r.compiler} · ${r.seconds.toFixed(1)} s`;
        if (options.assign !== false && built.startsWith('data/') && S.contest.tasks.length) after.appendChild(useAsChecker(built.slice(5)));
        if (onDone) await onDone(built);
        if (options.closeOnSuccess) { dlg.close(true); toast('校验器已更新'); }
      } else {
        status.className = 'small-text error-text';
        status.textContent = r.timedOut ? '✗ 编译超时' : `✗ 编译失败（退出码 ${r.exitCode}）`;
      }
    } catch (e) { status.className = 'small-text error-text'; status.textContent = '✗ ' + e.message; } finally { if (btn) btn.disabled = false; }
  };
  const body = h('div', { style: { width: '640px' } },
    h('div', { class: 'form-grid', style: { gridTemplateColumns: '90px 1fr' } },
      field('源文件', h('span', { class: 'mono' }, '/' + path)),
      field('输出', out),
      field('编译器', comp),
      field('参数', args),
      field('', h('label', { class: 'inline' }, bundled, '使用内置的 Testlib for Lemons（testlib.h）'))),
    h('div', { style: { marginTop: '12px' } }, status, log, after));
  const dlg = modal({
    title: '编译', body,
    buttons: [{ label: '关闭' }, { label: '编译', primary: true, onClick: async () => { await run(dlg.foot.lastChild); return false; } }],
  });
  body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT')) { e.preventDefault(); run(dlg.foot.lastChild); } });
}

function useAsChecker(dataPath) {
  const task = h('select', null, S.contest.tasks.map((t, i) => h('option', { value: i, selected: i === Math.max(0, S.sel.task) }, t.problemTitle)));
  return h('div', { class: 'row', style: { marginTop: '12px' } },
    h('span', null, '设为'), task, h('span', null, '的校验器'),
    h('button', {
      class: 'small primary', onclick: async () => {
        try {
          await saveTask(+task.value, { specialJudge: dataPath, comparisonMode: 4 });
          toast(`已设为 ${S.contest.tasks[+task.value].problemTitle} 的校验器`);
        } catch (e) { fail(e); }
      },
    }, '应用'));
}

function fileIcon(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['cpp', 'cc', 'cxx', 'c', 'h', 'hpp', 'py', 'java', 'pas'].includes(ext)) return '📝';
  if (['in', 'out', 'ans', 'txt'].includes(ext)) return '📄';
  if (ext === 'zip') return '🗜';
  if (ext === 'cdf') return '🍋';
  if (['html', 'htm', 'csv'].includes(ext)) return '📊';
  if (ext === 'exe') return '⚙️';
  return '📄';
}

async function openEditor(path, isNew, onSaved) {
  const readOnly = !!S.contest.archived;
  let info = { content: '', encoding: 'utf-8', eol: 'lf', modified: '', modifiedMs: undefined, size: 0, editable: true };
  if (!isNew) {
    try { info = await api('GET', cpath() + '/files/download' + qs({ root: 'contest', path, text: 1 })); } catch (e) { return fail(e); }
    if (info.binary) return toast('二进制文件无法在线编辑', 'error');
    if (!info.editable) return toast('只能在线编辑 100 KiB 以下的文件', 'error');
  }
  const area = h('textarea', { class: 'code-editor', spellcheck: 'false', readonly: readOnly });
  area.value = info.content;
  let saved = info.content;
  const meta = h('span', { class: 'muted small-text' });
  const drawMeta = () => {
    const bytes = new TextEncoder().encode(area.value).length;
    meta.textContent = [info.modified ? '最后修改 ' + info.modified : '新文件', formatSize(bytes), info.encoding === 'local' ? '本地编码' : 'UTF-8', info.eol.toUpperCase()].join(' · ');
    meta.style.color = bytes >= EDIT_LIMIT ? 'var(--danger)' : '';
  };
  drawMeta();
  const dirtyMark = h('span', { class: 'muted dirty-mark' });
  const updateDirty = () => { dirtyMark.textContent = area.value !== saved ? '未保存' : ''; drawMeta(); };
  area.addEventListener('input', updateDirty);
  area.addEventListener('keydown', (e) => {
    if (readOnly) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault(); return; }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      area.setRangeText('\t', area.selectionStart, area.selectionEnd, 'end');
      updateDirty();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  });
  const save = async (force = false) => {
    if (readOnly) return false;
    try {
      const r = await api('PUT', cpath() + '/files/text', {
        root: 'contest', path, content: area.value, encoding: info.encoding, eol: info.eol,
        expectedModifiedMs: force || isNew ? undefined : info.modifiedMs,
      });
      info.modified = r.modified;
      info.modifiedMs = r.modifiedMs;
      isNew = false;
      saved = area.value;
      updateDirty();
      toast('已保存');
      if (onSaved) onSaved();
      return true;
    } catch (e) {
      if (e.status === 409 && await confirmDlg(e.message + '。仍要覆盖吗？', '覆盖')) return save(true);
      fail(e);
      return false;
    }
  };
  const dlg = modal({
    title: h('span', { class: 'row' }, h('span', { class: 'mono' }, '/' + path), dirtyMark),
    body: h('div', null, area, h('div', { class: 'row', style: { marginTop: '8px' } }, meta, h('span', { class: 'right muted small-text' }, readOnly ? '只读 · Esc 关闭' : 'Ctrl+S 保存 · Esc 关闭'))),
    buttons: [
      { label: '下载', onClick: () => { fsDownload(path, path.split('/').pop()); return false; } },
      { label: '关闭' },
      ...(readOnly ? [] : [{ label: '保存', primary: true, onClick: async () => { await save(); return false; } }]),
    ],
    beforeClose: async () => readOnly || area.value === saved || confirmDlg('放弃未保存的修改？', '放弃'),
  });
  dlg.foot.firstChild.style.marginRight = 'auto';
  setTimeout(() => area.focus(), 50);
}

// ------------------------------------------------------------------------------------------------
// Judging: one queue for the whole server. Progress, log and queue live in a side panel (JudgingDialog).
// ------------------------------------------------------------------------------------------------
const JOB_MODE = { all: '全部', unjudged: '未评测', selected: '选中', grey: 'NS', magenta: '编译失败', state: '按状态' };

async function startJudge(mode, items, extra = {}) {
  if (!isAdmin() || S.contest?.archived) return false;
  try {
    await LemonAutosave.flushAll();
    const st = await api('POST', cpath() + '/judge', { mode, items, ...extra });
    if (!isAdmin()) return false;
    const job = st.job || {};
    if (job.position === 0) {
      // started right away: a fresh log
      S.judge.since = st.lastEventId;
      S.judge.log = st.events.slice();
    } else if (job.position > 0) {
      toast(`${job.duplicate ? '已在队列中' : '已加入队列'}，第 ${job.position} 位`);
    }
    S.judge.status = st;
    S.judge.panelOpen = true;
    await reloadContest();
    if (!isAdmin()) return false;
    if (location.hash.includes('/results')) { renderBusyBar(); rerenderResults({ keepOrder: true }); renderJudgePanel(); }
    else if (location.hash.includes('/contest/')) route(); else renderJudgePanel();
    startJudgePolling();
    return true;
  } catch (e) { fail(e); return false; }
}

// Remove every job of the open contest from the queue (stops it if it is being judged).
async function dequeueContest() {
  const c = S.contest;
  if (c.judging && !await confirmDlg('停止正在进行的评测？已评测的结果会保留。', '全部出队')) return;
  try {
    const r = await api('DELETE', cpath() + '/judge');
    toast(`已出队 ${r.removed} 项`);
    startJudgePolling();
  } catch (e) { fail(e); }
}

async function cancelJob(id) {
  try { await api('DELETE', '/api/judge-queue/' + id); startJudgePolling(); } catch (e) { fail(e); }
}

function stopJudgePolling() {
  if (S.judge.timer) clearInterval(S.judge.timer);
  S.judge.timer = null;
}

function startJudgePolling() {
  stopJudgePolling();
  S.judge.timer = setInterval(pollJudge, 700);
  pollJudge();
}

async function checkJudgeStatus() {
  if (!isAdmin()) return;
  try {
    const list = await api('GET', '/api/contests', undefined, { noLoginRedirect: true });
    if (!isAdmin()) return;
    // also when the open contest is still shown as busy: the judging may have ended in the meantime
    const shownBusy = !!S.contest?.busy && location.hash.includes('/contest/');
    if ((list.judging || (list.queue || []).length || shownBusy) && !S.judge.timer) startJudgePolling();
  } catch (e) { /* ignore */ }
}

// the open contest is being judged or waiting in the queue
const contestBusyIn = (st, name) => !!st && ((st.running && st.contest === name) || (st.queue || []).some((j) => j.contest === name));

let pollBusy = false;
async function pollJudge() {
  if (pollBusy) return;
  pollBusy = true;
  try {
    const st = await api('GET', '/api/judge/status' + qs({ since: S.judge.since }));
    if (!isAdmin()) return;
    S.judge.status = st;
    S.judge.contest = st.contest;
    for (const e of st.events) {
      S.judge.since = Math.max(S.judge.since, e.id);
      S.judge.log.push(e);
    }
    if (S.judge.log.length > 5000) S.judge.log.splice(0, S.judge.log.length - 5000);
    appendJudgeLog(st.events);
    updateJudgeBadge();
    renderJudgeQueue();
    const cur = S.contest && location.hash.includes('/contest/') ? S.contest.name : null;
    const onResults = location.hash.includes('/results');
    if (cur && st.contest === cur && onResults && st.events.some((e) => e.type === 'taskFinished' || e.type === 'finished')) {
      S.resultResort = true; // Completed results are sorted immediately without changing scroll offsets.
      refreshResultsQuietly();
    }
    // the open contest became busy / editable again
    if (cur && contestBusyIn(st, cur) !== !!S.contest.busy) {
      // A completion event may have been missed/expired. The busy -> idle transition is authoritative.
      if (S.contest.busy && !contestBusyIn(st, cur) && onResults) S.resultResort = true;
      await reloadContest();
      if (!isAdmin() || S.contest?.name !== cur) return;
      if (onResults) { renderBusyBar(); rerenderResults({ keepOrder: !S.resultResort }); S.resultResort = false; } else route();
    }
    if (!st.judging) {
      stopJudgePolling();
      const fin = S.judge.log.filter((e) => e.type === 'finished').pop();
      if (fin) toast(fin.canceled ? '已取消评测' : fin.stopped ? '评测已停止' : '评测完成');
    }
  } catch (e) {
    if (e.status === 401) stopJudgePolling(); else console.error(e);
  } finally { pollBusy = false; }
}

const refreshResultsQuietly = debounce(async () => {
  if (!isAdmin()) return;
  const name = S.contest?.name;
  try {
    await reloadContest();
    if (!isAdmin() || S.contest?.name !== name) return;
    const resort = !!S.resultResort;
    S.resultResort = false;
    renderBusyBar();
    rerenderResults({ keepOrder: !resort });
  } catch (e) { /* ignore */ }
}, 800);

function updateJudgeBadge() {
  const b = $('#judge-badge');
  if (!b) return;
  const st = S.judge.status;
  const waiting = st ? (st.queue || []).length : 0;
  if (st && (st.running || waiting)) {
    b.classList.remove('hidden');
    b.textContent = (st.running ? `评测中 ${judgePercent(st).toFixed(0)}%` : '评测') + (waiting ? ` · 排队 ${waiting}` : '');
  } else b.classList.add('hidden');
  renderJudgeProgress();
}

function openJudgeDialog() {
  // badge click: only show the side panel, wherever we are
  S.judge.panelOpen = true;
  renderJudgePanel();
}

function judgeLine(e) {
  const meta = (s) => h('span', { class: 'meta' }, s);
  switch (e.type) {
    case 'start': return h('div', { class: 'l1' }, `开始评测 · ${e.contest ? e.contest + ' · ' : ''}${e.tasks} 项`, meta('  ' + (e.time || '')));
    case 'skipped': return h('div', { class: 'l1 muted' }, `跳过 ${e.contest}：${e.error}`, meta('  ' + (e.time || '')));
    case 'taskStarted': return h('div', { class: 'l2' }, h('b', null, e.contestant || ''), e.contestant ? h('span', { class: 'muted' }, ' · ') : null, e.task);
    case 'case':
      // during the contest time the server leaves out the result of each case
      if (e.result === undefined) return h('div', { class: 'l3 muted' }, `${e.contestant} #${e.testCase + 1}.${e.subCase + 1}  已评测`);
      return h('div', { class: 'l3' }, h('span', { class: 'muted' }, e.contestant + ' '), `#${e.testCase + 1}.${e.subCase + 1}  `, resultTag(e.result),
        e.timeUsed >= 0 ? meta(`  ${e.timeUsed} ms`) : null, e.memoryUsed >= 0 ? meta(`  ${(e.memoryUsed / 1048576).toFixed(2)} MiB`) : null,
        e.score > 0 ? h('span', { class: 'pts' }, `  +${scoreText(e.score)}`) : null);
    case 'dependence': return h('div', { class: 'l3 muted' }, `#${e.testCase + 1} 依赖 #${e.dependence}：`, e.status >= 1000000 ? 'Pure' : e.status < 0 ? 'Lost' : (e.status / 10000).toFixed(1) + '%');
    case 'compile': return e.state === 0 || e.state === undefined ? null : h('div', { class: 'l3' }, h('span', { class: 'muted' }, (e.contestant || '') + ' '), h('span', { class: 'error-text' }, COMPILE_ABBR[e.state] + ' · ' + COMPILE_STATE[e.state]));
    case 'stopping': return h('div', { class: 'l1 error-text' }, '正在停止…');
    case 'canceling': return h('div', { class: 'l1 error-text' }, '正在取消…');
    case 'finished': return h('div', { class: 'l1' }, e.canceled ? '已取消' : e.stopped ? '已停止' : '完成', meta('  ' + (e.time || '')));
    default: return null;
  }
}

function renderJudgePanel() {
  // on a contest page the panel sits beside the tab; elsewhere it floats over the page
  let slot = $('#judge-panel-slot');
  const floating = !slot;
  $('#judge-panel-float')?.remove();
  if (floating) {
    if (!S.judge.panelOpen || !$('#app .main')) return;
    slot = h('div', { id: 'judge-panel-float' });
    $('#app').appendChild(slot);
  }
  slot.innerHTML = '';
  const st = S.judge.status;
  const hasWork = st && (st.running || (st.queue || []).length);
  const show = S.judge.panelOpen;
  const toggle = $('#judge-panel-toggle');
  if (toggle) toggle.classList.toggle('hidden', show || (!S.judge.log.length && !hasWork));
  if (!show) return;
  const log = h('div', { class: 'judge-log', id: 'judge-log' });
  if (!S.judge.log.length) log.appendChild(h('div', { class: 'empty' }, '暂无评测日志'));
  for (const e of S.judge.log) { const l = judgeLine(e); if (l) log.appendChild(l); }
  const halt = (action) => async () => { try { await api('POST', cpath(S.judge.status.contest) + '/judge/' + action); } catch (e) { fail(e); } };
  const stopBtn = h('button', { class: 'danger', id: 'judge-stop', title: '正在评测的提交变为未评测', onclick: halt('stop') }, '停止评测');
  const cancelBtn = h('button', { id: 'judge-cancel', title: '未评测完的提交保留上次的结果', onclick: halt('cancel') }, '取消评测');
  slot.appendChild(h('div', { class: 'judge-panel' + (floating ? ' floating' : '') },
    h('div', { class: 'jp-head' }, h('b', null, '评测'), h('span', { class: 'muted small-text', id: 'judge-contest' }),
      h('button', { class: 'x', title: '收起', onclick: () => { S.judge.panelOpen = false; renderJudgePanel(); } }, '✕')),
    h('div', { class: 'jp-queue', id: 'judge-queue' }),
    log,
    h('div', { class: 'jp-progress' },
      h('div', { class: 'jp-progress-label' }, h('span', null, '总进度'), h('span', { id: 'judge-label' })),
      h('div', { class: 'progress' }, h('div', { id: 'judge-bar' }))),
    h('div', { class: 'jp-foot' }, cancelBtn, stopBtn,
      h('button', { class: 'right', onclick: () => { S.judge.log = []; renderJudgePanel(); } }, '清空'))));
  log.scrollTop = log.scrollHeight;
  renderJudgeQueue();
  renderJudgeProgress();
}

function appendJudgeLog(events) {
  const log = $('#judge-log');
  if (!log || !events.length) return;
  const empty = log.querySelector('.empty');
  if (empty) empty.remove();
  const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
  for (const e of events) { const l = judgeLine(e); if (l) log.appendChild(l); }
  while (log.childNodes.length > 5000) log.firstChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function renderJudgeQueue() {
  const el = $('#judge-queue');
  if (!el) return;
  const st = S.judge.status;
  const waiting = st ? st.queue || [] : [];
  el.innerHTML = '';
  if (!waiting.length) return;
  el.appendChild(h('div', { class: 'section-title' }, `排队 ${waiting.length}`));
  for (const j of waiting) {
    el.appendChild(h('div', { class: 'jq-item' },
      h('span', { class: 'muted' }, j.position),
      h('span', { class: 'grow' }, j.contest, h('span', { class: 'muted' }, ' · ' + (JOB_MODE[j.mode] || j.mode))),
      h('button', { class: 'x', title: '移出队列', onclick: () => cancelJob(j.id) }, '✕')));
  }
}

// Progress of the running job: time limits of the judged (or skipped) cases / time limits of all its cases.
const judgePercent = (st) => (st.progressMaximum > 0 ? Math.min(100, (st.progress / st.progressMaximum) * 100) : 0);

function renderJudgeProgress() {
  const st = S.judge.status;
  const bar = $('#judge-bar'), label = $('#judge-label'), stop = $('#judge-stop'), cancel = $('#judge-cancel'), contest = $('#judge-contest');
  if (!bar || !st) { if (stop) stop.disabled = true; if (cancel) cancel.disabled = true; return; }
  const pct = judgePercent(st);
  bar.style.width = (st.running ? pct : st.finished ? 100 : 0) + '%';
  if (contest) contest.textContent = st.running ? st.contest : '';
  // during the contest time the server only gives the overall progress, not the number of submissions
  const count = st.running && st.tasksTotal !== undefined ? `${st.tasksDone} / ${st.tasksTotal} 项 · ` : '';
  label.textContent = st.running ? count + pct.toFixed(0) + '%' : st.finished ? '已结束' : '—';
  stop.disabled = cancel.disabled = !st.running || st.stopRequested;
}

// ------------------------------------------------------------------------------------------------
// Settings
// ------------------------------------------------------------------------------------------------
async function renderSettings(section) {
  await loadSettings();
  const sections = [['general', '常规'], ['compilers', '编译器'], ['appearance', '外观'], ['security', '令牌与 API Key'], ['folder', '比赛位置']];
  const content = h('div', { class: 'editor' });
  shell(h('div', { class: 'tabpage', style: { marginTop: '14px' } }, h('div', { class: 'split' },
    h('div', { class: 'tree settings-nav' }, h('div', { class: 'tree-head' }, '设置'), h('div', { class: 'tree-list' },
      sections.map(([k, label]) => h('div', { class: 'tree-item' + (k === section ? ' selected' : ''), onclick: () => go('#/settings/' + k) }, label)))),
    content)), '设置');
  if (section === 'general') renderGeneralSettings(content);
  else if (section === 'compilers') renderCompilerSettings(content);
  else if (section === 'appearance') renderAppearanceSettings(content);
  else if (section === 'security') await renderSecuritySettings(content);
  else if (section === 'folder') await renderFolderSettings(content);
  checkJudgeStatus();
}

function saveButton(onClick) {
  return h('div', { class: 'row', style: { marginTop: '20px', maxWidth: '860px' } }, h('button', { class: 'primary', onclick: onClick }, '保存'));
}

function renderGeneralSettings(el) {
  const s = { ...S.settings };
  const num = (k, attrs = {}) => h('input', { type: 'number', step: k === 'defaultFullScore' ? 'any' : 1, value: s[k], ...attrs, oninput: (e) => { s[k] = +e.target.value; } });
  const text = (k) => h('input', { type: 'text', value: Array.isArray(s[k]) ? s[k].join(';') : s[k], oninput: (e) => { s[k] = e.target.value; } });
  el.appendChild(h('h2', null, '常规'));
  el.appendChild(h('div', { class: 'section-title' }, '默认值'));
  el.appendChild(h('div', { class: 'form-grid' },
    field('满分', num('defaultFullScore')),
    field('时限 (ms)', num('defaultTimeLimit')),
    field('内存 (MiB)', num('defaultMemoryLimit')),
    field('输入扩展名', text('defaultInputFileExtension')),
    field('输出扩展名', text('defaultOutputFileExtension')),
    field('识别输入扩展名', text('inputFileExtensions'), '分号分隔'),
    field('识别输出扩展名', text('outputFileExtensions'), '分号分隔')));
  el.appendChild(h('div', { class: 'section-title', style: { marginTop: '22px' } }, '评测'));
  el.appendChild(h('div', { class: 'form-grid' },
    field('编译时限 (ms)', num('compileTimeLimit')),
    field('校验器时限 (ms)', num('specialJudgeTimeLimit')),
    field('源程序上限 (KiB)', num('fileSizeLimit')),
    field('重测次数', num('rejudgeTimes')),
    field('额外时间比例', num('defaultExtraTimeRatio', { step: 0.05 })),
    field('评测线程', num('maxJudgingThreads', { min: 1 })),
    field('', h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: s.preventSleepWhileJudging, onchange: (e) => { s.preventSleepWhileJudging = e.target.checked; } }), '评测时阻止休眠'))));
  el.appendChild(saveButton(async () => {
    try { S.settings = await api('PUT', '/api/settings', s); toast('已保存'); } catch (e) { fail(e); }
  }));
}

function renderAppearanceSettings(el) {
  const s = S.settings;
  const names = { zh_CN: '简体中文', zh_TW: '繁體中文', en_US: 'English' };
  const lang = h('select', null, (s.languages || []).map((l) => h('option', { value: l, selected: l === s.uiLanguage }, names[l] || l)));
  const themeSel = h('select', null, s.colorThemes.map((n, i) => h('option', { value: i, selected: i === s.currentColorTheme }, n)));
  const modeSeg = h('div', { class: 'segmented' }, [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']].map(([k, label]) => h('div', {
    class: themeMode() === k ? 'active' : '', onclick: () => setThemeMode(k),
  }, label)));
  el.appendChild(h('h2', null, '外观'));
  el.appendChild(h('div', { class: 'form-grid' },
    field('显示模式', modeSeg, '仅对当前浏览器生效'),
    field('评测语言', lang, '用于 result.html、统计和评测信息'),
    field('成绩配色', themeSel)));
  el.appendChild(saveButton(async () => {
    try { S.settings = await api('PUT', '/api/settings', { uiLanguage: lang.value, currentColorTheme: +themeSel.value }); toast('已保存'); } catch (e) { fail(e); }
  }));
}

function renderCompilerSettings(el) {
  // CompilerSettings + AdvancedCompilerSettingsDialog + AddCompilerWizard
  const list = JSON.parse(JSON.stringify(S.compilers));
  let cur = list.length ? 0 : -1;
  const listBox = h('div');
  const editBox = h('div');
  const dirty = h('span', { class: 'muted small-text dirty-mark' });
  const markDirty = () => { dirty.textContent = '未保存'; };

  const drawList = () => {
    listBox.innerHTML = '';
    if (!list.length) { listBox.appendChild(h('div', { class: 'empty' }, '暂无编译器')); return; }
    listBox.appendChild(h('div', { class: 'segmented', style: { flexWrap: 'wrap' } }, list.map((c, i) => h('div', {
      class: i === cur ? 'active' : '', onclick: () => { cur = i; drawList(); drawEdit(); },
    }, c.compilerName || '(未命名)'))));
  };

  const drawEdit = () => {
    editBox.innerHTML = '';
    if (cur < 0) return;
    const c = list[cur];
    const text = (k, attrs = {}) => h('input', { type: 'text', value: c[k], style: { maxWidth: 'none' }, ...attrs, oninput: (e) => { c[k] = e.target.value; markDirty(); if (k === 'compilerName') drawListSoon(); } });
    const arr = (k) => h('input', { type: 'text', value: c[k].join(';'), oninput: (e) => { c[k] = e.target.value.split(/[;,\s]+/).filter(Boolean); markDirty(); } });
    const num = (k) => h('input', { type: 'number', step: 0.1, value: c[k], oninput: (e) => { c[k] = +e.target.value; markDirty(); } });
    const chk = (k, label) => h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: c[k], onchange: (e) => { c[k] = e.target.checked; markDirty(); } }), label);
    const typeSel = h('select', { onchange: (e) => { c.compilerType = +e.target.value; markDirty(); drawEdit(); } }, COMPILER_TYPES.map((t, i) => h('option', { value: i, selected: i === c.compilerType }, t)));
    const env = h('textarea', { rows: 2, class: 'mono', placeholder: 'PATH=C:\\mingw64\\bin', oninput: (e) => { c.environment = e.target.value.split('\n').map((x) => x.trim()).filter((x) => x.includes('=')); markDirty(); } });
    env.value = c.environment.join('\n');
    const confBody = h('tbody');
    const drawConf = () => {
      confBody.innerHTML = '';
      c.configurationNames.forEach((n, i) => confBody.appendChild(h('tr', null,
        h('td', { style: { width: '150px' } }, h('input', { type: 'text', value: n, disabled: i === 0, style: { width: '100%' }, oninput: (e) => { c.configurationNames[i] = e.target.value; markDirty(); } })),
        c.compilerType !== 2 ? h('td', null, h('input', { type: 'text', value: c.compilerArguments[i], style: { width: '100%' }, class: 'mono', oninput: (e) => { c.compilerArguments[i] = e.target.value; markDirty(); } })) : null,
        c.compilerType !== 0 ? h('td', null, h('input', { type: 'text', value: c.interpreterArguments[i], style: { width: '100%' }, class: 'mono', oninput: (e) => { c.interpreterArguments[i] = e.target.value; markDirty(); } })) : null,
        h('td', { style: { width: '40px' } }, i > 0 ? h('button', { class: 'small danger', onclick: () => { ['configurationNames', 'compilerArguments', 'interpreterArguments'].forEach((k) => c[k].splice(i, 1)); markDirty(); drawConf(); } }, '✕') : null))));
    };
    drawConf();
    editBox.appendChild(h('div', { class: 'section' },
      h('div', { class: 'form-grid' },
        field('名称', text('compilerName')),
        field('类型', typeSel),
        c.compilerType !== 2 ? field('编译器', text('compilerLocation', { class: 'mono' })) : null,
        c.compilerType !== 0 ? field('解释器', text('interpreterLocation', { class: 'mono' })) : null,
        field('源文件扩展名', arr('sourceExtensions'), '分号分隔'),
        c.compilerType === 1 ? field('字节码扩展名', arr('bytecodeExtensions')) : null,
        field('时限倍率', num('timeLimitRatio')),
        field('内存倍率', num('memoryLimitRatio')),
        field('', h('div', null, chk('disableMemoryLimitCheck', '不限制内存'), chk('interpreterAsWatcher', '解释器作为监视器'))),
        field('环境变量', env, '每行一个，如 PATH=…')),
      h('div', { class: 'section' }, h('div', { class: 'section-title' }, '编译配置'),
        h('table', { class: 'grid boxed' }, h('tr', null, h('th', null, '名称'), c.compilerType !== 2 ? h('th', null, '编译参数') : null, c.compilerType !== 0 ? h('th', null, '解释器参数') : null, h('th', null, '')), confBody),
        h('div', { class: 'row', style: { marginTop: '6px' } },
          h('button', { class: 'small plain', onclick: () => { c.configurationNames.push('配置' + c.configurationNames.length); c.compilerArguments.push(c.compilerArguments[0] || ''); c.interpreterArguments.push(c.interpreterArguments[0] || ''); markDirty(); drawConf(); } }, '＋ 配置'),
          h('span', { class: 'hint' }, h('code', null, '%s'), ' 源程序名，', h('code', null, '%s.*'), ' 源文件'))),
      h('div', { class: 'row' },
        h('button', { class: 'small', disabled: cur === 0, onclick: () => { [list[cur - 1], list[cur]] = [list[cur], list[cur - 1]]; cur--; markDirty(); drawList(); drawEdit(); } }, '前移'),
        h('button', { class: 'small', disabled: cur === list.length - 1, onclick: () => { [list[cur + 1], list[cur]] = [list[cur], list[cur + 1]]; cur++; markDirty(); drawList(); drawEdit(); } }, '后移'),
        h('button', { class: 'small danger', onclick: () => { list.splice(cur, 1); cur = Math.min(cur, list.length - 1); markDirty(); drawList(); drawEdit(); } }, '删除此编译器'))));
  };
  const drawListSoon = debounce(drawList, 300);

  const addCustom = () => {
    list.push({ compilerType: 0, compilerName: '新编译器', compilerLocation: '', interpreterLocation: '', sourceExtensions: [], bytecodeExtensions: [], configurationNames: ['default'], compilerArguments: ['-o %s %s.*'], interpreterArguments: [''], timeLimitRatio: 1, memoryLimitRatio: 1, disableMemoryLimitCheck: false, interpreterAsWatcher: false, environment: [] });
    cur = list.length - 1; markDirty(); drawList(); drawEdit();
  };
  const addDetected = async () => {
    let det;
    try { det = await api('GET', '/api/compilers/detect'); } catch (e) { return fail(e); }
    if (!det.length) return toast('未在服务器 PATH 中找到编译器', 'error');
    const boxes = det.map((d) => ({ d, cb: h('input', { type: 'checkbox', checked: !list.some((c) => c.compilerName === d.compilerName) }) }));
    modal({
      title: '自动检测', body: h('table', { class: 'grid' },
        boxes.map(({ d, cb }) => h('tr', null, h('td', null, cb), h('td', null, h('b', null, d.compilerName)), h('td', { class: 'mono muted' }, d.compilerLocation || d.interpreterLocation)))),
      buttons: [{ label: '取消' }, {
        label: '添加', primary: true, onClick: () => {
          for (const { d, cb } of boxes) {
            if (!cb.checked) continue;
            const idx = list.findIndex((c) => c.compilerName === d.compilerName);
            if (idx >= 0) list[idx] = d; else list.push(d);
          }
          cur = list.length - 1; markDirty(); drawList(); drawEdit();
        },
      }],
    });
  };

  el.appendChild(h('div', { class: 'editor-head' }, h('h2', null, '编译器'), dirty,
    h('div', { class: 'right row' },
      h('button', { onclick: addDetected }, '自动检测'),
      h('button', { onclick: addCustom }, '自定义'),
      h('button', {
        class: 'primary', onclick: async () => {
          try { S.compilers = await api('PUT', '/api/compilers', list); dirty.textContent = ''; toast('已保存'); } catch (e) { fail(e); }
        },
      }, '保存'))));
  el.appendChild(listBox);
  el.appendChild(editBox);
  drawList();
  drawEdit();
}

async function renderSecuritySettings(el) {
  const cur = h('input', { type: 'password', autocomplete: 'current-password' });
  const n1 = h('input', { type: 'password', autocomplete: 'new-password' });
  const n2 = h('input', { type: 'password', autocomplete: 'new-password' });
  el.appendChild(h('h2', null, '访问令牌'));
  if (S.status && S.status.tokenIsDefault) el.appendChild(h('p', { class: 'error-text small-text' }, '正在使用默认令牌 123456'));
  el.appendChild(h('div', { class: 'form-grid' },
    field('当前令牌', cur), field('新令牌', n1), field('确认新令牌', n2),
    field('', h('div', null, h('button', {
      class: 'primary', onclick: async () => {
        if (n1.value !== n2.value) return toast('两次输入不一致', 'error');
        try {
          const r = await api('PUT', '/api/auth/token', { currentToken: cur.value, newToken: n1.value });
          S.session = r.session; localStorage.setItem('lemonserver.session', r.session);
          S.status.tokenIsDefault = n1.value === '123456';
          cur.value = n1.value = n2.value = '';
          toast('令牌已修改');
        } catch (e) { fail(e); }
      },
    }, '修改')))));

  el.appendChild(h('h2', { style: { marginTop: '30px' } }, 'API Key'));
  let keys = [];
  try { keys = await api('GET', '/api/apikeys'); } catch (e) { fail(e); }
  const name = h('input', { type: 'text', placeholder: '名称' });
  const custom = h('input', { type: 'text', placeholder: '自定义 Key（可选）', style: { width: '260px' } });
  el.appendChild(h('div', { class: 'row', style: { marginBottom: '12px' } }, name, custom, h('button', {
    class: 'primary', onclick: async () => {
      try {
        const r = await api('POST', '/api/apikeys', { name: name.value, key: custom.value });
        modal({
          title: 'API Key 已创建',
          body: h('div', { style: { maxWidth: '520px' } }, h('div', { class: 'keybox mono' }, r.key), h('p', { class: 'hint' }, '关闭后无法再查看，请保存好。')),
          buttons: [{ label: '复制', onClick: async () => { try { await navigator.clipboard.writeText(r.key); toast('已复制'); } catch (e) { toast('复制失败，请手动复制', 'error'); } return false; } }, { label: '完成', primary: true }],
          onClose: () => route(),
        });
      } catch (e) { fail(e); }
    },
  }, '创建')));
  el.appendChild(keys.length ? h('table', { class: 'grid boxed', style: { maxWidth: '860px' } }, h('tr', null, h('th', null, '名称'), h('th', null, 'Key'), h('th', null, '创建'), h('th', null, '最近使用'), h('th', null, '')),
    keys.map((k) => h('tr', null, h('td', null, k.name), h('td', { class: 'mono muted' }, k.preview), h('td', { class: 'muted' }, k.created), h('td', { class: 'muted' }, k.lastUsed || '—'),
      h('td', null, h('button', {
        class: 'small danger', onclick: async () => {
          if (!await confirmDlg(`删除 API Key “${k.name}”？`, '删除')) return;
          try { await api('DELETE', '/api/apikeys/' + k.id); route(); } catch (e) { fail(e); }
        },
      }, '删除'))))) : h('div', { class: 'muted' }, '暂无'));
  el.appendChild(h('p', { class: 'hint', style: { marginTop: '10px' } }, '请求时携带 ', h('code', null, 'Authorization: Bearer <key>'), ' · ', h('a', { href: '#/api' }, '接口文档')));
}

async function renderFolderSettings(el) {
  const setup = await api('GET', '/api/setup');
  const root = h('input', { type: 'text', value: setup.contestRoot, style: { maxWidth: 'none' } });
  el.appendChild(h('h2', null, '比赛位置'));
  el.appendChild(h('div', { class: 'form-grid' }, field('默认比赛位置', root, '服务器上的绝对路径'), field('配置文件', h('span', { class: 'mono muted' }, setup.configFile))));
  el.appendChild(saveButton(async () => {
    try { await api('PUT', '/api/setup', { contestRoot: root.value.trim() }); toast('已保存'); S.contest = null; } catch (e) { fail(e); }
  }));
}

// ------------------------------------------------------------------------------------------------
// API documentation
// ------------------------------------------------------------------------------------------------
function renderApiDoc() {
  const C = '/api/contests/{name}';
  const rows = [
    ['认证', ''],
    ['GET /api/auth/status', '服务器状态（无需认证）'],
    ['POST /api/auth/login', '{"token"} → {"session"}'],
    ['PUT /api/auth/token', '{"currentToken","newToken"}（仅网页会话）'],
    ['GET · POST /api/apikeys', '列出 / 创建 {"name","key"?}（仅网页会话）'],
    ['DELETE /api/apikeys/{id}', '删除 API Key（仅网页会话）'],
    ['设置', ''],
    ['GET · PUT /api/setup', '{"contestRoot"}'],
    ['GET · PUT /api/settings', '评测设置'],
    ['GET · PUT /api/compilers', '编译器（PUT 完整数组）'],
    ['GET /api/compilers/detect', '检测服务器上的编译器'],
    ['比赛', ''],
    ['GET /api/contests', '比赛列表'],
    ['POST /api/contests', '{"name","title"?} 新建'],
    ['GET · PUT · DELETE ' + C, '打开（试题与成绩）/ 修改 {"title"?,"downZip"?,"public"?} / 删除'],
    ['POST · DELETE ' + C + '/archive', '存档 / 取消存档；存档后禁止修改、评测和覆盖导入，仍可克隆，也可用 PUT ' + C + ' {"public"} 公开或取消公开'],
    ['GET · PUT · DELETE ' + C + '/down-zip', '下载 / 上传（请求体为 zip，保存为 down.zip）/ 清除（&deleteFile=1 同时删除文件）；PUT ' + C + ' {"downZip":"路径"} 指定已有文件'],
    ['POST ' + C + '/clone', '{"name","title"?,"withSubmissions"?:false} 克隆比赛'],
    ['POST /api/import-contest?name=&overwrite=1', '请求体为比赛 zip（含 .cdf，可带一层顶层文件夹），导入为新比赛'],
    ['PUT /api/import-contest/file?id=&path=', '逐个上传比赛文件（id 自定，4–64 位字母数字）'],
    ['POST /api/import-contest/finish?id=&name=&overwrite=1', '完成逐个上传的导入；DELETE /api/import-contest?id= 放弃'],
    ['POST ' + C + '/save', '保存 .cdf'],
    ['试题', ''],
    ['POST ' + C + '/tasks', '新建试题'],
    ['GET · PUT · DELETE ' + C + '/tasks/{i}', 'PUT 只需传要改的字段，testCases 为完整数组'],
    ['POST ' + C + '/tasks/{i}/move', '{"direction":"up"|"down"}'],
    ['GET ' + C + '/scan-tasks', '扫描 data 中的新试题'],
    ['POST ' + C + '/add-tasks', '{"tasks":[{"name","fullScore","timeLimit","memoryLimit"}]}，省略则全部添加'],
    ['选手与评测', ''],
    ['POST ' + C + '/refresh', '刷新选手'],
    ['GET · DELETE ' + C + '/contestants/{who}', '详细结果 / 删除（?deleteFiles=1）'],
    ['GET ' + C + '/contestants/{who}/source/{i}', '源程序'],
    ['POST ' + C + '/cleanup', '{"backup":true} 整理文件'],
    ['POST ' + C + '/judge', '{"mode":"all|unjudged|grey|magenta|state|selected","items":[{"contestant","tasks":[0]}],"tasks"?:[0,2],"refresh"?:true}，加入评测队列，返回 job（position 0 为立即开始）；tasks 限定只评测这些题'],
    ['DELETE ' + C + '/judge', '该比赛的任务全部出队（正在评测的会停止）；评测或排队中的比赛不能修改'],
    ['GET /api/judge-queue', '评测队列 {"running","queue"}；所有比赛共用一个队列，依次评测'],
    ['DELETE /api/judge-queue/{id}', '移出队列（正在评测则停止）'],
    ['源程序变更', '通过文件接口修改 source/ 下的提交后，对应格子变为未评测；内容相同的上传不影响结果（返回 unchanged）'],
    ['GET /api/judge/status?since=N', '当前评测的进度、队列与 id > N 的事件'],
    ['GET ' + C + '/state-summary?tasks=0,2', '各编译状态／测试点结果的格子数，tasks 可选'],
    ['POST ' + C + '/judge/stop', '停止评测：正在评测的格子变为未评测'],
    ['POST ' + C + '/judge/cancel', '取消评测：未评测完的格子保留上次的结果'],
    ['GET ' + C + '/export?format=html|htm|csv', '导出结果；&save=1 保存到比赛文件夹'],
    ['GET ' + C + '/statistics', '统计 HTML'],
    ['文件（root = data | source | contest）', ''],
    ['GET ' + C + '/files?root=&path=&recursive=', '列目录'],
    ['GET ' + C + '/files/download?root=&path=', '下载（文件夹为 zip，&text=1 返回 JSON 文本）'],
    ['PUT ' + C + '/files/upload?root=&path=', '请求体为文件内容'],
    ['PUT ' + C + '/files/text', '{"root","path","content","encoding","eol","expectedModifiedMs"?} 保存文本（< 100 KiB）'],
    ['POST ' + C + '/files/unzip?root=&path=&stripTop=1', '请求体为 zip'],
    ['POST ' + C + '/files/mkdir · delete · rename', '{"root","path"} · {"root","paths"} · {"root","from","to"}'],
    ['POST ' + C + '/files/move · copy', '{"root","paths":[...],"to":"dir","overwrite"?}'],
    ['Testlib for Lemons', ''],
    ['POST ' + C + '/files/compile', '{"root","path","output"?,"compiler"?,"arguments"?,"bundledTestlib"?:true} 在服务器上编译，返回编译输出'],
    ['GET /api/testlib/templates', '内置模板列表（checkers/wcmp.cpp 等）'],
    ['POST ' + C + '/files/template', '{"root","path":"目录","template","name"?} 从模板创建文件'],
    ['GET /api/testlib/testlib.h', '下载 testlib.h'],
    ['多个 CodeHub 共用一场比赛（请求头 X-CodeHub-Instance）', ''],
    ['归属', '某个 CodeHub 第一次在 source/{who} 下建文件夹或上传时，该选手归它所有；其他 CodeHub 再写同名选手返回 409 {"ownedByOther":true}。删除该选手后可重新归属'],
    ['可见范围', '带此请求头时，比赛详情、选手详情、源程序与评测事件只含自己的选手；评测只评测自己的选手（job 带 owner）；不能导出结果或统计'],
    ['游客只读（无需认证，仅公开比赛）', ''],
    ['GET /api/public/contests?archived=0|1', '公开比赛列表，区分当前与已存档比赛'],
    ['GET /api/public/contests/{name}', '成绩表及该比赛的评测状态，不含代码、文件或服务器路径'],
    ['GET /api/public/contests/{name}/contestants/{who}', '结果详情，不含源码及编译输出'],
    ['GET /api/public/contests/{name}/judge/status?since=N', '该公开比赛的详细评测进度与安全事件，不含其他比赛、源码或队列'],
    ['GET /api/public/contests/{name}/export?format=html|htm|csv', '下载公开成绩，不允许 save=1 或保存到服务器'],
  ];
  const o = location.origin;
  shell(h('div', { class: 'page' }, h('div', { class: 'narrow' }, h('div', { class: 'card' },
    h('h2', null, 'REST API'),
    h('p', { class: 'muted', style: { marginTop: 0 } }, '认证：', h('code', null, 'Authorization: Bearer <key>'), ' 或 ', h('code', null, 'X-API-Key'), ' 或 ', h('code', null, '?access_token='), '。错误返回 ', h('code', null, '{"error"}'), '。'),
    h('pre', { class: 'source-view', style: { minWidth: 0 } },
      `K="Authorization: Bearer lsk_xxx"; C=${o}/api/contests/NOIP2026\ncurl -H "$K" -d '{"name":"NOIP2026"}' ${o}/api/contests\ncurl -H "$K" --data-binary @data.zip "$C/files/unzip?root=data&stripTop=1"\ncurl -H "$K" -X POST $C/add-tasks\ncurl -H "$K" --data-binary @source.zip "$C/files/unzip?root=source&stripTop=1"\ncurl -H "$K" -X POST $C/refresh\ncurl -H "$K" -d '{"mode":"all"}' $C/judge\ncurl -H "$K" "$C/judge/status"\ncurl -H "$K" -o result.html "$C/export?format=html"`),
    h('table', { class: 'grid api-doc', style: { marginTop: '16px' } },
      rows.map(([a, b]) => (b ? h('tr', null, h('td', null, a), h('td', { class: 'muted' }, b)) : h('tr', null, h('th', { colspan: 2 }, a)))))))), 'API');
}

boot();
