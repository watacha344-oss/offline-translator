#!/bin/bash
cd "$(dirname "$0")"
python3 tools/setup.py "$@"
echo; read -p "Enterキーで閉じます"
