#!/usr/bin/env python3
"""初回セットアップ(インターネットが必要なのはこの1回だけ)。

ダウンロードするもの:
  1. JMdict(和英辞書、約20万語)          … 約 15 MB
  2. Transformers.js(ブラウザでAIを動かす部品)… 約 30〜80 MB
  3. AI翻訳モデル(初期値: NLLB-200 600M)      … 約 1 GB

使い方:
  python tools/setup.py                 全部
  python tools/setup.py --skip-model    辞書だけ(文章翻訳なし)
  python tools/setup.py --model Xenova/m2m100_418M   別のモデルを使う

途中で止まっても、もう一度実行すれば続きから再開します。
"""
import argparse
import json
import re
import ssl
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
DL = ROOT / "downloads"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_dicts  # noqa: E402

UA = {"User-Agent": "offline-translator-setup/1.0"}
try:
    import certifi  # あれば使う(macOS の証明書エラー対策)
    CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:
    CTX = ssl.create_default_context()


def get_json(url):
    req = urllib.request.Request(url, headers={**UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, context=CTX, timeout=60) as r:
        return json.load(r)


def download(url, dest, label=None):
    dest = Path(dest)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  ✓ {label or dest.name}(取得済み)")
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(dest.name + ".part")
    have = part.stat().st_size if part.exists() else 0
    headers = dict(UA)
    if have:
        headers["Range"] = f"bytes={have}-"
    req = urllib.request.Request(url, headers=headers)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, context=CTX, timeout=120) as r:
                if have and r.status != 206:  # 再開できないサーバーなら最初から
                    have = 0
                total = int(r.headers.get("Content-Length") or 0) + have
                mode = "ab" if have else "wb"
                done, t0 = have, time.time()
                with open(part, mode) as f:
                    while True:
                        chunk = r.read(1 << 20)
                        if not chunk:
                            break
                        f.write(chunk)
                        done += len(chunk)
                        if total:
                            pct = done * 100 // total
                            sp = (done - have) / max(time.time() - t0, 0.1) / 1e6
                            print(f"\r  ↓ {label or dest.name}: {pct:3d}% ({done/1e6:.0f}/{total/1e6:.0f} MB, {sp:.1f} MB/s)",
                                  end="", flush=True)
            print()
            part.rename(dest)
            return dest
        except Exception as e:  # ネットワークの瞬断などは数回やり直す
            print(f"\n  ! {label or dest.name}: {e}(再試行 {attempt + 1}/3)")
            have = part.stat().st_size if part.exists() else 0
            if have:
                req = urllib.request.Request(url, headers={**UA, "Range": f"bytes={have}-"})
            time.sleep(3)
    raise RuntimeError(f"ダウンロードに失敗しました: {url}")


# ------------------------------------------------------------------ 1. JMdict
def setup_jmdict():
    print("\n[1/3] 和英辞書 JMdict")
    if (APP / "data" / "ja.json").exists():
        print("  ✓ app/data/ja.json(作成済み)")
        return
    path = None
    try:
        rel = get_json("https://api.github.com/repos/scriptin/jmdict-simplified/releases/latest")
        for a in rel.get("assets", []):
            if re.match(r"^jmdict-eng-\d[^/]*\.json\.(zip|tgz)$", a["name"]):
                path = download(a["browser_download_url"], DL / a["name"])
                break
    except Exception as e:
        print(f"  ! GitHub から取得できませんでした: {e}")
    if path is None:
        print("  → EDRDG の配布元から取得します")
        path = download("http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz", DL / "JMdict_e.gz")
    build_dicts.build_ja(path)


# ---------------------------------------------------------- 2. Transformers.js
def _npm_files(pkg, version):
    data = get_json(f"https://data.jsdelivr.com/v1/packages/npm/{pkg}@{version}?structure=flat")
    return [f["name"] for f in data["files"]]


def setup_transformers():
    print("\n[2/3] Transformers.js(ブラウザでAIを動かす部品)")
    vendor = APP / "vendor"
    if (vendor / "transformers.min.js").exists() and any(vendor.glob("ort-wasm*.wasm")):
        print("  ✓ app/vendor(取得済み)")
        return
    ver = get_json("https://data.jsdelivr.com/v1/packages/npm/@huggingface/transformers/resolved?specifier=3")["version"]
    print(f"  バージョン {ver}")
    base = f"https://cdn.jsdelivr.net/npm/@huggingface/transformers@{ver}"
    files = _npm_files("@huggingface/transformers", ver)
    download(f"{base}/dist/transformers.min.js", vendor / "transformers.min.js")
    ort = [f for f in files if re.match(r"^/dist/ort-wasm[^/]*\.(wasm|mjs)$", f)]
    for f in ort:
        download(base + f, vendor / Path(f).name)
    # ONNX Runtime の wasm が同梱されていない版に備えて、本体パッケージからも取る
    pkg = get_json(f"{base}/package.json")
    ort_ver = pkg.get("dependencies", {}).get("onnxruntime-web", "").lstrip("^~")
    if ort_ver:
        ort_base = f"https://cdn.jsdelivr.net/npm/onnxruntime-web@{ort_ver}"
        for f in _npm_files("onnxruntime-web", ort_ver):
            if re.match(r"^/dist/ort-wasm-simd-threaded(\.jsep)?\.(wasm|mjs)$", f) and not (vendor / Path(f).name).exists():
                download(ort_base + f, vendor / Path(f).name)
    (vendor / "VERSION.txt").write_text(f"@huggingface/transformers {ver}\nonnxruntime-web {ort_ver}\n", encoding="utf-8")


# ------------------------------------------------------------- 3. 翻訳モデル
FALLBACK_FILES = ["config.json", "generation_config.json", "tokenizer.json", "tokenizer_config.json",
                  "special_tokens_map.json", "sentencepiece.bpe.model",
                  "onnx/encoder_model_quantized.onnx", "onnx/decoder_model_merged_quantized.onnx"]


def lang_codes(model):
    m = model.lower()
    if "nllb" in m:
        return {"en": "eng_Latn", "ja": "jpn_Jpan"}
    if "m2m100" in m or "mbart" in m:
        return {"en": "en", "ja": "ja"}
    return {"en": "en", "ja": "ja"}


def setup_model(model):
    print(f"\n[3/3] AI翻訳モデル {model}")
    dest = APP / "models" / model
    try:
        info = get_json(f"https://huggingface.co/api/models/{model}")
        names = [s["rfilename"] for s in info.get("siblings", [])]
        files = [n for n in names if "/" not in n and n.endswith((".json", ".txt", ".model"))]
        files += [n for n in names if n in ("onnx/encoder_model_quantized.onnx", "onnx/decoder_model_merged_quantized.onnx")]
        if not any(n.endswith(".onnx") for n in files):
            raise RuntimeError("量子化済み(quantized)の onnx ファイルが見つかりません")
    except Exception as e:
        print(f"  ! ファイル一覧を取得できませんでした({e})。既定のファイル名で試します")
        files = FALLBACK_FILES
    for f in files:
        try:
            download(f"https://huggingface.co/{model}/resolve/main/{f}", dest / f, f)
        except RuntimeError:
            if f.endswith(".onnx") or f in ("config.json", "tokenizer.json"):
                raise
            print(f"  (任意ファイル {f} は無くても動くので飛ばします)")
    cfg = {"source": "local", "model": model, "dtype": "q8", "lang": lang_codes(model)}
    (APP / "data" / "config.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    print("  ✓ app/data/config.json を書き出しました")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", default="Xenova/nllb-200-distilled-600M", help="Hugging Face のモデルID(Transformers.js 用のONNX版)")
    ap.add_argument("--skip-model", action="store_true", help="AI翻訳モデルを取らない(辞書だけ使う)")
    ap.add_argument("--skip-ja", action="store_true", help="和英辞書を取らない")
    a = ap.parse_args()
    print("オフライン翻訳アプリ セットアップ")
    errors = []
    steps = []
    if not a.skip_ja:
        steps.append(("和英辞書", setup_jmdict))
    if not a.skip_model:
        steps.append(("Transformers.js", setup_transformers))
        steps.append(("翻訳モデル", lambda: setup_model(a.model)))
    for name, fn in steps:
        try:
            fn()
        except Exception as e:
            print(f"  ✗ {name} のセットアップに失敗: {e}")
            errors.append(name)
    print()
    if errors:
        print("一部失敗しました: " + "、".join(errors))
        print("ネット接続を確認して、もう一度 setup を実行すると続きから再開します。")
        sys.exit(1)
    print("完了！ これ以降はインターネットなしで使えます。start で起動してください。")


if __name__ == "__main__":
    main()
