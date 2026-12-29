"""Keep reviewed, valid, unique rows and split them into train/val chat files."""
import json, random
from common import HERE, system, problems

rows, seen = [], set()
for n, line in enumerate((HERE / "data" / "drafts.jsonl").read_text(encoding="utf-8").splitlines(), 1):
    if not line.strip():
        continue
    r = json.loads(line)
    if not r.get("reviewed") or r["request"] in seen:
        continue
    bad = problems(r["spec"])
    if bad:
        print(f"line {n}: {', '.join(bad)}")
        continue
    seen.add(r["request"])
    rows.append({"lang": r["lang"], "messages": [
        {"role": "system", "content": system(r["lang"])},
        {"role": "user", "content": r["request"]},
        {"role": "assistant", "content": json.dumps(r["spec"], ensure_ascii=False)}]})

if len(rows) < 10:
    raise SystemExit(f"Only {len(rows)} usable rows; review at least 10 before training.")
random.Random(42).shuffle(rows)
n_val = max(2, len(rows) // 10)
for name, part in (("val", rows[:n_val]), ("train", rows[n_val:])):
    (HERE / "data" / f"{name}.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in part), encoding="utf-8")
    print(name, len(part))
