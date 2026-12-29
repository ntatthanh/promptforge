// PromptForge API: POST /api/spec  {text, lang} -> {spec, remaining}
// The model runs in Ollama on your own server, reached through a Cloudflare Tunnel.
import compiler from "./shared/compiler.json" with { type: "json" };

const MAX_CHARS = 4000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

// Atomic "take one if below the limit". Returns the new count, or null when full.
async function take(db, key, day, limit) {
  const row = await db.prepare(
    "INSERT INTO usage (key, day, n) VALUES (?1, ?2, 1) " +
    "ON CONFLICT (key, day) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n"
  ).bind(key, day, limit).first();
  return row ? row.n : null;
}
const giveBack = (db, key, day) =>
  db.prepare("UPDATE usage SET n = n - 1 WHERE key = ?1 AND day = ?2 AND n > 0").bind(key, day).run();

async function hashIp(ip, day, salt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${day}|${ip}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Ask Ollama. Streaming keeps bytes flowing through the tunnel while the model writes.
async function askModel(env, text, lang) {
  const res = await fetch(`${env.OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "CF-Access-Client-Id": env.CF_ACCESS_CLIENT_ID,
      "CF-Access-Client-Secret": env.CF_ACCESS_CLIENT_SECRET,
    },
    body: JSON.stringify({
      model: env.MODEL,
      stream: true,
      format: compiler.schema,
      keep_alive: -1,
      ...(env.OLLAMA_THINK === "false" ? { think: false } : {}),
      options: { temperature: 0.2, num_ctx: 8192, num_predict: 1500 },
      messages: [
        { role: "system", content: compiler.system.replace("{LANG}", compiler.languages[lang] ?? "Vietnamese") },
        { role: "user", content: text },
      ],
    }),
  });
  if (!res.ok) throw Object.assign(new Error(`ollama ${res.status}`), { status: res.status });
  const out = (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line).message?.content ?? "")
    .join("");
  return JSON.parse(out);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/spec") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "Chỉ nhận POST." }, 405);
    if (!env.OLLAMA_URL || !env.MODEL || !env.IP_SALT || !env.CF_ACCESS_CLIENT_ID || !env.CF_ACCESS_CLIENT_SECRET) return json({ error: "Máy chủ chưa được cấu hình." }, 500);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400); }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 15 || text.length > MAX_CHARS) return json({ error: `Mô tả cần từ 15 đến ${MAX_CHARS} ký tự.` }, 400);

    const PER_IP = Number(env.PER_IP ?? 3); // keep in sync with LIMIT in src/page.html
    const GLOBAL = Number(env.GLOBAL_LIMIT ?? 200);

    const day = new Date().toISOString().slice(0, 10);
    const user = await hashIp(request.headers.get("cf-connecting-ip") || "unknown", day, env.IP_SALT);
    const mine = await take(env.DB, user, day, PER_IP);
    if (mine === null) return json({ error: "Bạn đã dùng hết lượt hôm nay. Lượt mới lúc 07:00 giờ Việt Nam.", remaining: 0 }, 429);
    if ((await take(env.DB, "global", day, GLOBAL)) === null) {
      await giveBack(env.DB, user, day);
      return json({ error: "Website đã hết hạn mức chung hôm nay, mời quay lại ngày mai." }, 429);
    }

    try {
      const spec = await askModel(env, text, body.lang);
      return json({ spec, remaining: PER_IP - mine });
    } catch (err) {
      console.error(err.message);
      await giveBack(env.DB, user, day);
      await giveBack(env.DB, "global", day);
      const busy = err.status === 503;
      const error = busy ? "Máy chủ đang bận, thử lại sau vài phút. Lượt của bạn không bị trừ." : "Không tạo được lúc này, lượt của bạn không bị trừ.";
      return json({ error, remaining: PER_IP - mine + 1 }, busy ? 503 : 502);
    }
  },
};
