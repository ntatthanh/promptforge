# Huấn luyện mô hình PromptForge

Mô hình chỉ học một việc: mô tả thô → spec JSON. Phần render XML/Markdown/SKILL.md là code,
nên định dạng luôn đúng mà không cần mô hình học thuộc.

1. Viết nhu cầu thật vào `requests.txt` (mỗi dòng một nhu cầu).
2. `python3 draft.py` — mô hình gốc trong Ollama viết nháp vào `data/drafts.jsonl`.
3. Người duyệt: sửa `spec` cho đúng, đổi `"reviewed": true`. Đây là bước quyết định chất lượng.
4. `python3 prepare.py` — kiểm tra và tách `data/train.jsonl`, `data/val.jsonl`.
5. Trên Colab (GPU T4) hoặc máy có GPU NVIDIA: `pip install unsloth`, rồi `python3 train.py`.
   Cần cả thư mục `training/data` và `shared/compiler.json`.
6. Chép `out/` về máy Ubuntu: `ollama create promptforge -f out/Modelfile`
7. `python3 eval.py qwen2.5:7b-instruct promptforge` để so bản gốc và bản fine-tune.
8. Chỉ khi bản mới hơn: đổi `MODEL = "promptforge"` trong `wrangler.toml`, rồi deploy.

Mốc dữ liệu: thử đường ống với 50 mẫu, train thật từ 500 mẫu đã duyệt.
Không đưa mô tả của người dùng website vào dữ liệu nếu họ chưa đồng ý.
