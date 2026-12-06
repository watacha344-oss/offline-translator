#!/usr/bin/env python3
"""辞書データを作るスクリプト(標準ライブラリだけで動きます)。

  python tools/build_dicts.py            英和辞書とスラング・熟語辞書を作り直す
  python tools/build_dicts.py --ja FILE  和英辞書(JMdict)も作る
                                         FILE は jmdict-simplified の .json/.zip/.tgz
                                         または EDRDG の JMdict_e(.gz) XML

出力先は app/data/ です。
"""
import argparse
import gzip
import io
import json
import re
import sys
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data_src"
OUT = ROOT / "app" / "data"


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  -> {path.relative_to(ROOT)} ({path.stat().st_size / 1e6:.1f} MB)")


# ---------------------------------------------------------------- 英和 (EJDict)
def build_en():
    src = SRC / "ejdict"
    entries = []
    for f in sorted(src.glob("*.txt")):
        if f.name == "basic2000.txt":
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            if "\t" not in line:
                continue
            head, body = line.split("\t", 1)
            heads = [h.strip() for h in head.split(",") if h.strip()]
            senses = [s.strip() for s in body.split(" / ") if s.strip()]
            if heads and senses:
                entries.append([heads, senses])
    basic_file = src / "basic2000.txt"
    basic = []
    if basic_file.exists():
        basic = [w.strip() for w in basic_file.read_text(encoding="utf-8").splitlines() if w.strip()]
    print(f"英和: {len(entries)} 見出し")
    write_json(OUT / "en.json", {"source": "EJDict-hand (CC0)", "entries": entries, "basic": basic})


# ---------------------------------------------------- スラング・熟語 (自作TSV)
def read_tsv(path, lang, kind):
    items = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        cols = line.split("\t")
        if len(cols) < 2:
            print(f"  警告: 列が足りない行を飛ばしました: {line[:40]}", file=sys.stderr)
            continue
        heads = [h.strip() for h in cols[0].split("|") if h.strip()]
        meanings = [m.strip() for m in cols[1].split(" / ") if m.strip()]
        example = cols[2].strip() if len(cols) > 2 and cols[2].strip() not in ("", "—") else ""
        key = heads[0].lower() if lang == "en" else heads[0]
        if key in items:  # 同じ見出しは意味をまとめる
            it = items[key]
            for h in heads:
                if h not in it["h"]:
                    it["h"].append(h)
            for m in meanings:
                if m not in it["m"]:
                    it["m"].append(m)
            if example and not it["ex"]:
                it["ex"] = example
        else:
            items[key] = {"h": heads, "lang": lang, "t": kind, "m": meanings, "ex": example}
    return list(items.values())


def build_extra():
    out = []
    out += read_tsv(SRC / "slang_en.tsv", "en", "slang")
    out += read_tsv(SRC / "idioms_en.tsv", "en", "idiom")
    out += read_tsv(SRC / "slang_ja.tsv", "ja", "slang")
    print(f"スラング・熟語: {len(out)} 見出し")
    write_json(OUT / "extra.json", {"entries": out})


# ---------------------------------------------------------------- 和英 (JMdict)
def _open_jmdict_simplified(path):
    name = path.name.lower()
    if name.endswith(".zip"):
        with zipfile.ZipFile(path) as z:
            member = next(n for n in z.namelist() if n.endswith(".json"))
            return json.loads(z.read(member).decode("utf-8"))
    if name.endswith((".tgz", ".tar.gz")):
        with tarfile.open(path, "r:gz") as t:
            member = next(m for m in t.getmembers() if m.name.endswith(".json"))
            return json.load(io.TextIOWrapper(t.extractfile(member), encoding="utf-8"))
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _from_simplified(data):
    entries = []
    for w in data["words"]:
        kanji = [k["text"] for k in w.get("kanji", [])]
        kana = [k["text"] for k in w.get("kana", [])]
        common = any(k.get("common") for k in w.get("kanji", []) + w.get("kana", []))
        senses = []
        for s in w.get("sense", []):
            gl = [g["text"] for g in s.get("gloss", []) if g.get("lang", "eng") == "eng"]
            if not gl:
                continue
            senses.append([s.get("partOfSpeech", []), "; ".join(gl), s.get("misc", []),
                           s.get("field", []), "; ".join(s.get("info", []))])
        if senses:
            entries.append([kanji, kana, senses, 1 if common else 0])
    return entries, data.get("tags", {})


_XML_ENTITY = re.compile(r"&([A-Za-z0-9][A-Za-z0-9_.-]*);")
_XML_STD = {"amp", "lt", "gt", "quot", "apos"}
_PRI = {"news1", "ichi1", "spec1", "spec2", "gai1"}


def _from_xml(path):
    import xml.etree.ElementTree as ET
    raw = (gzip.open(path, "rb") if path.name.endswith(".gz") else open(path, "rb")).read().decode("utf-8")
    # <!ENTITY sl "slang"> の説明文を拾っておく
    tags = dict(re.findall(r'<!ENTITY\s+([^\s]+)\s+"([^"]*)">', raw))
    # DTD を外し、&sl; のような実体参照を略号の文字列に置き換える
    raw = re.sub(r"<!DOCTYPE.*?\]>", "", raw, count=1, flags=re.S)
    raw = _XML_ENTITY.sub(lambda m: m.group(0) if m.group(1) in _XML_STD else m.group(1), raw)
    root = ET.fromstring(raw)
    entries = []
    for e in root.iter("entry"):
        kanji = [k.findtext("keb") for k in e.findall("k_ele")]
        kana = [r.findtext("reb") for r in e.findall("r_ele")]
        pri = [p.text for p in e.iter() if p.tag in ("ke_pri", "re_pri")]
        senses, last_pos = [], []
        for s in e.findall("sense"):
            pos = [p.text for p in s.findall("pos")] or last_pos
            last_pos = pos
            gl = [g.text for g in s.findall("gloss") if g.text and g.get("{http://www.w3.org/XML/1998/namespace}lang", "eng") == "eng"]
            if not gl:
                continue
            senses.append([pos, "; ".join(gl), [m.text for m in s.findall("misc")],
                           [f.text for f in s.findall("field")], "; ".join(i.text or "" for i in s.findall("s_inf"))])
        if senses:
            entries.append([kanji, kana, senses, 1 if _PRI & set(pri) else 0])
    return entries, tags


def build_ja(path):
    path = Path(path)
    print(f"和英: {path.name} を読み込み中…(1〜2分かかることがあります)")
    if ".json" in path.name.lower() or path.suffix.lower() in (".zip", ".tgz"):
        entries, tags = _from_simplified(_open_jmdict_simplified(path))
    else:
        entries, tags = _from_xml(path)
    print(f"和英: {len(entries)} 見出し")
    write_json(OUT / "ja.json", {"source": "JMdict (EDRDG, CC BY-SA 4.0)", "tags": tags, "entries": entries})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ja", help="JMdict のファイル")
    ap.add_argument("--only-ja", action="store_true", help="和英辞書だけ作る")
    a = ap.parse_args()
    if not a.only_ja:
        build_en()
        build_extra()
    if a.ja:
        build_ja(a.ja)


if __name__ == "__main__":
    main()
