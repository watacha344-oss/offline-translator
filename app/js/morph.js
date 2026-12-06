// 語形変化の処理:英語は原形への還元、日本語は活用形から辞書形への還元

// ------------------------------------------------------------------ 英語
const IRREGULAR = {
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', being: 'be',
  has: 'have', had: 'have', having: 'have', does: 'do', did: 'do', done: 'do',
  went: 'go', gone: 'go', goes: 'go', ate: 'eat', eaten: 'eat', saw: 'see', seen: 'see',
  took: 'take', taken: 'take', gave: 'give', given: 'give', came: 'come', got: 'get', gotten: 'get',
  made: 'make', said: 'say', knew: 'know', known: 'know', thought: 'think', told: 'tell',
  found: 'find', left: 'leave', felt: 'feel', brought: 'bring', bought: 'buy', caught: 'catch',
  taught: 'teach', fought: 'fight', sought: 'seek', began: 'begin', begun: 'begin', ran: 'run',
  wrote: 'write', written: 'write', spoke: 'speak', spoken: 'speak', broke: 'break', broken: 'break',
  chose: 'choose', chosen: 'choose', drove: 'drive', driven: 'drive', rode: 'ride', ridden: 'ride',
  rose: 'rise', risen: 'rise', fell: 'fall', fallen: 'fall', forgot: 'forget', forgotten: 'forget',
  froze: 'freeze', frozen: 'freeze', stole: 'steal', stolen: 'steal', woke: 'wake', woken: 'wake',
  wore: 'wear', worn: 'wear', tore: 'tear', torn: 'tear', swore: 'swear', sworn: 'swear',
  bore: 'bear', born: 'bear', borne: 'bear', drew: 'draw', drawn: 'draw', grew: 'grow', grown: 'grow',
  threw: 'throw', thrown: 'throw', flew: 'fly', flown: 'fly', blew: 'blow', blown: 'blow',
  showed: 'show', shown: 'show', sang: 'sing', sung: 'sing', rang: 'ring', rung: 'ring',
  drank: 'drink', drunk: 'drink', swam: 'swim', swum: 'swim', sank: 'sink', sunk: 'sink',
  shrank: 'shrink', shrunk: 'shrink', stank: 'stink', sprang: 'spring', sprung: 'spring',
  hid: 'hide', hidden: 'hide', bit: 'bite', bitten: 'bite', lay: 'lie', lain: 'lie', laid: 'lay',
  paid: 'pay', sold: 'sell', held: 'hold', stood: 'stand', understood: 'understand',
  meant: 'mean', met: 'meet', sent: 'send', spent: 'spend', built: 'build', lent: 'lend',
  lost: 'lose', slept: 'sleep', kept: 'keep', swept: 'sweep', wept: 'weep', crept: 'creep',
  dealt: 'deal', dreamt: 'dream', learnt: 'learn', burnt: 'burn', spelt: 'spell', spilt: 'spill',
  led: 'lead', fed: 'feed', fled: 'flee', bled: 'bleed', bred: 'breed', sped: 'speed', slid: 'slide',
  heard: 'hear', shot: 'shoot', stuck: 'stick', struck: 'strike', strung: 'string', swung: 'swing',
  hung: 'hang', dug: 'dig', won: 'win', spun: 'spin', clung: 'cling', flung: 'fling', stung: 'sting',
  wound: 'wind', ground: 'grind', bound: 'bind', shook: 'shake', shaken: 'shake',
  forgave: 'forgive', forgiven: 'forgive', forbade: 'forbid', forbidden: 'forbid', mistook: 'mistake',
  mistaken: 'mistake', overtook: 'overtake', overtaken: 'overtake', undertook: 'undertake',
  withdrew: 'withdraw', withdrawn: 'withdraw', arose: 'arise', arisen: 'arise', awoke: 'awake',
  awoken: 'awake', became: 'become', overcame: 'overcome', sat: 'sit', lit: 'light', slew: 'slay',
  children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', geese: 'goose',
  mice: 'mouse', people: 'person', lives: 'life', wives: 'wife', knives: 'knife', leaves: 'leaf',
  halves: 'half', selves: 'self', wolves: 'wolf', shelves: 'shelf', thieves: 'thief',
  phenomena: 'phenomenon', criteria: 'criterion', data: 'datum', analyses: 'analysis', crises: 'crisis',
  theses: 'thesis', hypotheses: 'hypothesis', bacteria: 'bacterium', media: 'medium',
  better: 'good', best: 'good', worse: 'bad', worst: 'bad', more: 'much', most: 'much',
  less: 'little', least: 'little', further: 'far', furthest: 'far', farther: 'far', farthest: 'far',
  "can't": 'can', "won't": 'will', "don't": 'do', "doesn't": 'do', "didn't": 'do',
  "isn't": 'be', "aren't": 'be', "wasn't": 'be', "weren't": 'be', "i'm": 'be',
};

const VOWEL = /[aeiou]/;

// 原形の候補を、可能性の高い順に返す
export function englishBaseForms(word) {
  const w = word.toLowerCase().replace(/[’`]/g, "'");
  const out = [];
  const add = (x) => { if (x && x.length > 1 && x !== w && !out.includes(x)) out.push(x); };
  if (IRREGULAR[w]) add(IRREGULAR[w]);
  let s = w.replace(/'s$|s'$/, '');
  if (s !== w) { add(s); }
  const stem = (base) => {
    add(base);
    add(base + 'e');
    if (/([bcdfghjklmnprstvz])\1$/.test(base)) add(base.slice(0, -1)); // stopped → stop
  };
  if (s.endsWith('ies') && s.length > 4) add(s.slice(0, -3) + 'y');
  if (s.endsWith('es')) add(s.slice(0, -2));
  if (s.endsWith('s') && !s.endsWith('ss')) add(s.slice(0, -1));
  if (s.endsWith('ied')) add(s.slice(0, -3) + 'y');
  if (s.endsWith('ed') && s.length > 3) stem(s.slice(0, -2));
  if (s.endsWith('ing') && s.length > 4) {
    const b = s.slice(0, -3);
    if (VOWEL.test(b)) stem(b);
    if (b.endsWith('y')) add(b.slice(0, -1) + 'ie'); // lying → lie
  }
  if (s.endsWith('ier')) add(s.slice(0, -3) + 'y');
  if (s.endsWith('iest')) add(s.slice(0, -4) + 'y');
  if (s.endsWith('er') && s.length > 3) stem(s.slice(0, -2));
  if (s.endsWith('est') && s.length > 4) stem(s.slice(0, -3));
  if (s.endsWith('ily')) add(s.slice(0, -3) + 'y');
  if (s.endsWith('ly') && s.length > 4) add(s.slice(0, -2));
  return out;
}

// ------------------------------------------------------------------ 日本語
// [活用語尾, 置き換え, この形が満たすべき種類(nullは何でも), 戻した結果の種類, 説明]
const R = [];
const rule = (from, to, req, prod, why) => R.push([from, to, req, prod, why]);
const V5 = [['く', 'か', 'き', 'け', 'こ', 'い'], ['ぐ', 'が', 'ぎ', 'げ', 'ご', 'い'], ['す', 'さ', 'し', 'せ', 'そ', 'し'],
  ['つ', 'た', 'ち', 'て', 'と', 'っ'], ['ぬ', 'な', 'に', 'ね', 'の', 'ん'], ['ぶ', 'ば', 'び', 'べ', 'ぼ', 'ん'],
  ['む', 'ま', 'み', 'め', 'も', 'ん'], ['る', 'ら', 'り', 'れ', 'ろ', 'っ'], ['う', 'わ', 'い', 'え', 'お', 'っ']];

// 丁寧形
rule('ました', 'ます', null, 'masu', '過去'); rule('ません', 'ます', null, 'masu', '否定');
rule('ませんでした', 'ます', null, 'masu', '否定過去'); rule('ましょう', 'ます', null, 'masu', '勧誘');
rule('まして', 'ます', null, 'masu', 'て形');
rule('ます', 'る', 'masu', 'v1', '丁寧'); rule('します', 'する', 'masu', 'vs', '丁寧'); rule('きます', 'くる', 'masu', 'vk', '丁寧');
rule('来ます', '来る', 'masu', 'vk', '丁寧');
// 一段動詞
rule('た', 'る', null, 'v1', '過去'); rule('て', 'る', null, 'v1', 'て形'); rule('ない', 'る', 'adji', 'v1', '否定');
rule('られる', 'る', 'v1', 'v1', '受身・可能'); rule('させる', 'る', 'v1', 'v1', '使役'); rule('れる', 'る', 'v1', 'v1', '可能(ら抜き)');
rule('よう', 'る', null, 'v1', '意志'); rule('ろ', 'る', null, 'v1', '命令'); rule('れば', 'る', null, 'v1', '仮定');
rule('たい', 'る', 'adji', 'v1', '希望'); rule('ず', 'る', null, 'v1', '否定');
// 五段動詞
for (const [u, a, i, e, o, ta] of V5) {
  rule(i + 'ます', u, 'masu', 'v5', '丁寧');
  rule(a + 'ない', u, 'adji', 'v5', '否定'); rule(a + 'ず', u, null, 'v5', '否定');
  rule(a + 'れる', u, 'v1', 'v5', '受身'); rule(a + 'せる', u, 'v1', 'v5', '使役');
  rule(e + 'る', u, 'v1', 'v5', '可能'); rule(e + 'ば', u, null, 'v5', '仮定'); rule(e, u, null, 'v5', '命令');
  rule(o + 'う', u, null, 'v5', '意志'); rule(i + 'たい', u, 'adji', 'v5', '希望');
  const voiced = ['ぬ', 'ぶ', 'む', 'ぐ'].includes(u);
  if (u === 'す') { rule('した', 'す', null, 'v5', '過去'); rule('して', 'す', null, 'v5', 'て形'); continue; }
  rule(ta + (voiced ? 'だ' : 'た'), u, null, 'v5', '過去');
  rule(ta + (voiced ? 'で' : 'て'), u, null, 'v5', 'て形');
}
rule('いった', 'いく', null, 'v5', '過去'); rule('いって', 'いく', null, 'v5', 'て形');
rule('行った', '行く', null, 'v5', '過去'); rule('行って', '行く', null, 'v5', 'て形');
// サ変・カ変
for (const [f, t] of [['した', 'する'], ['して', 'する'], ['しない', 'する'], ['される', 'する'], ['させる', 'する'],
  ['しよう', 'する'], ['しろ', 'する'], ['すれば', 'する'], ['したい', 'する'], ['できる', 'する'], ['せず', 'する']]) rule(f, t, null, 'vs', 'サ変');
for (const [f, t] of [['きた', 'くる'], ['きて', 'くる'], ['こない', 'くる'], ['こられる', 'くる'], ['こさせる', 'くる'],
  ['こよう', 'くる'], ['こい', 'くる'], ['くれば', 'くる'], ['来た', '来る'], ['来て', '来る'], ['来ない', '来る'],
  ['来られる', '来る'], ['来れば', '来る'], ['来よう', '来る'], ['来い', '来る']]) rule(f, t, null, 'vk', 'カ変');
// 形容詞
rule('かった', 'い', null, 'adji', '過去'); rule('くて', 'い', null, 'adji', 'て形'); rule('く', 'い', null, 'adji', '連用');
rule('ければ', 'い', null, 'adji', '仮定'); rule('くない', 'い', 'adji', 'adji', '否定'); rule('さ', 'い', null, 'adji', '名詞化');
rule('そう', 'い', null, 'adji', '様態'); rule('すぎる', 'い', 'v1', 'adji', '過度'); rule('かろう', 'い', null, 'adji', '推量');
// 補助的な形
rule('ている', 'て', 'v1', 'te', '進行'); rule('てる', 'て', 'v1', 'te', '進行'); rule('でいる', 'で', 'v1', 'te', '進行');
rule('でる', 'で', 'v1', 'te', '進行'); rule('ちゃう', 'て', 'v5', 'te', '完了'); rule('じゃう', 'で', 'v5', 'te', '完了');
rule('ておく', 'て', 'v5', 'te', '準備'); rule('てしまう', 'て', 'v5', 'te', '完了'); rule('とく', 'て', 'v5', 'te', '準備');

const POS_OK = {
  v1: (p) => p.startsWith('v1'), v5: (p) => p.startsWith('v5'), vk: (p) => p === 'vk',
  vs: (p) => p.startsWith('vs'), adji: (p) => p.startsWith('adj-i'),
};

// 活用形から辞書形の候補を作る(最大4段まで重ねる)
const memo = new Map();
export function deinflect(word) {
  const hit = memo.get(word);
  if (hit) return hit;
  if (memo.size > 20000) memo.clear();
  const results = [{ word, type: null, why: [] }];
  const seen = new Set([word + '|']);
  for (let i = 0; i < results.length && results.length < 200; i++) {
    const c = results[i];
    if (c.why.length >= 4) continue;
    for (const [from, to, req, prod, why] of R) {
      if (!c.word.endsWith(from) || c.word.length <= from.length - to.length) continue;
      if (req && c.type && c.type !== req) continue;
      const w = c.word.slice(0, c.word.length - from.length) + to;
      if (!w || w.length < 1) continue;
      const key = w + '|' + prod;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({ word: w, type: prod, why: [why, ...c.why] });
    }
  }
  memo.set(word, results);
  return results;
}

// 辞書の品詞タグが、戻した種類と合うか
export function posMatches(type, posList) {
  if (!type) return true;
  const ok = POS_OK[type];
  if (!ok) return false; // masu / te などの途中形は辞書形ではない
  return posList.some(ok);
}

export const isJapanese = (s) => /[぀-ヿ㐀-鿿ｦ-ﾟ々〆ー]/.test(s);
