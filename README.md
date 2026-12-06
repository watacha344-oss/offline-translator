# オフライン翻訳(英語 ⇔ 日本語)

ブラウザで動く、インターネット不要の翻訳アプリです。

- **単語・熟語・スラングの辞書引き**:意味が複数あるときは全部を番号つきで表示します
- **文章の翻訳**:AI翻訳モデルをPCの中だけで動かします(外部に文章は送りません)
- **自動判定**:英語を入れると英→日、日本語を入れると日→英
- **活用形もOK**:`went`→go、`gave up`→give up、`食べさせられなかった`→食べる、`ヤバかった`→やばい
- 文章を入れると単語に区切られ、クリックするとその語の意味が出ます(下線つきは熟語・句動詞)

## Web版(インストール不要)

ブラウザでそのまま使えます(Vercel で公開)。スマホでは「ホーム画面に追加」するとアプリのように使えます。

- 英和辞書・スラング・熟語はすぐ使えます。和英辞書は日本語を入力したときに読み込みます
- 文章翻訳は「AI 文章翻訳を有効にする」を押すと、使う向き(英→日 / 日→英)のモデルだけを初回ダウンロード(各 約150MB)してブラウザに保存します
- **一度開いた後はオフラインでも動きます**(辞書・画面・AIモデルをブラウザに保存するため)

### Web版の仕組み(開発者向け)

- `app/` がそのまま公開されます(`vercel.json` の `outputDirectory`)
- ビルド時に `node tools/build_ja.mjs` が JMdict を取得して `app/data/ja.json` を作ります
- `app/sw.js`(Service Worker)が画面と辞書を保存し、オフラインで動くようにします
- AI翻訳は `app/data/config.json` の `"source": "remote"` で、Transformers.js とモデルをネットから取得します。PC版で setup を実行すると `"source": "local"` に書き換わり、ローカルのファイルを使います

## PC版(完全オフライン)

### 必要なもの

- Python 3.8 以上(Windows は [python.org](https://www.python.org/) から。インストール時に「Add python.exe to PATH」にチェック)
- Chrome / Edge / Safari / Firefox の最近の版
- 文章翻訳を使う場合:空き容量 約400MB

### 使い方

#### 1. 初回セットアップ(ネットが必要なのはここだけ)

| OS | 実行するもの |
|---|---|
| Windows | `setup.bat` をダブルクリック |
| Mac | `setup.command` をダブルクリック(初回は右クリック→「開く」) |
| Linux | `./setup.sh` |

和英辞書(JMdict 約20万語)と、AI翻訳モデル(英→日・日→英 各 約150MB)をダウンロードします。
途中で止まっても、もう一度実行すれば続きから再開します。

辞書だけでよい場合(文章翻訳なし・軽い):`python tools/setup.py --skip-model`

#### 2. 起動

`start.bat`(Windows)/ `start.command`(Mac)/ `./start.sh`(Linux)を実行すると、ブラウザが開きます。
以後はネットを切っても使えます。終了は黒い画面を閉じるだけです。

> セットアップ前でも、英和辞書(4.5万語)とスラング・熟語辞書は使えます。

## 収録内容

| 辞書 | 語数 | 内容 |
|---|---|---|
| 英和:EJDict-hand | 45,400 | C1レベルを超える範囲をカバー。1語に複数の意味(run は50件)、《俗》《話》の印も表示 |
| 英語スラング・口語(自作) | 約500 | no cap, rizz, ghost, lowkey, salty, bussin など。例文つき |
| 英語の句動詞・熟語(自作) | 約390 | give up, put up with, break a leg など。EJDict に少ない部分を補強 |
| 日本語スラング(自作) | 約150 | やばい、エモい、草、推し、ぴえん、蛙化現象 など → 英語 |
| 和英:JMdict(setup で取得) | 約210,000 | 品詞・「スラング」「口語」などのタグつき |

### 辞書を自分で増やす

`data_src/` の `slang_en.tsv` `idioms_en.tsv` `slang_ja.tsv` に1行ずつ追記して、

```
python tools/build_dicts.py
```

を実行すると反映されます。書式は「見出し語 [Tab] 意味1 / 意味2 / … [Tab] 例文」です。

## AI翻訳モデルについて

[FuguMT](https://staka.jp/wordpress/?p=413)(英→日・日→英、Marian 系)を ONNX に変換・8bit量子化したもの(`Kadonox/fugumt-en-ja-onnx` / `Kadonox/fugumt-ja-en-onnx`)を、Transformers.js でブラウザ内で動かします。

- 向きごとに別モデルで、使う向きだけ読み込むので軽い(各 約150MB)
- 以前の NLLB-200(約900MB)はスマホや一部PCでメモリ不足になり画面が真っ白になったため変更しました。古い保存データは自動で削除されます
- ライセンス:CC BY-SA 4.0

## うまく動かないとき

- **Mac で `CERTIFICATE_VERIFY_FAILED`**:`/Applications/Python 3.x/Install Certificates.command` を実行してから setup をやり直す
- **「AI 起動エラー」**:ネット接続を確認して「もう一度試す」。ブラウザは Chrome / Edge / Safari の最新版を推奨
- **ファイルを直接ダブルクリックで開いても動かない**:`index.html` を直接開くのではなく、必ず start から起動してください(ブラウザの制限のため)

## フォルダ構成

```
app/            ブラウザで動く本体(index.html, js/, data/, vendor/, models/)
data_src/       辞書の元データ(EJDict と自作TSV)
tools/          setup.py(初回取得), build_dicts.py(辞書生成), serve.py(ローカル起動)
```

## ライセンス

- EJDict-hand:CC0(パブリックドメイン)
- JMdict:© Electronic Dictionary Research and Development Group, CC BY-SA 4.0
- FuguMT:CC BY-SA 4.0
- 自作スラング・熟語辞書、アプリのコード:自由に改変・利用してください
