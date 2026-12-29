# PromptForge

Tạo prompt và SKILL.md cho Claude, ChatGPT, DeepSeek, Grok từ mô tả tiếng Việt.
Không cần máy chủ hay GPU riêng.

| Phần | Chạy ở đâu |
| --- | --- |
| Website + API (`src/`, `public/`, `worker.js`) | Cloudflare Workers + D1, tự deploy khi push `main` |
| Model trả lời website | Cloudflare Workers AI, Gemma 4 (`MODEL` trong `wrangler.toml`), 10.000 neuron/ngày miễn phí |
| Huấn luyện (`training/`) | Kaggle hoặc Colab |
| Bản sao mã nguồn | Hugging Face `ntatthanh/promptforge-code` (riêng tư) |

`shared/compiler.json` chứa system prompt và JSON schema, dùng chung khi phục vụ và khi train.

## Tự đồng bộ từ GitHub

Vào GitHub → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Lấy ở đâu | Dùng cho |
| --- | --- | --- |
| `HF_TOKEN` | huggingface.co/settings/tokens (quyền Write) | `sync-huggingface.yml` |
| `KAGGLE_API_TOKEN` | kaggle.com/settings → API | `sync-kaggle.yml` |

Sau đó vào tab Actions và bấm **Run workflow** một lần cho mỗi luồng.

- Hugging Face: repo đích giống hệt GitHub, file xóa ở GitHub cũng bị xóa ở đó.
- Kaggle: notebook `ntatthanh/digera-ai-assistant` nhận phiên bản mới nhưng **không tự chạy**.
  Sửa notebook ở GitHub, không sửa trên Kaggle (sẽ bị ghi đè; bản cũ còn trong lịch sử phiên bản).

Thiếu secret thì luồng chỉ cảnh báo và bỏ qua.
