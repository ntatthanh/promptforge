import json, os, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
COMPILER = json.loads((HERE.parent / "shared" / "compiler.json").read_text(encoding="utf-8"))
OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")

def system(lang="vi"):
    return COMPILER["system"].replace("{LANG}", COMPILER["languages"][lang])

def ask(model, text, lang="vi"):
    body = {"model": model, "stream": False, "format": COMPILER["schema"],
            "options": {"temperature": 0.2, "num_ctx": 8192, "num_predict": 1500},
            "messages": [{"role": "system", "content": system(lang)}, {"role": "user", "content": text}]}
    req = urllib.request.Request(OLLAMA + "/api/chat", json.dumps(body).encode(), {"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as res:
        return json.loads(json.load(res)["message"]["content"])

def problems(spec):
    """Return the reasons a spec breaks the schema; an empty list means valid."""
    props = COMPILER["schema"]["properties"]
    if not isinstance(spec, dict):
        return ["not an object"]
    out = [f"missing {k}" for k in props if k not in spec] + [f"unknown {k}" for k in spec if k not in props]
    kinds = {"string": str, "array": list, "boolean": bool, "object": dict}
    out += [f"wrong type {k}" for k, v in spec.items() if k in props and not isinstance(v, kinds[props[k]["type"]])]
    if not out:
        if spec["risk_level"] not in ("low", "medium", "high"): out.append("bad risk_level")
        if len(spec["open_questions"]) > 3: out.append("more than 3 open_questions")
        if not spec["refused"] and not (spec["role"].strip() and spec["objective"].strip()): out.append("empty role/objective")
        if any(not isinstance(x, str) for k, v in spec.items() if isinstance(v, list) for x in v): out.append("non-string list item")
        if any(not isinstance(spec["example"].get(k), str) for k in ("input", "output")): out.append("bad example")
    return out
