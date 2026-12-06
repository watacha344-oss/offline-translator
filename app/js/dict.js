// 辞書の読み込みと検索
import { englishBaseForms, deinflect, posMatches, isJapanese } from './morph.js';

const state = {
  en: null,        // EJDict: [[見出し...], [意味...]]
  enIdx: new Map(),
  basic: new Set(),
  extraEn: new Map(), extraJa: new Map(),
  ja: null, jaIdx: new Map(), jaTags: {},
  rev: null,       // 日本語 → 英和の逆引き
};

async function fetchJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

const normEn = (s) => s.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const push = (map, k, v) => { const a = map.get(k); a ? a.push(v) : map.set(k, [v]); };

export async function loadEnglish() {
  const [en, extra] = await Promise.all([fetchJSON('data/en.json'), fetchJSON('data/extra.json')]);
  state.en = en.entries;
  en.entries.forEach(([heads], i) => heads.forEach((h) => push(state.enIdx, normEn(h), i)));
  state.basic = new Set(en.basic.map(normEn));
  for (const e of extra.entries) {
    for (const h of e.h) push(e.lang === 'en' ? state.extraEn : state.extraJa, e.lang === 'en' ? normEn(h) : h, e);
  }
  return { words: en.entries.length, extra: extra.entries.length };
}

export async function loadJapanese() {
  let ja;
  try { ja = await fetchJSON('data/ja.json'); } catch { return null; }
  state.ja = ja.entries;
  state.jaTags = ja.tags || {};
  ja.entries.forEach(([kanji, kana], i) => {
    for (const k of kanji) push(state.jaIdx, k, i);
    for (const k of kana) push(state.jaIdx, k, i);
  });
  return { words: ja.entries.length };
}

export const hasJapanese = () => !!state.ja;

// ------------------------------------------------------------------ 英 → 日
function enEntriesFor(key) {
  const out = [];
  for (const e of state.extraEn.get(key) || []) {
    out.push({ kind: e.t, head: e.h[0], senses: e.m, example: e.ex, lang: 'en' });
  }
  for (const i of state.enIdx.get(key) || []) {
    const [heads, senses] = state.en[i];
    out.push({ kind: 'dict', head: heads.join(', '), senses, basic: state.basic.has(key), lang: 'en' });
  }
  return out;
}

export function lookupEnglish(text) {
  const key = normEn(text).replace(/^[^a-z0-9']+|[^a-z0-9'.]+$/g, '');
  if (!key) return [];
  const results = [];
  const exact = enEntriesFor(key);
  if (exact.length) results.push({ query: key, entries: exact });
  const words = key.split(' ');
  if (words.length === 1) {
    for (const b of englishBaseForms(key)) {
      const es = enEntriesFor(b);
      if (es.length) { results.push({ query: b, from: key, entries: es }); break; }
    }
  } else if (!exact.length) {
    // 熟語の最初の語を原形に戻して探す(gave up → give up)
    for (const b of englishBaseForms(words[0])) {
      const k = [b, ...words.slice(1)].join(' ');
      const es = enEntriesFor(k);
      if (es.length) { results.push({ query: k, from: key, entries: es }); break; }
    }
  }
  return results;
}

const hasEnKey = (k) => state.enIdx.has(k) || state.extraEn.has(k);

// 英文を単語・熟語に区切る(熟語は最長一致でまとめる)
export function tokenizeEnglish(text) {
  const re = /[A-Za-z0-9][A-Za-z0-9'’-]*/g;
  const words = [];
  let m;
  while ((m = re.exec(text))) words.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  const tokens = [];
  for (let i = 0; i < words.length;) {
    let took = 1;
    for (let n = Math.min(6, words.length - i); n >= 2; n--) {
      const ws = words.slice(i, i + n).map((w) => normEn(w.text));
      const variants = [ws.join(' '), ...englishBaseForms(ws[0]).map((b) => [b, ...ws.slice(1)].join(' '))];
      if (variants.some(hasEnKey)) { took = n; break; }
    }
    const span = words.slice(i, i + took);
    tokens.push({ text: text.slice(span[0].start, span[span.length - 1].end), start: span[0].start,
      end: span[span.length - 1].end, phrase: took > 1 });
    i += took;
  }
  return tokens;
}

// ------------------------------------------------------------------ 日 → 英
function buildReverse() {
  state.rev = new Map();
  const clean = (s) => s.replace(/〈[^〉]*〉|《[^》]*》|\([^)]*\)|（[^）]*）|\[[^\]]*\]|[『』]/g, '')
    .replace(/^[…・〜~]+(を|に|が|の|と|へ|で|から)?/, '').replace(/[…〜~]+$/, '').trim();
  state.en.forEach(([heads, senses], i) => {
    for (const s of senses) for (const part of s.split(/[,;，、]/)) {
      const c = clean(part);
      if (c && c.length <= 12) push(state.rev, c, i);
    }
  });
}

function reverseLookup(word) {
  if (!state.rev) buildReverse();
  const idx = [...new Set(state.rev.get(word) || [])];
  // 基本語を先に、短い見出しを先に
  idx.sort((a, b) => {
    const ba = state.basic.has(normEn(state.en[a][0][0])) ? 0 : 1, bb = state.basic.has(normEn(state.en[b][0][0])) ? 0 : 1;
    return ba - bb || state.en[a][0][0].length - state.en[b][0][0].length;
  });
  return idx.slice(0, 20).map((i) => ({ head: state.en[i][0].join(', '), senses: state.en[i][1] }));
}

function jaEntriesFor(word, type) {
  const out = [];
  for (const e of state.extraJa.get(word) || []) {
    out.push({ kind: e.t, head: e.h[0], reading: e.h.slice(1).join('・'), senses: e.m, example: e.ex, lang: 'ja' });
  }
  if (state.ja) for (const i of state.jaIdx.get(word) || []) {
    const [kanji, kana, senses, common] = state.ja[i];
    const pos = senses.flatMap((s) => s[0]);
    if (!posMatches(type, pos)) continue;
    out.push({ kind: 'jmdict', head: kanji[0] || kana[0], reading: kanji.length ? kana.join('・') : kana.slice(1).join('・'),
      others: kanji.slice(1), senses, common: !!common, lang: 'ja' });
  }
  return out;
}

export function lookupJapanese(text) {
  const key = text.trim().replace(/[。、!?！？「」『』\s]/g, '');
  if (!key) return [];
  const results = [];
  const seen = new Set();
  const hira = toHiragana(key);
  const cands = deinflect(key).concat(hira !== key ? deinflect(hira) : []);
  for (const c of cands) {
    let es = jaEntriesFor(c.word, c.type);
    if (!es.length && c.type === 'vs' && c.word.endsWith('する') && c.word.length > 2) {
      es = jaEntriesFor(c.word.slice(0, -2), null).filter((e) => e.kind !== 'jmdict' || e.senses.some((s) => s[0].some((p) => p.startsWith('vs'))));
    }
    es = es.filter((e) => { const k = e.kind + e.head + e.reading; if (seen.has(k)) return false; seen.add(k); return true; });
    if (es.length) results.push({ query: c.word, from: c.word === key ? null : key, why: c.why, entries: es });
    if (results.length >= 3) break;
  }
  // 和英辞書で見つからないときだけ、英和辞書の訳語から逆引きする
  const rev = results.length ? [] : reverseLookup(key);
  if (rev.length) results.push({ query: key, reverse: true, entries: rev.map((r) => ({ kind: 'reverse', ...r, lang: 'en' })) });
  return results;
}

// 日本語の文を辞書の最長一致で区切る
export function tokenizeJapanese(text) {
  const tokens = [];
  const known = (w) => deinflect(w).some((c) => state.extraJa.has(c.word)) || (state.ja && deinflect(w).concat(deinflect(toHiragana(w))).some((c) => {
    const ids = state.jaIdx.get(c.word);
    return ids && ids.some((i) => posMatches(c.type, state.ja[i][2].flatMap((s) => s[0])));
  })) || (!state.ja && state.rev && state.rev.has(w));
  if (!state.rev) buildReverse();
  for (let i = 0; i < text.length;) {
    const ch = text[i];
    if (!isJapanese(ch)) {
      let j = i; while (j < text.length && !isJapanese(text[j])) j++;
      tokens.push({ text: text.slice(i, j), start: i, end: j, plain: true });
      i = j; continue;
    }
    let took = 0;
    for (let n = Math.min(12, text.length - i); n >= 1; n--) {
      const w = text.slice(i, i + n);
      if (!isJapanese(w[w.length - 1])) continue;
      if (known(w)) { took = n; break; }
    }
    if (!took) { tokens.push({ text: ch, start: i, end: i + 1, plain: true }); i++; continue; }
    tokens.push({ text: text.slice(i, i + took), start: i, end: i + took });
    i += took;
  }
  return tokens;
}

const toHiragana = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

export const jaTagLabel = (t) => TAGS[t] || state.jaTags[t] || t;
const TAGS = {
  n: '名詞', 'n-suf': '接尾名詞', 'n-pref': '接頭名詞', 'n-adv': '副詞的名詞', pn: '代名詞', adv: '副詞', 'adv-to': '副詞(と)',
  'adj-i': '形容詞', 'adj-ix': '形容詞', 'adj-na': '形容動詞', 'adj-no': 'の形容詞', 'adj-pn': '連体詞', 'adj-t': 'タルト形容詞', 'adj-f': '連体修飾',
  v1: '一段動詞', 'v1-s': '一段動詞', v5k: '五段動詞', 'v5k-s': '五段動詞', v5g: '五段動詞', v5s: '五段動詞', v5t: '五段動詞', v5n: '五段動詞',
  v5b: '五段動詞', v5m: '五段動詞', v5r: '五段動詞', 'v5r-i': '五段動詞', v5u: '五段動詞', 'v5u-s': '五段動詞', v5aru: '五段動詞',
  vk: 'カ変動詞', vs: 'する動詞', 'vs-i': 'サ変動詞', 'vs-s': 'サ変動詞', vz: 'ザ変動詞', vt: '他動詞', vi: '自動詞',
  exp: '表現', int: '感動詞', conj: '接続詞', prt: '助詞', 'aux-v': '助動詞', aux: '助動詞', 'aux-adj': '補助形容詞', suf: '接尾辞', pref: '接頭辞', ctr: '助数詞', num: '数詞', cop: 'コピュラ',
  sl: 'スラング', 'net-sl': 'ネットスラング', col: '口語', vulg: '卑語', derog: '軽蔑的', joc: 'おどけ', hon: '尊敬語', hum: '謙譲語', pol: '丁寧語',
  fam: 'くだけた', male: '男性語', fem: '女性語', arch: '古語', obs: '廃語', dated: '古風', rare: 'まれ', abbr: '略語', uk: 'かな書き', id: '慣用句',
  proverb: 'ことわざ', yoji: '四字熟語', 'on-mim': '擬音・擬態語', poet: '詩語', form: '硬い表現', chn: '幼児語', sens: '注意語', euph: '婉曲', '4k': '漢字',
};
export const SLANG_TAGS = new Set(['sl', 'net-sl', 'vulg']);
export const COLLOQ_TAGS = new Set(['col', 'fam', 'joc']);
export { isJapanese };
