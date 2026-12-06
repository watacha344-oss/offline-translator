#!/usr/bin/env python3
"""アプリを自分のPCの中だけで配信して、ブラウザで開きます(インターネット不要)。

  python tools/serve.py            http://127.0.0.1:8765 で起動
  python tools/serve.py --port 9000 --no-browser
"""
import argparse
import functools
import http.server
import mimetypes
import socket
import sys
import threading
import webbrowser
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/json", ".json")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript",
                      ".wasm": "application/wasm", ".json": "application/json"}

    def end_headers(self):
        # 翻訳AIを複数スレッドで速く動かすために必要なヘッダー
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "credentialless")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        if self.path.endswith((".html", "/")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # ログは出さない


def free_port(start):
    for p in range(start, start + 20):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise SystemExit("空いているポートが見つかりませんでした")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    port = free_port(a.port)
    handler = functools.partial(Handler, directory=str(APP))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/"
    print(f"オフライン翻訳を起動しました: {url}")
    print("終了するときはこのウィンドウを閉じるか Ctrl+C を押してください。")
    if not a.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n終了しました")
        sys.exit(0)


if __name__ == "__main__":
    main()
