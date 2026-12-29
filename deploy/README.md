# Triển khai lên digera.net

Luồng: trình duyệt → promptforge.digera.net (Worker + D1) → ollama.digera.net
(Cloudflare Tunnel, khóa bằng Access) → Ollama trên máy Ubuntu.

## 1. Máy Ubuntu
    curl -fsSL https://ollama.com/install.sh | sh
    ollama pull qwen2.5:7b-instruct
    sudo systemctl edit ollama        # dán deploy/ollama-override.conf
    sudo systemctl restart ollama

## 2. Khóa trước, mở sau (Cloudflare Zero Trust)
1. Access → Service auth: tạo service token, lưu Client ID và Client Secret.
2. Access → Applications: thêm ứng dụng Self-hosted cho `ollama.digera.net`,
   policy có Action = **Service Auth**, chỉ cho token vừa tạo.

Làm bước này trước khi mở tunnel, vì Ollama không có xác thực riêng.

## 3. Tunnel (cài cloudflared theo hướng dẫn của Cloudflare)
    cloudflared tunnel login
    cloudflared tunnel create promptforge
    sudo mkdir -p /etc/cloudflared
    sudo cp ~/.cloudflared/TUNNEL_ID.json /etc/cloudflared/
    sudo cp deploy/cloudflared-config.yml /etc/cloudflared/config.yml   # thay TUNNEL_ID
    cloudflared tunnel route dns promptforge ollama.digera.net
    sudo cloudflared service install

Kiểm tra: `curl -i https://ollama.digera.net/api/tags` KHÔNG kèm token phải bị từ chối.

## 4. Website
    npx wrangler login
    npx wrangler d1 create promptforge      # chép database_id vào wrangler.toml
    npx wrangler d1 execute promptforge --remote --file=schema.sql
    npx wrangler deploy
    npx wrangler secret put IP_SALT         # chuỗi ngẫu nhiên dài
    npx wrangler secret put CF_ACCESS_CLIENT_ID
    npx wrangler secret put CF_ACCESS_CLIENT_SECRET

Sửa giao diện ở `src/page.html`, rồi `sh build.sh` và `npx wrangler deploy`.
