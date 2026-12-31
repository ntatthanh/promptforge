# Changelog

Mã trong ngoặc là commit Git. Ngày theo giờ Việt Nam.

## 2026-12-31

### Thêm
- Footer hiển thị lượt xem trang (mỗi lần tải trang tính một lượt), số truy vấn thành công và
  neuron còn lại trong ngày (ước tính theo `NEURON_BUDGET`), qua `POST /api/stats`.

## 2026-12-30

### Thêm
- Model đích thứ năm: Gemini.
- Banner chỉ còn câu "Giúp bạn viết prompt đúng ngay từ lần đầu"; cột phải rộng hơn để năm
  model đích nằm trên một hàng, cả trên điện thoại.
- Trên màn hình rộng, khung kết quả cao bằng cột trái khi khung Spec đang thu gọn.
- Cloudflare Turnstile cho `/api/spec`: kiểm tra token, action và tên miền trước khi trừ lượt.
- README chi tiết và CHANGELOG này.
- Chọn model phân tích: Gemma 4, Qwen3.8 27B, GLM-4.7-Flash, gpt-oss-20b, SEA-LION (`fe11bb0`).
- Banner và bố cục mới, khung Spec thu gọn được, footer có tác giả và liên kết mạng xã hội
  (`29793d2`).

### Thay đổi
- Hạn mức chung tính theo ngân sách neuron thay vì số lượt; Qwen có trần riêng; IPv6 tính theo
  dải /64 (`fe11bb0`).
- Banner: "Giúp bạn viết prompt đúng ngay từ lần đầu"; footer hiển thị điểm mạnh và thời gian
  của model đang chọn, bỏ chi phí (`fe11bb0`, `256180b`).
- Hai cột ô Spec trên điện thoại (`a453690`).

## 2026-12-29

### Thêm
- Logo, hình minh họa, icon model, giao diện Sáng/Tối (`2386b65`).
- Tự đồng bộ mã sang Hugging Face bằng GitHub Actions (`451493a`).

### Thay đổi
- Website chạy trên Cloudflare Workers AI (Gemma 4) thay cho Ollama trên máy riêng (`451493a`).
- Tăng từ 3 lên 5 lượt/ngày (`2386b65`).
- Ollama được gọi qua Workers VPC; thêm huấn luyện trên Kaggle/Colab và đẩy GGUF lên
  Hugging Face (`d1e1e6e`).

### Sửa
- Bước viết nháp dữ liệu lỗi với transformers 5 (`b338c00`).

### Gỡ bỏ
- Cấu hình Ollama và tunnel trong repo (`451493a`).
- Đồng bộ sang Kaggle (`2386b65`).

### Khởi tạo
- Bản đầu: website, API có hạn mức, công cụ train, chạy với Ollama (`34eb66d`).
