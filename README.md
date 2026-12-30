# PromptForge

Tạo prompt và SKILL.md cho Claude, ChatGPT, DeepSeek, Grok từ mô tả tiếng Việt.
Không cần máy chủ hay GPU riêng.

| Phần | Chạy ở đâu |
| --- | --- |
| Website + API (`src/`, `public/`, `worker.js`) | Cloudflare Workers + D1, tự deploy khi push `main` |
| Model phân tích | Cloudflare Workers AI, người dùng chọn; danh sách ở `shared/models.json` |
| Giới hạn | 5 lượt/người/ngày (IPv6 tính theo /64), ngân sách chung 8.000 neuron, Qwen tối đa 20 lượt/ngày |
| Huấn luyện (`training/`) | Colab |
| Bản sao mã nguồn | Hugging Face `ntatthanh/promptforge-code` (riêng tư) |

`shared/compiler.json` chứa system prompt và JSON schema, dùng chung khi phục vụ và khi train.

## Tự đồng bộ sang Hugging Face

1. Tạo token quyền **Write** tại huggingface.co/settings/tokens.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret, tên `HF_TOKEN`.
3. Tab Actions → Sync to Hugging Face → **Run workflow**.

Từ đó mỗi lần push `main`, repo `ntatthanh/promptforge-code` giống hệt GitHub (file xóa ở GitHub
cũng bị xóa ở đó). Thiếu token thì luồng báo lỗi.
