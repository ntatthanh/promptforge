# Triển khai lên digera.net

Luồng: trình duyệt → promptforge.digera.net (Worker + D1) → Workers VPC (riêng tư)
→ tunnel `promptforge-ollama` → Ollama trên máy Ubuntu. Ollama không có địa chỉ công khai.
Workers VPC đang ở bản beta và miễn phí trong thời gian beta.

Phần Cloudflare (Worker, D1, tunnel, VPC service, tên miền) đã tạo sẵn. Còn lại trên máy Ubuntu:

## 1. Ollama
    curl -fsSL https://ollama.com/install.sh | sh
    ollama pull qwen2.5:7b-instruct
    sudo systemctl edit ollama        # dán deploy/ollama-override.conf
    sudo systemctl restart ollama

## 2. Nối tunnel
1. Cài cloudflared theo hướng dẫn của Cloudflare.
2. Cloudflare dashboard → Networking → Tunnels (hoặc Workers VPC → Tunnels) → `promptforge-ollama`
   → lấy lệnh cài cho Debian/Ubuntu, có dạng `sudo cloudflared service install <TOKEN>`.
3. Chạy lệnh đó trên máy Ubuntu. Token là bí mật: không dán vào chat hay commit.

Tunnel dùng QUIC nên tường lửa phải cho phép UDP đi ra cổng 7844.
Không cần thêm Public Hostname cho tunnel.

## 3. Cập nhật website
    npx wrangler deploy          # sau khi sửa mã; secret IP_SALT được giữ nguyên
Sửa giao diện ở `src/page.html` thì chạy `sh build.sh` trước.
