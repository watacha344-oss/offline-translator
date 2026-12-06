// 文章翻訳(AIモデル)を画面とは別のスレッドで動かす
// 向き(en-ja / ja-en)ごとに小さいモデルを使い、必要になった向きだけ読み込む
let cfg = null;
let lib = null;
const models = {};   // dir -> Promise<translator>
let busy = false;
let pending = null;  // 最新の依頼だけを残す

self.onmessage = ({ data }) => {
  if (data.type === 'init') { cfg = data.config; return; }
  if (data.type === 'prepare') { getModel(data.dir).catch(() => {}); return; }
  if (data.type === 'translate') {
    pending = data;
    if (!busy) run();
  }
};

async function library() {
  if (lib) return lib;
  const remote = cfg.source !== 'local';
  lib = await import(remote ? cfg.library : '../vendor/transformers.min.js');
  const { env } = lib;
  env.allowRemoteModels = remote;
  env.allowLocalModels = !remote;
  env.useBrowserCache = remote; // 一度ダウンロードしたら次回からオフラインで動く
  if (!remote) {
    env.localModelPath = new URL('../models/', self.location.href).href;
    env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', self.location.href).href;
  }
  if (self.crossOriginIsolated) env.backends.onnx.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 2);
  return lib;
}

function getModel(dir) {
  if (models[dir]) return models[dir];
  const m = cfg.models[dir];
  models[dir] = (async () => {
    const { pipeline } = await library();
    const files = {};
    self.postMessage({ type: 'progress', dir, pct: 0 });
    const t = await pipeline('translation', m.model, {
      dtype: m.dtype || 'q8',
      device: 'wasm',
      progress_callback: (p) => {
        if (p.status === 'progress' && p.total) {
          files[p.file] = [p.loaded, p.total];
          const all = Object.values(files);
          self.postMessage({ type: 'progress', dir, pct: all.reduce((a, [l]) => a + l, 0) / all.reduce((a, [, x]) => a + x, 0) });
        }
      },
    });
    self.postMessage({ type: 'ready', dir });
    return t;
  })().catch((e) => {
    delete models[dir];
    self.postMessage({ type: 'error', dir, message: String((e && e.message) || e) });
    throw e;
  });
  return models[dir];
}

// 文ごとに分けて訳し、できた順に画面へ送る
function splitSentences(text) {
  const out = [];
  for (const para of text.split(/\n+/)) {
    const parts = para.match(/[^.!?。！？]+(?:[.!?。！？]+["'」』)]*|$)/g) || [];
    const merged = [];
    for (const p of parts.map((s) => s.trim()).filter(Boolean)) {
      if (merged.length && merged[merged.length - 1].length < 4) merged[merged.length - 1] += ' ' + p;
      else merged.push(p);
    }
    out.push(merged);
  }
  return out;
}

async function run() {
  busy = true;
  while (pending) {
    const job = pending;
    pending = null;
    let translator;
    try { translator = await getModel(job.dir); } catch (e) {
      self.postMessage({ type: 'result', id: job.id, text: '', done: true, error: String((e && e.message) || e) });
      continue;
    }
    const m = cfg.models[job.dir];
    const opts = { max_new_tokens: 256, ...(m.src ? { src_lang: m.src, tgt_lang: m.tgt } : {}) };
    const sep = job.dir === 'en-ja' ? '' : ' ';
    const paras = splitSentences(job.text);
    const outParas = paras.map(() => []);
    const join = () => outParas.map((s) => s.join(sep)).join('\n');
    try {
      for (let p = 0; p < paras.length && !pending; p++) {
        for (const sentence of paras[p]) {
          if (pending) break; // 新しい入力が来たら打ち切る
          const [r] = await translator(sentence, opts);
          outParas[p].push(r.translation_text.trim());
          self.postMessage({ type: 'result', id: job.id, text: join(), done: false });
        }
      }
      if (!pending) self.postMessage({ type: 'result', id: job.id, text: join(), done: true });
    } catch (e) {
      self.postMessage({ type: 'result', id: job.id, text: '', done: true, error: String((e && e.message) || e) });
    }
  }
  busy = false;
}
