# Huấn luyện mô hình PromptForge

Mô hình chỉ học một việc: mô tả thô → spec JSON. Phần render XML/Markdown/SKILL.md là code.

## Chạy trên Kaggle (khuyên dùng) hoặc Colab

1. Hugging Face → Settings → Access Tokens: tạo token quyền **Write**.
2. Mở https://www.kaggle.com/code/ntatthanh/digera-ai-assistant → Edit
   (nội dung được đồng bộ từ GitHub, xem `README.md` ở thư mục gốc).
3. Accelerator: **GPU T4 x2**; bật **Internet** (Kaggle yêu cầu xác minh số điện thoại).
4. Add-ons → Secrets: thêm `HF_TOKEN`, tích chọn cho notebook này. Sau mỗi lần đồng bộ, kiểm tra lại ô tích.
5. Chạy lần đầu với `MODE = "smoke"`. Xong là đường ống thông.

Colab: https://colab.research.google.com/github/ntatthanh/promptforge/blob/main/training/promptforge_train.ipynb
(Runtime → T4 GPU; thêm `HF_TOKEN` ở biểu tượng chìa khóa).

## Vòng làm việc thật
1. Sửa `requests.txt` trong dataset `<bạn>/promptforge-data` (nhu cầu thật, mỗi dòng một cái).
2. `MODE = "draft"`: model gốc viết nháp vào `drafts.jsonl`.
3. Duyệt trên web Hugging Face: sửa `spec`, đổi `"reviewed": true`.
4. `MODE = "train"`: GGUF và Modelfile được đẩy lên `<bạn>/promptforge-gguf` (riêng tư).

Mốc dữ liệu: cần ít nhất 10 dòng để chạy; train thật từ 500 dòng đã duyệt.
Không đưa mô tả của người dùng website vào dữ liệu nếu họ chưa đồng ý.

## Lưu ý về model đã train
GGUF được lưu trên Hugging Face nhưng **website chưa dùng được**: cần một máy có Ollama/GPU
để chạy nó. Website hiện dùng Gemma 4 gốc trên Cloudflare Workers AI.
