# PromptForge

Biến mô tả bằng tiếng Việt thành System Prompt, `SKILL.md` hoặc Spec JSON cho Claude, ChatGPT,
DeepSeek, Grok và Gemini. Bản chạy thật: <https://promptforge.digera.net>

Toàn bộ chạy trên Cloudflare, không cần máy chủ hay GPU riêng.

- [Cách hoạt động](#cách-hoạt-động)
- [Tính năng](#tính-năng)
- [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn)
- [Cài đặt từ đầu](#cài-đặt-từ-đầu)
- [API](#api)
- [Giới hạn lượt và chống lạm dụng](#giới-hạn-lượt-và-chống-lạm-dụng)
- [Mô hình](#mô-hình)
- [Huấn luyện](#huấn-luyện)
- [Đồng bộ sang Hugging Face](#đồng-bộ-sang-hugging-face)
- [Xử lý sự cố](#xử-lý-sự-cố)

Lịch sử thay đổi: [CHANGELOG.md](CHANGELOG.md)

## Cách hoạt động

```
Trình duyệt ──mô tả + token Turnstile──▶ Worker ──▶ Siteverify (chặn bot)
                                           │──────▶ D1 (hạn mức)
                                           └──────▶ Workers AI ──spec JSON──▶ Trình duyệt
                                                                              └─ render prompt
```

Mô hình **chỉ điền spec JSON** theo schema cố định. Việc dựng prompt cho từng model đích và
`SKILL.md` là code JavaScript trong trình duyệt. Vì vậy đổi model đích, đổi loại đầu ra hay sửa
spec không tốn lượt và không gọi AI.

| Model đích | Cách trình bày prompt |
| --- | --- |
| Claude | Các khối thẻ XML |
| ChatGPT | Tiêu đề Markdown |
| DeepSeek | Tiêu đề Markdown, quy tắc đánh số, tiêu chí đạt |
| Grok | Đoạn văn ngắn gọn và gạch đầu dòng |
| Gemini | Thẻ XML, vai trò và ràng buộc ở đầu, nhiệm vụ đặt cuối |

## Tính năng

- Chọn **model phân tích** (chạy trên Workers AI) và **model đích** (nơi bạn sẽ dùng prompt).
- Sửa trực tiếp từng mục của spec; "Kiểm tra nhanh" báo mục thiếu hoặc mâu thuẫn.
- Sao chép hoặc tải file. Prompt tiếng Việt hoặc tiếng Anh.
- Giao diện Sáng/Tối, dùng được trên điện thoại.
- Cloudflare Turnstile chặn bot, giới hạn 5 lượt/người/ngày.

## Cấu trúc mã nguồn

| Đường dẫn | Nội dung |
| --- | --- |
| `src/page.html` | Toàn bộ giao diện: HTML, CSS, JavaScript |
| `build.sh` | Dựng `public/index.html` từ `src/page.html` và `shared/models.json` (cần Python 3) |
| `public/index.html` | Bản đã dựng, được deploy. **Không sửa tay** |
| `worker.js` | API `/api/spec`: Turnstile, hạn mức, gọi model |
| `shared/compiler.json` | System prompt và JSON schema, dùng chung khi phục vụ và khi train |
| `shared/models.json` | Danh sách model phân tích: id, điểm mạnh, thời gian, chi phí neuron |
| `schema.sql` | Bảng `usage` của D1 |
| `wrangler.toml` | Cấu hình Worker |
| `training/` | Tạo dữ liệu và fine-tune, xem [training/README.md](training/README.md) |
| `.github/workflows/` | Đồng bộ sang Hugging Face |

## Cài đặt từ đầu

Cần: tài khoản Cloudflare có sẵn tên miền, Node.js, Python 3.

1. **Lấy mã:** `git clone https://github.com/ntatthanh/promptforge && cd promptforge`
2. **Đăng nhập:** `npx wrangler login`
3. **Tạo D1:** `npx wrangler d1 create promptforge`, chép `database_id` vào `wrangler.toml`,
   rồi `npx wrangler d1 execute promptforge --remote --file schema.sql`
4. **Tên miền:** sửa `routes` và `TURNSTILE_HOSTNAMES` trong `wrangler.toml`.
5. **Turnstile:** Cloudflare Dashboard → Turnstile → Add widget, chế độ *Managed*, đúng tên miền.
   Thay `SITEKEY` trong `src/page.html` (sitekey là công khai).
6. **Dựng và deploy:** `./build.sh && npx wrangler deploy`
7. **Secret** (nhập khi được hỏi, không ghi vào file):
   ```
   npx wrangler secret put TURNSTILE_SECRET   # khóa bí mật của widget
   npx wrangler secret put IP_SALT            # chuỗi ngẫu nhiên dài bất kỳ
   ```

Sau đó mỗi lần push `main`, Cloudflare Workers Builds tự deploy (kết nối repo trong Dashboard).
Nhớ chạy `./build.sh` và commit `public/index.html` sau khi sửa giao diện.

| Biến (`wrangler.toml`) | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PER_IP` | 5 | Lượt mỗi người mỗi ngày. Đổi thì sửa cả `LIMIT` trong `src/page.html` |
| `NEURON_BUDGET` | 8000 | Ngân sách chung mỗi ngày của cả website |
| `TURNSTILE_HOSTNAMES` | `promptforge.digera.net` | Tên miền được chấp nhận, cách nhau bằng dấu phẩy |

## API

`POST /api/spec`, thân JSON:

| Trường | Bắt buộc | Mô tả |
| --- | --- | --- |
| `text` | có | Mô tả nhu cầu, 15–4000 ký tự |
| `lang` | không | `vi` (mặc định) hoặc `en` |
| `model` | không | `key` trong `shared/models.json`; không hợp lệ thì dùng model đầu tiên |
| `turnstile` | có | Token từ widget, action `analyze`, dùng một lần |

Thành công: `200 {"spec": {...}, "remaining": 4, "model": "gemma"}`

| Mã lỗi | Ý nghĩa | Trừ lượt? |
| --- | --- | --- |
| 400 | Dữ liệu hoặc độ dài không hợp lệ | Không |
| 403 | Không qua được Turnstile | Không |
| 405 | Không phải POST | Không |
| 429 | Hết lượt cá nhân, hết lượt model, hoặc hết ngân sách chung | Không |
| 500 | Thiếu cấu hình hoặc secret | Không |
| 502 | Model lỗi hoặc trả sai định dạng | Không (lượt được trả lại) |

Lỗi trả dạng `{"error": "..."}` bằng tiếng Việt.

## Giới hạn lượt và chống lạm dụng

1. **Turnstile** được kiểm tra trước khi đụng tới hạn mức. Siteverify lỗi thì từ chối.
2. **5 lượt/người/ngày.** Người được nhận diện bằng băm SHA-256 của IP, ngày và `IP_SALT`;
   không lưu IP gốc. IPv6 tính theo dải /64.
3. **Ngân sách chung** theo neuron, thấp hơn mức miễn phí 10.000/ngày của Workers AI.
   Model đã trả lời mà sai định dạng thì ngân sách chung vẫn bị trừ.
4. **Trần riêng cho model đắt** (`dailyCap`): Qwen tối đa 20 lượt/ngày cả website.

Lượt mới lúc 00:00 UTC (07:00 giờ Việt Nam). Hạn chế đã biết: nhiều người chung một địa chỉ mạng
thì chung 5 lượt. Website không lưu nội dung người dùng nhập.

## Mô hình

Các model **phân tích** (khác với model đích ở trên):

| `key` | Model | Điểm mạnh | Neuron/lượt (tính hạn mức) |
| --- | --- | --- | --- |
| `gemma` | Gemma 4 26B (mặc định) | Spec chi tiết | 20 |
| `qwen` | Qwen3.8 27B | Tác vụ agent, đa dụng | 200 |
| `glm` | GLM-4.7-Flash | Nhanh, đa ngôn ngữ | 25 |
| `gptoss` | gpt-oss-20b | Độ trễ thấp, suy luận | 35 |
| `sealion` | SEA-LION v4 27B | Tiếng Việt, Đông Nam Á | 35 |

Thêm model: thêm một mục vào `shared/models.json`, chạy `./build.sh`, commit. Trước đó hãy thử
model trả đúng JSON theo `shared/compiler.json` và không yêu cầu gói Workers trả phí. Cloudflare
thỉnh thoảng ngừng model cũ, nên theo dõi changelog của Workers AI.

## Huấn luyện

Fine-tune Qwen2.5-7B bằng QLoRA trên Colab, lưu GGUF lên Hugging Face:
[training/README.md](training/README.md). Model đã train **chưa được website sử dụng**.
`training/eval.py` cần một máy chạy Ollama.

## Đồng bộ sang Hugging Face

1. Tạo token quyền **Write** tại huggingface.co/settings/tokens.
2. GitHub → Settings → Secrets and variables → Actions → New repository secret, tên `HF_TOKEN`.
3. Tab Actions → Sync to Hugging Face → **Run workflow**.

Mỗi lần push `main`, repo riêng tư `ntatthanh/promptforge-code` giống hệt GitHub (file xóa ở
GitHub cũng bị xóa ở đó). Thiếu token thì luồng báo lỗi.

## Xử lý sự cố

Xem log: Cloudflare Dashboard → Workers & Pages → promptforge → Logs, hoặc `npx wrangler tail`.

| Hiện tượng | Kiểm tra |
| --- | --- |
| "Đang xác minh bạn không phải bot" mãi | Trình chặn quảng cáo chặn `challenges.cloudflare.com`; tên miền của widget |
| Luôn lỗi 403 | `TURNSTILE_SECRET` đúng widget; `TURNSTILE_HOSTNAMES` đúng tên miền |
| "Máy chủ chưa được cấu hình" | Thiếu `IP_SALT`, `TURNSTILE_SECRET` hoặc binding `AI` |
| "Không tạo được lúc này" | Log ghi tên model và lỗi; thử model khác |
| Sửa giao diện mà trang không đổi | Chưa chạy `./build.sh` hoặc chưa commit `public/index.html` |

Muốn đặt lại hạn mức trong ngày:
`npx wrangler d1 execute promptforge --remote --command "DELETE FROM usage"`

## Tác giả

Thiết kế và phát triển bởi [ntatthanh](https://github.com/ntatthanh).
