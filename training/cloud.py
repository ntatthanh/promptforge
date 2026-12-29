"""Run on Kaggle or Colab: python cloud.py draft | train | smoke

draft  the base model writes specs for requests.txt into a private HF dataset
train  fine-tune on the rows a person marked reviewed, upload the GGUF to HF
smoke  end-to-end pipeline test on unreviewed drafts; the model is not for use
"""
import json, os, shutil, subprocess, sys
from huggingface_hub import HfApi, hf_hub_download
from huggingface_hub.utils import EntryNotFoundError
from common import HERE, system, problems

BASE = "unsloth/Qwen2.5-7B-Instruct-bnb-4bit"
api = HfApi(token=os.environ["HF_TOKEN"])
user = os.environ.get("HF_USER") or api.whoami()["name"]
DATA_REPO = f"{user}/promptforge-data"
DATA = HERE / "data"

def fetch(name):
    try:
        return open(hf_hub_download(DATA_REPO, name, repo_type="dataset", token=api.token,
                                    force_download=True), encoding="utf-8").read()
    except EntryNotFoundError:
        return None

def push(path, name):
    api.upload_file(path_or_fileobj=str(path), path_in_repo=name, repo_id=DATA_REPO, repo_type="dataset")

def rows_of(text):
    return [json.loads(l) for l in (text or "").splitlines() if l.strip()]

def parse(text):
    try:
        return json.loads(text[text.index("{"):text.rindex("}") + 1])
    except ValueError:
        return None

def save(rows):
    DATA.mkdir(exist_ok=True)
    (DATA / "drafts.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")

def draft():
    api.create_repo(DATA_REPO, repo_type="dataset", private=True, exist_ok=True)
    requests = fetch("requests.txt")
    if requests is None:
        push(HERE / "requests.txt", "requests.txt")
        requests = (HERE / "requests.txt").read_text(encoding="utf-8")
    rows = rows_of(fetch("drafts.jsonl"))
    done = {r["request"] for r in rows}
    todo = [x.strip() for x in requests.splitlines() if x.strip() and x.strip() not in done]
    if todo:
        from unsloth import FastLanguageModel
        model, tok = FastLanguageModel.from_pretrained(BASE, max_seq_length=4096, load_in_4bit=True)
        FastLanguageModel.for_inference(model)
        for i, request in enumerate(todo, 1):
            messages = [{"role": "system", "content": system("vi") + " JSON schema: " + schema_text()},
                        {"role": "user", "content": request}]
            inputs = tok.apply_chat_template(messages, add_generation_prompt=True, return_dict=True,
                                             return_tensors="pt").to(model.device)
            out = model.generate(**inputs, max_new_tokens=1500, do_sample=True, temperature=0.2)
            spec = parse(tok.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True))
            if spec is None or problems(spec):
                print(f"{i}/{len(todo)} invalid, skipped: {request[:50]}")
                continue
            rows.append({"request": request, "lang": "vi", "spec": spec, "reviewed": False})
            print(f"{i}/{len(todo)} ok: {request[:50]}")
    save(rows)
    push(DATA / "drafts.jsonl", "drafts.jsonl")
    print(f"{len(rows)} rows in https://huggingface.co/datasets/{DATA_REPO}")

def schema_text():
    from common import COMPILER
    return json.dumps(COMPILER["schema"])

def train(smoke=False):
    rows = rows_of(fetch("drafts.jsonl"))
    if smoke:
        rows = [{**r, "reviewed": True} for r in rows]   # local copy only, never uploaded
        os.environ["PF_EPOCHS"] = "1"
    save(rows)
    subprocess.run([sys.executable, "prepare.py"], cwd=HERE, check=True)
    shutil.rmtree(HERE / "out", ignore_errors=True)
    subprocess.run([sys.executable, "train.py"], cwd=HERE, check=True)
    repo = f"{user}/promptforge-gguf" + ("-smoke" if smoke else "")
    api.create_repo(repo, private=True, exist_ok=True)
    api.upload_folder(folder_path=str(HERE / "out"), repo_id=repo)
    print(f"Uploaded to https://huggingface.co/{repo}")

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "draft":
        draft()
    elif mode == "train":
        train()
    elif mode == "smoke":
        # draft in its own process so the GPU memory is free again before training
        subprocess.run([sys.executable, __file__, "draft"], cwd=HERE, check=True)
        train(smoke=True)
    else:
        raise SystemExit(__doc__)
