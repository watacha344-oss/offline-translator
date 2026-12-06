// Vercel のビルド時に和英辞書(JMdict)を取得して app/data/ja.json を作る(Node.js 標準機能のみ)
//   node tools/build_ja.mjs                     最新版をダウンロード
//   node tools/build_ja.mjs --file x.json.tgz   手元のファイルから作る
// 失敗してもビルドは止めない(和英辞書なしでアプリは動く)
import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'app', 'data', 'ja.json');
const REPO = 'scriptin/jmdict-simplified';
const UA = { 'User-Agent': 'offline-translator-build' };

async function latestAssetUrl() {
  // API(回数制限あり)を使わず、latest のリダイレクト先からタグ名を得る
  const r = await fetch(`https://github.com/${REPO}/releases/latest`, { redirect: 'manual', headers: UA });
  const loc = r.headers.get('location') || '';
  const tag = decodeURIComponent(loc.split('/tag/')[1] || '');
  if (tag) return `https://github.com/${REPO}/releases/download/${encodeURIComponent(tag)}/jmdict-eng-${tag}.json.tgz`;
  const api = await (await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: UA })).json();
  const a = (api.assets || []).find((x) => /^jmdict-eng-\d[^/]*\.json\.tgz$/.test(x.name));
  if (!a) throw new Error('リリースに jmdict-eng の tgz が見つかりません');
  return a.browser_download_url;
}

function untarFirstJson(buf) {
  let off = 0;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const name = (str(345, 500) ? str(345, 500) + '/' : '') + str(0, 100);
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156]);
    off += 512;
    if ((type === '0' || type === '\0') && name.endsWith('.json')) return buf.subarray(off, off + size).toString('utf8');
    off += Math.ceil(size / 512) * 512;
  }
  throw new Error('tgz の中に .json がありません');
}

function convert(data) {
  const entries = [];
  for (const w of data.words) {
    const kanji = (w.kanji || []).map((k) => k.text);
    const kana = (w.kana || []).map((k) => k.text);
    const common = [...(w.kanji || []), ...(w.kana || [])].some((k) => k.common);
    const senses = [];
    for (const s of w.sense || []) {
      const gl = (s.gloss || []).filter((g) => (g.lang || 'eng') === 'eng').map((g) => g.text);
      if (!gl.length) continue;
      senses.push([s.partOfSpeech || [], gl.join('; '), s.misc || [], s.field || [], (s.info || []).join('; ')]);
    }
    if (senses.length) entries.push([kanji, kana, senses, common ? 1 : 0]);
  }
  return { source: 'JMdict (EDRDG, CC BY-SA 4.0)', tags: data.tags || {}, entries };
}

async function main() {
  const i = process.argv.indexOf('--file');
  let buf;
  if (i > 0) buf = readFileSync(process.argv[i + 1]);
  else {
    const url = await latestAssetUrl();
    console.log('JMdict を取得:', url);
    const r = await fetch(url, { headers: UA });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    buf = Buffer.from(await r.arrayBuffer());
  }
  const json = untarFirstJson(gunzipSync(buf));
  const out = convert(JSON.parse(json));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out));
  console.log(`和英辞書: ${out.entries.length} 語 -> app/data/ja.json (${(readFileSync(OUT).length / 1e6).toFixed(1)} MB)`);
}

main().catch((e) => {
  console.warn('⚠ 和英辞書を作れませんでした(和英辞書なしで続行):', e.message);
  if (existsSync(OUT)) console.warn('  既存の ja.json を使います');
});
