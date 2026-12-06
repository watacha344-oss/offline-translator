import {
  loadEnglish, loadJapanese, hasJapanese, lookupEnglish, lookupJapanese,
  tokenizeEnglish, tokenizeJapanese, jaTagLabel, SLANG_TAGS, COLLOQ_TAGS, isJapanese,
} from './dict.js';

const $ = (id) => document.getElementById(id);
const input = $('input'), out = $('translation'), chipsEl = $('chips'), entriesEl = $('entries');
const ui = { dir: 'auto', enReady: false, jaState: '読み込み中', ai: 'off', m: null, worker: null, jobId: 0, lastAI: '' };

// ------------------------------------------------------------------ 起動
init();
async function init() {
  renderStatus();
  try {
    const r = await loadEnglish();
    ui.enReady = true;
    ui.enCount = r.words;
  } catch (e) {
    ui.enError = true;
  }
  ui.jaState = 'lazy';
  renderStatus();
  update();
  startAI();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

// 和英辞書は大きいので、日本語を使うときに初めて読み込む
let jaPromise = null;
function ensureJapanese() {
  if (jaPromise) return jaPromise;
  ui.jaState = '読み込み中';
  renderStatus();
  jaPromise = loadJapanese().then((ja) => {
    ui.jaState = ja ? `和英 ${ja.words.toLocaleString()}語` : 'none';
    renderStatus();
    update();
  });
  return jaPromise;
}

// 設定ファイルが古い形式だったときに使う既定値(Web版)
const DEFAULT_AI = {
  source: 'remote', library: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3', sizeMB: 150,
  models: { 'en-ja': { model: 'Kadonox/fugumt-en-ja-onnx', dtype: 'q8' }, 'ja-en': { model: 'Kadonox/fugumt-ja-en-onnx', dtype: 'q8' } },
};
const DIR_LABEL = { 'en-ja': '英→日', 'ja-en': '日→英' };

async function startAI() {
  let cfg;
  try {
    // 設定は必ず最新を読む(古い設定がブラウザに残っていると AI が使えなくなるため)
    const r = await fetch('data/config.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw 0;
    cfg = await r.json();
    if (!cfg.models) cfg = { ...cfg, ...DEFAULT_AI };
  } catch {
    ui.ai = 'none';
    renderStatus(); renderAIState();
    return;
  }
  ui.cfg = cfg;
  ui.m = { 'en-ja': { state: 'idle', pct: 0 }, 'ja-en': { state: 'idle', pct: 0 } };
  $('modelName').textContent = Object.values(cfg.models).map((m) => m.model).join(' / ');
  cleanupOldModels();
  let enabled = cfg.source === 'local';
  try { enabled = enabled || localStorage.getItem('aiEnabled') === '1'; } catch {}
  if (!enabled) { ui.ai = 'optin'; renderStatus(); renderAIState(); scheduleAI(true); return; }
  launchAI();
}

// 以前の大きなモデル(NLLB, 約900MB)の保存分を消して容量を空ける
async function cleanupOldModels() {
  try {
    if (!('caches' in self)) return;
    const c = await caches.open('transformers-cache');
    for (const req of await c.keys()) if (/nllb-200/i.test(req.url)) await c.delete(req);
  } catch {}
}

const isLocalApp = () => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);

function enableAI() {
  try { localStorage.setItem('aiEnabled', '1'); } catch {}
  launchAI();
  scheduleAI(true);
}

function launchAI() {
  ui.ai = 'on';
  if (ui.worker) ui.worker.terminate();
  const w = new Worker('js/worker.js', { type: 'module' });
  ui.worker = w;
  w.onmessage = ({ data }) => {
    const m = data.dir && ui.m[data.dir];
    if (data.type === 'progress') { m.state = 'loading'; m.pct = data.pct; refreshLoading(data.dir); }
    if (data.type === 'ready') { m.state = 'ready'; renderStatus(); renderAIState(); }
    if (data.type === 'error') { m.state = 'error'; m.err = data.message; renderStatus(); renderAIState(); }
    if (data.type === 'result' && data.id === ui.jobId) {
      ui.translating = !data.done;
      ui.gotResult = true;
      if (data.error) showAIError(data.error);
      else { out.textContent = data.text; ui.lastAI = data.text; }
      $('copy').hidden = !data.text || !!data.error;
      renderAIState();
    }
  };
  w.postMessage({ type: 'init', config: ui.cfg });
  w.postMessage({ type: 'prepare', dir: direction() }); // 今の向きのモデルだけ先に用意
  renderStatus(); renderAIState();
}

function refreshLoading(dir) {
  renderStatus(); renderAIState();
  if (dir === ui.jobDir && !ui.gotResult) {
    out.innerHTML = `<span class="placeholder">${DIR_LABEL[dir]}の AI モデルを読み込み中… ${Math.round(ui.m[dir].pct * 100)}%<br>(約${ui.cfg.sizeMB || 150}MB・初回のみ。次回からはオフラインでもすぐ使えます)</span>`;
  }
}

function showAIError(msg) {
  out.innerHTML = `<span class="placeholder">AI 翻訳を起動できませんでした(ネット接続を確認してください): ${esc(msg)}</span>
    <div class="optin" style="margin-top:12px"><button type="button" class="primary" id="retryAI">もう一度試す</button></div>`;
  $('retryAI').onclick = () => scheduleAI(true);
}

function renderStatus() {
  const s = [];
  if (ui.enError) s.push('<span class="warn">英和辞書を読み込めません</span>');
  else s.push(ui.enReady ? `英和 ${ui.enCount.toLocaleString()}語` : '英和 読み込み中…');
  if (ui.jaState === 'lazy') s.push('和英 (日本語入力時に読込)');
  else if (ui.jaState === 'none') s.push('<span class="warn" title="setup を実行すると和英辞書(約20万語)が入ります">和英辞書 未導入</span>');
  else s.push(ui.jaState === '読み込み中' ? '和英 読み込み中…' : ui.jaState);
  if (ui.ai === 'none') s.push('<span class="warn">文章翻訳 未導入</span>');
  else if (ui.ai === 'optin') s.push('文章翻訳 オフ');
  else if (ui.ai === 'on') {
    const parts = Object.entries(ui.m).filter(([, m]) => m.state !== 'idle').map(([d, m]) =>
      m.state === 'loading' ? `AI ${DIR_LABEL[d]} ${Math.round(m.pct * 100)}%` : m.state === 'ready' ? `AI ${DIR_LABEL[d]} ✓` : `<span class="warn">AI ${DIR_LABEL[d]} エラー</span>`);
    s.push(parts.join(' ') || 'AI 準備中');
  }
  $('status').innerHTML = s.map((x) => `<span>${x}</span>`).join('');
}

function renderAIState() {
  const el = $('aiState');
  el.className = 'ai-state';
  const m = ui.m && ui.m[direction()];
  if (ui.ai === 'on' && m && m.state === 'loading') { el.textContent = `AIを準備中… ${Math.round(m.pct * 100)}%`; el.classList.add('working'); }
  else if (ui.translating) { el.textContent = '翻訳中'; el.classList.add('working'); }
  else el.textContent = '';
}

// ------------------------------------------------------------------ 入力
let dictTimer, aiTimer;
input.addEventListener('input', () => {
  clearTimeout(dictTimer); clearTimeout(aiTimer);
  dictTimer = setTimeout(update, 150);
  aiTimer = setTimeout(() => scheduleAI(), 700);
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); update(); scheduleAI(true); }
});
$('clear').onclick = () => { input.value = ''; update(); scheduleAI(); input.focus(); };
$('copy').onclick = () => navigator.clipboard?.writeText(out.textContent);
$('swap').onclick = () => {
  const d = direction();
  if (ui.lastAI && sentenceMode()) input.value = ui.lastAI;
  setDir(d === 'en-ja' ? 'ja-en' : 'en-ja');
};
document.querySelectorAll('.dir button').forEach((b) => (b.onclick = () => setDir(b.dataset.dir)));
function setDir(d) {
  ui.dir = d;
  document.querySelectorAll('.dir button').forEach((b) => b.classList.toggle('on', b.dataset.dir === d));
  update(); scheduleAI(true);
}

function direction() {
  const d = ui.dir !== 'auto' ? ui.dir : isJapanese(input.value) ? 'ja-en' : 'en-ja';
  if (d === 'ja-en' && ui.enReady) ensureJapanese();
  return d;
}

// 単語・熟語として引くか、文章として訳すか
function sentenceMode() {
  const t = input.value.trim();
  if (!t) return false;
  if (direction() === 'en-ja') {
    const n = t.split(/\s+/).length;
    return n > 5 || /[.!?]\s|\n/.test(t) || (n > 1 && !lookupEnglish(t).length);
  }
  return t.length > 10 || /[。！？\n]/.test(t) || !lookupJapanese(t).length;
}

function scheduleAI(force) {
  const t = input.value.trim();
  const d = direction();
  if (!t) { out.innerHTML = ''; ui.lastAI = ''; ui.lastKey = ''; $('copy').hidden = true; return; }
  const single = !sentenceMode();
  if (ui.ai !== 'on') {
    $('copy').hidden = true;
    if (ui.ai === 'optin' && !single) {
      out.innerHTML = `<div class="optin"><p>文章の翻訳には AI 翻訳モデル(FuguMT)を使います。<br>初回だけ、使う向きのモデル(約${ui.cfg.sizeMB || 150}MB)をダウンロードしてブラウザに保存し、次回からはオフラインでも動きます。</p>
        <button type="button" class="primary" id="enableAI">AI 文章翻訳を有効にする</button></div>`;
      $('enableAI').onclick = enableAI;
    } else {
      out.innerHTML = `<span class="placeholder">${single ? '単語の意味は下の辞書に出ます。'
        : ui.ai === 'none' ? (isLocalApp() ? '文章の翻訳には AI 翻訳モデルが必要です。フォルダ内の setup を一度実行してください。'
          : 'AI 翻訳の設定を読み込めませんでした。ページを再読み込みしてください。') : ''}</span>`;
    }
    return;
  }
  if (single) { out.innerHTML = '<span class="placeholder">単語の意味は下の辞書を見てください(意味が複数ある場合はすべて表示します)</span>'; $('copy').hidden = true; ui.lastKey = ''; return; }
  const key = d + '|' + t;
  if (!force && key === ui.lastKey) return;
  ui.lastKey = key;
  ui.jobId++;
  ui.jobDir = d;
  ui.gotResult = false;
  ui.translating = true;
  if (ui.m[d].state !== 'ready') refreshLoading(d);
  renderAIState();
  ui.worker.postMessage({ type: 'translate', id: ui.jobId, text: t, dir: d });
}

// ------------------------------------------------------------------ 辞書表示
let selected = null;
function update() {
  const d = direction();
  $('srcLabel').textContent = d === 'en-ja' ? '英語' : '日本語';
  $('dstLabel').textContent = d === 'en-ja' ? '日本語' : '英語';
  const t = input.value.trim();
  chipsEl.innerHTML = ''; entriesEl.innerHTML = '';
  if (!t || !ui.enReady) return;
  if (!sentenceMode()) { selected = null; showLookup(t, d); return; }
  const tokens = d === 'en-ja' ? tokenizeEnglish(t) : tokenizeJapanese(t);
  for (const tok of tokens) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = tok.text;
    b.className = 'chip' + (tok.phrase ? ' phrase' : '') + (tok.plain ? ' plain' : '');
    if (tok.plain) b.disabled = true;
    else b.onclick = () => { selected = tok.text; markSel(); showLookup(tok.text, d); };
    chipsEl.append(b);
  }
  const hint = document.createElement('div');
  hint.className = 'chips-hint';
  hint.textContent = '語をクリックすると意味を表示します。下線つきは熟語・句動詞です。';
  chipsEl.append(hint);
  if (selected && tokens.some((x) => x.text === selected)) { markSel(); showLookup(selected, d); }
}
function markSel() { chipsEl.querySelectorAll('.chip').forEach((c) => c.classList.toggle('sel', c.textContent === selected)); }

function showLookup(text, d) {
  const groups = d === 'en-ja' || !isJapanese(text) ? lookupEnglish(text) : lookupJapanese(text);
  entriesEl.innerHTML = '';
  if (!groups.length) {
    entriesEl.innerHTML = `<p class="empty">「${esc(text)}」は辞書に見つかりませんでした。${
      d === 'ja-en' && !hasJapanese() ? '和英辞書(JMdict)を入れると見つかる語が大幅に増えます。' : ''}</p>`;
    return;
  }
  for (const g of groups) {
    if (g.from || g.reverse) {
      const p = document.createElement('p');
      p.className = 'group-note';
      p.innerHTML = g.reverse ? `「<b>${esc(g.query)}</b>」を意味に含む英単語`
        : `「${esc(g.from)}」→ 元の形「<b>${esc(g.query)}</b>」${g.why && g.why.length ? '(' + esc(g.why.join('・')) + ')' : ''}`;
      entriesEl.append(p);
    }
    if (g.reverse) { entriesEl.append(renderReverse(g.entries)); continue; }
    for (const e of g.entries) entriesEl.append(renderEntry(e));
  }
}

function renderEntry(e) {
  const div = document.createElement('article');
  div.className = 'entry';
  const badges = [];
  if (e.kind === 'slang') badges.push('<span class="badge slang">スラング</span>');
  if (e.kind === 'idiom') badges.push('<span class="badge idiom">熟語・句動詞</span>');
  if (e.kind === 'dict' && e.senses.some((s) => s.includes('《俗》'))) badges.push('<span class="badge slang">俗語の意味あり</span>');
  if (e.kind === 'jmdict' && e.senses.some((s) => s[2].some((t) => SLANG_TAGS.has(t)))) badges.push('<span class="badge slang">スラングの意味あり</span>');
  if (e.basic) badges.push('<span class="badge quiet">基本2000語</span>');
  if (e.common) badges.push('<span class="badge quiet">よく使う語</span>');
  const n = e.senses.length;
  if (n > 1) badges.push(`<span class="badge quiet">意味 ${n}件</span>`);
  const reading = e.reading ? `<span class="reading">${esc(e.reading)}</span>` : '';
  const others = e.others && e.others.length ? `<span class="reading">(${esc(e.others.join('・'))})</span>` : '';
  let senses;
  if (e.kind === 'jmdict') senses = renderJmSenses(e.senses);
  else senses = e.senses.map((s) => `<li class="${s.includes('《俗》') ? 'is-slang' : ''}">${fmtEj(s)}</li>`).join('');
  div.innerHTML = `<div class="entry-head"><span class="headword" lang="${e.lang}">${esc(e.head)}</span>${reading}${others}${badges.join('')}</div>
    <ol class="senses">${senses}</ol>${n > LIMIT ? `<button type="button" class="text more">残り ${n - LIMIT} 件の意味も表示</button>` : ''}${e.example ? `<div class="example" lang="${e.lang}">${esc(e.example)}</div>` : ''}`;
  if (n > LIMIT) {
    const items = [...div.querySelectorAll('ol.senses > li')];
    items.slice(LIMIT).forEach((li) => (li.hidden = true));
    div.querySelector('.more').onclick = (ev) => { items.forEach((li) => (li.hidden = false)); ev.target.remove(); };
  }
  return div;
}
const LIMIT = 12;

function renderJmSenses(senses) {
  let lastPos = '';
  return senses.map(([pos, gloss, misc, field, info]) => {
    const posTxt = [...new Set(pos.map(jaTagLabel))].join('・');
    const showPos = posTxt && posTxt !== lastPos;
    lastPos = posTxt;
    const tags = misc.map((t) => `<span class="tag ${SLANG_TAGS.has(t) || COLLOQ_TAGS.has(t) ? 'slang' : ''}">${esc(jaTagLabel(t))}</span>`).join('')
      + field.map((t) => `<span class="tag">${esc(jaTagLabel(t))}</span>`).join('');
    const slang = misc.some((t) => SLANG_TAGS.has(t));
    return `<li class="${slang ? 'is-slang' : ''}">${showPos ? `<span class="pos">${esc(posTxt)}</span>` : ''}<span lang="en">${esc(gloss)}</span>${tags}${info ? ` <span class="note">(${esc(info)})</span>` : ''}</li>`;
  }).join('');
}

function renderReverse(list) {
  const box = document.createElement('div');
  box.className = 'entry rev';
  for (const r of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.lang = 'en'; b.textContent = r.head;
    b.onclick = () => { input.value = r.head.split(',')[0]; setDir('auto'); };
    const s = document.createElement('span');
    s.textContent = r.senses.slice(0, 3).map((x) => x.replace(/[『』]/g, '')).join(' / ');
    box.append(b, s);
  }
  return box;
}

// EJDict の記号を見やすく整形
function fmtEj(s) {
  return esc(s)
    .replace(/『([^』]*)』/g, '<b>$1</b>')
    .replace(/《俗》/g, '<span class="tag slang">俗語</span>')
    .replace(/《話》/g, '<span class="tag slang">口語</span>')
    .replace(/《米》/g, '<span class="tag">米</span>').replace(/《英》/g, '<span class="tag">英</span>')
    .replace(/〈C〉/g, '<span class="tag">可算</span>').replace(/〈U〉/g, '<span class="tag">不可算</span>')
    .replace(/《([^》]*)》/g, '<span class="note">《$1》</span>');
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
