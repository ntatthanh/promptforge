#!/bin/sh
# Wrap the page fragment into a full document and fill in the model list.
cd "$(dirname "$0")"
python3 - <<'PY'
import json
page = open("src/page.html", encoding="utf-8").read()
models = [{k: m[k] for k in ("key", "label", "strength", "time")} for m in json.load(open("shared/models.json", encoding="utf-8"))]
page = page.replace("/*ENGINES*/[]", json.dumps(models, ensure_ascii=False))
head = '<!doctype html>\n<html lang="vi">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<style>body{margin:0}[hidden]{display:none!important}</style>\n'
open("public/index.html", "w", encoding="utf-8").write(head + page + "</html>\n")
PY
