// PromptForge API: POST /api/spec  {text, lang} -> {spec, remaining}
// The model runs on Cloudflare Workers AI, so no server or GPU of your own is needed.
import compiler from "./shared/compiler.json" with { type: "json" };
import models from "./shared/models.json" with { type: "json" };

const MAX_CHARS = 4000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

// Atomic "add if it stays within the limit". Returns the new total, or null when full.
async function take(db, key, day, limit, amount = 1) {
  if (amount > limit) return null;
  const row = await db.prepare(
    "INSERT INTO usage (key, day, n) VALUES (?1, ?2, ?3) " +
    "ON CONFLICT (key, day) DO UPDATE SET n = n + ?3 WHERE n + ?3 <= ?4 RETURNING n"
  ).bind(key, day, amount, limit).first();
  return row ? row.n : null;
}
const giveBack = (db, key, day, amount = 1) =>
  db.prepare("UPDATE usage SET n = n - ?3 WHERE key = ?1 AND day = ?2 AND n >= ?3").bind(key, day, amount).run();

// One IPv6 user usually owns a whole /64, so count the /64 and not the single address.
function clientNetwork(ip) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":") + "::/64";
}

async function hashIp(ip, day, salt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}|${day}|${ip}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Ask the model for a spec that follows the schema in shared/compiler.json.
async function askModel(env, model, text, lang) {
  const out = await env.AI.run(model.id, {
    messages: [
      { role: "system", content: compiler.system.replace("{LANG}", compiler.languages[lang] ?? "Vietnamese") },
      { role: "user", content: text },
    ],
    response_format: { type: "json_schema", json_schema: compiler.schema },
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.2,
    max_tokens: 2500,
  });
  return out;
}

function readSpec(out) {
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
    if (!env.AI || !env.IP_SALT) return json({ error: "Máy chủ chưa được cấu hình." }, 500);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400); }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 15 || text.length > MAX_CHARS) return json({ error: `Mô tả cần từ 15 đến ${MAX_CHARS} ký tự.` }, 400);

    const model = models.find((m) => m.key === body.model) ?? models[0];
    const PER_IP = Number(env.PER_IP ?? 5); // keep in sync with LIMIT in src/page.html
    const BUDGET = Number(env.NEURON_BUDGET ?? 8000); // shared by everyone; the free tier is 10,000 a day

    const day = new Date().toISOString().slice(0, 10);
    const ip = clientNetwork(request.headers.get("cf-connecting-ip") || "unknown");
    const user = await hashIp(ip, day, env.IP_SALT);
    const mine = await take(env.DB, user, day, PER_IP);
    if (mine === null) return json({ error: "Bạn đã dùng hết lượt hôm nay. Lượt mới lúc 07:00 giờ Việt Nam.", remaining: 0 }, 429);
    const left = PER_IP - mine;

    const capKey = `model:${model.key}`;
    if (model.dailyCap && (await take(env.DB, capKey, day, model.dailyCap)) === null) {
      await giveBack(env.DB, user, day);
      return json({ error: `${model.label} đã hết lượt chung hôm nay, hãy chọn model khác.`, remaining: left + 1 }, 429);
    }
    const releaseCap = () => (model.dailyCap ? giveBack(env.DB, capKey, day) : null);
    if ((await take(env.DB, "neurons", day, BUDGET, model.neurons)) === null) {
      await giveBack(env.DB, user, day);
      await releaseCap();
      return json({ error: "Website đã hết hạn mức chung hôm nay, mời thử model khác hoặc quay lại ngày mai.", remaining: left + 1 }, 429);
    }

    let out;
    try {
      out = await askModel(env, model, text, body.lang);
      return json({ spec: readSpec(out), remaining: left, model: model.key });
    } catch (err) {
      console.error(model.key, err.message);
      await giveBack(env.DB, user, day);
      await releaseCap();
      // If the model did answer, its neurons are spent, so the shared budget keeps them.
      if (out === undefined) await giveBack(env.DB, "neurons", day, model.neurons);
      return json({ error: "Không tạo được lúc này, lượt của bạn không bị trừ. Hãy thử lại hoặc đổi model.", remaining: left + 1 }, 502);
    }
  },
};
