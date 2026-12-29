# PromptForge

Tạo prompt và SKILL.md cho Claude, ChatGPT, DeepSeek, Grok từ mô tả tiếng Việt.
Mô hình tự chạy bằng Ollama; không trả phí theo token.

- `src/`, `public/`, `worker.js`: website và API (Cloudflare Workers + D1)
- `shared/compiler.json`: system prompt và JSON schema, dùng chung khi phục vụ và khi train
- `training/`: tạo dữ liệu, train, đánh giá — xem `training/README.md`
- `deploy/`: đưa lên digera.net — xem `deploy/README.md`
