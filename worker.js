// PromptForge API: POST /api/spec  {text, lang} -> {spec, remaining}
// The model runs on Cloudflare Workers AI, so no server or GPU of your own is needed.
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

// Ask the model for a spec that follows the schema in shared/compiler.json.
async function askModel(env, text, lang) {
  const out = await env.AI.run(env.MODEL, {
    messages: [
      { role: "system", content: compiler.system.replace("{LANG}", compiler.languages[lang] ?? "Vietnamese") },
      { role: "user", content: text },
    ],
    response_format: { type: "json_schema", json_schema: compiler.schema },
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.2,
    max_tokens: 2500,
  });
  // Chat models answer in choices[], older ones (and LoRA variants) in response.
  const content = out?.choices?.[0]?.message?.content ?? out?.response;
  const spec = typeof content === "string" ? JSON.parse(content) : content;
  if (!spec || compiler.schema.required.some((k) => !(k in spec))) throw new Error("incomplete spec");
  return spec;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/spec") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "Chỉ nhận POST." }, 405);
    if (!env.AI || !env.MODEL || !env.IP_SALT) return json({ error: "Máy chủ chưa được cấu hình." }, 500);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400); }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 15 || text.length > MAX_CHARS) return json({ error: `Mô tả cần từ 15 đến ${MAX_CHARS} ký tự.` }, 400);

    const PER_IP = Number(env.PER_IP ?? 5); // keep in sync with LIMIT in src/page.html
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
      const error = "Không tạo được lúc này, lượt của bạn không bị trừ.";
      return json({ error, remaining: PER_IP - mine + 1 }, 502);
    }
  },
};
