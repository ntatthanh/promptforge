"""Draft specs with the local base model, for a person to correct."""
import json, sys
from common import HERE, ask

model = sys.argv[1] if len(sys.argv) > 1 else "qwen2.5:7b-instruct"
out = HERE / "data" / "drafts.jsonl"
out.parent.mkdir(exist_ok=True)
done = set()
if out.exists():
    done = {json.loads(l)["request"] for l in out.read_text(encoding="utf-8").splitlines() if l.strip()}

for request in (HERE / "requests.txt").read_text(encoding="utf-8").splitlines():
    request = request.strip()
    if not request or request in done:
        continue
    try:
        spec = ask(model, request)
    except Exception as e:
        print("skipped:", request[:50], e)
        continue
    with out.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"request": request, "lang": "vi", "spec": spec, "reviewed": False}, ensure_ascii=False) + "\n")
    print("drafted:", request[:50])
