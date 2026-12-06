// 文章翻訳(AIモデル)を画面とは別のスレッドで動かす
let translator = null;
let cfg = null;
let busy = false;
let pending = null; // 最新の依頼だけを残す

self.onmessage = async ({ data }) => {
  if (data.type === 'load') return load(data.config);
  if (data.type === 'translate') {
    pending = data;
    if (!busy) run();
  }
};

async function load(config) {
  cfg = config;
  try {
    // remote: Web版(部品とモデルをネットから取り、ブラウザに保存) / local: setup 済みのPC版
    const remote = cfg.source !== 'local';
    const { pipeline, env } = await import(remote ? cfg.library : '../vendor/transformers.min.js');
    env.allowRemoteModels = remote;
    env.allowLocalModels = !remote;
    env.useBrowserCache = remote;          // 一度ダウンロードしたら次回からオフラインで動く
    if (!remote) {
      env.localModelPath = new URL('../models/', self.location.href).href;
      env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', self.location.href).href;
    }
    if (self.crossOriginIsolated) {
      env.backends.onnx.wasm.numThreads = Math.min(4, navigator.hardwareConcurrency || 2);
    }
    const files = {};
    translator = await pipeline('translation', cfg.model, {
      dtype: cfg.dtype || 'q8',
      device: 'wasm',
      progress_callback: (p) => {
        if (p.status === 'progress' && p.total) {
          files[p.file] = [p.loaded, p.total];
          const all = Object.values(files);
          const pct = all.reduce((a, [l]) => a + l, 0) / all.reduce((a, [, t]) => a + t, 0);
          self.postMessage({ type: 'progress', pct });
        }
      },
    });
    self.postMessage({ type: 'ready' });
  } catch (e) {
    self.postMessage({ type: 'error', message: String(e && e.message || e) });
  }
}

// 文ごとに分けて訳し、できた順に画面へ送る
function splitSentences(text) {
  const out = [];
  for (const para of text.split(/\n+/)) {
    const parts = para.match(/[^.!?。！？]+(?:[.!?。！？]+["'」』)]*|$)/g) || [];
    const merged = [];
    for (const p of parts.map((s) => s.trim()).filter(Boolean)) {
      // "Mr." のような短い断片は前とつなぐ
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
    if (!translator) {
      self.postMessage({ type: 'result', id: job.id, text: '', done: true, error: 'モデルが読み込まれていません' });
      continue;
    }
    const src = cfg.lang[job.src], tgt = cfg.lang[job.tgt];
    const paras = splitSentences(job.text);
    const outParas = paras.map(() => []);
    try {
      for (let p = 0; p < paras.length; p++) {
        for (const sentence of paras[p]) {
          if (pending) break; // 新しい入力が来たら打ち切る
          const [r] = await translator(sentence, { src_lang: src, tgt_lang: tgt, max_new_tokens: 256 });
          outParas[p].push(r.translation_text);
          self.postMessage({ type: 'result', id: job.id, text: join(outParas, tgt), done: false });
        }
      }
      if (!pending) self.postMessage({ type: 'result', id: job.id, text: join(outParas, tgt), done: true });
    } catch (e) {
      self.postMessage({ type: 'result', id: job.id, text: '', done: true, error: String(e && e.message || e) });
    }
  }
  busy = false;
}

const join = (paras, tgt) => paras.map((s) => s.join(/jpn|^ja$/.test(tgt) ? '' : ' ')).join('\n');
