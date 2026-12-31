// PromptForge API: POST /api/spec  {text, lang} -> {spec, remaining}
//                  POST /api/stats -> {visits, queries, neuronsLeft, neuronsTotal}
// The model runs on Cloudflare Workers AI, so no server or GPU of your own is needed.
import compiler from "./shared/compiler.json" with { type: "json" };
import models from "./shared/models.json" with { type: "json" };

const MAX_CHARS = 4000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

const budget = (env) => Number(env.NEURON_BUDGET ?? 8000); // shared by everyone; the free tier is 10,000 a day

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

// Turnstile: the token must be valid, unused, made for this action and on our own hostname.
// Any failure, including Siteverify being unreachable, rejects the request.
async function isHuman(env, token, ip) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    });
    if (!res.ok) return false;
    const out = await res.json();
    const hosts = String(env.TURNSTILE_HOSTNAMES ?? "").split(",").map((h) => h.trim()).filter(Boolean);
    return out.success === true && out.action === "analyze" && hosts.includes(out.hostname);
  } catch (err) {
    console.error("siteverify", err.message);
    return false;
  }
}

// Footer numbers. A visit is one network per day: the key is the same salted, daily hash used for
// quotas, so reloading does not inflate it and no address is stored.
async function stats(request, env) {
  const db = env.DB;
  const day = new Date().toISOString().slice(0, 10);
  const who = await hashIp(clientNetwork(request.headers.get("cf-connecting-ip") || "unknown"), day, env.IP_SALT);
  const add = (key) => db.prepare(
    "INSERT INTO usage (key, day, n) VALUES (?1, 'all', 1) ON CONFLICT (key, day) DO UPDATE SET n = n + 1"
  ).bind(key).run();
  const read = async (key, on) => (await db.prepare("SELECT n FROM usage WHERE key = ?1 AND day = ?2").bind(key, on).first())?.n;

  const first = await db.prepare("INSERT OR IGNORE INTO usage (key, day, n) VALUES (?1, ?2, 1) RETURNING n")
    .bind(`v:${who}`, day).first();
  if (first) await add("stat:visits");
  // Start the query total from the per-user rows (64-character hashes) recorded before this counter existed.
  if ((await read("stat:queries", "all")) === undefined) {
    await db.prepare(
      "INSERT OR IGNORE INTO usage (key, day, n) SELECT 'stat:queries', 'all', COALESCE(SUM(n), 0) FROM usage WHERE length(key) = 64"
    ).run();
  }
  const total = budget(env);
  return json({
    visits: (await read("stat:visits", "all")) ?? 0,
    queries: (await read("stat:queries", "all")) ?? 0,
    neuronsLeft: Math.max(0, total - ((await read("neurons", day)) ?? 0)),
    neuronsTotal: total,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/stats") {
      if (request.method !== "POST") return json({ error: "Chỉ nhận POST." }, 405);
      if (!env.IP_SALT) return json({ error: "Máy chủ chưa được cấu hình." }, 500);
      return stats(request, env);
    }
    if (url.pathname !== "/api/spec") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "Chỉ nhận POST." }, 405);
    if (!env.AI || !env.IP_SALT || !env.TURNSTILE_SECRET) return json({ error: "Máy chủ chưa được cấu hình." }, 500);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Dữ liệu gửi lên không hợp lệ." }, 400); }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    if (text.length < 15 || text.length > MAX_CHARS) return json({ error: `Mô tả cần từ 15 đến ${MAX_CHARS} ký tự.` }, 400);

    // Checked before any quota is touched, so bots cannot use up anyone's allowance.
    const address = request.headers.get("cf-connecting-ip") || "";
    if (!(await isHuman(env, body.turnstile, address))) {
      return json({ error: "Chưa xác minh được bạn không phải bot. Hãy thử lại." }, 403);
    }

    const model = models.find((m) => m.key === body.model) ?? models[0];
    const PER_IP = Number(env.PER_IP ?? 5); // keep in sync with LIMIT in src/page.html
    const BUDGET = budget(env);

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
      const spec = readSpec(out);
      // Display only, so a failure here must not cost the user their answer. No row yet: stats() will sum it.
      await env.DB.prepare("UPDATE usage SET n = n + 1 WHERE key = ?1 AND day = 'all'").bind("stat:queries").run()
        .catch((err) => console.error("stats", err.message));
      return json({ spec, remaining: left, model: model.key });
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
