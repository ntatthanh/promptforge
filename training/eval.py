"""Compare models on the validation requests: validity, speed, and a file for blind review."""
import json, sys, time
from common import HERE, ask, problems

models = sys.argv[1:] or ["qwen2.5:7b-instruct"]
rows = [json.loads(l) for l in (HERE / "data" / "val.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
review = []
for m in models:
    ok = tools_ok = 0
    start = time.time()
    for r in rows:
        request = r["messages"][1]["content"]
        ref = json.loads(r["messages"][2]["content"])
        try:
            spec = ask(m, request, r["lang"])
        except Exception as e:
            spec = {"error": str(e)}
        if not problems(spec):
            ok += 1
            tools_ok += bool(ref["tool_requirements"]) or not spec["tool_requirements"]
        review.append({"model": m, "request": request, "spec": spec})
    n = len(rows)
    print(f"{m}: valid {ok}/{n}, no invented tools {tools_ok}/{n}, {(time.time() - start) / n:.1f} s/request")
(HERE / "data" / "eval-outputs.json").write_text(json.dumps(review, ensure_ascii=False, indent=1), encoding="utf-8")
