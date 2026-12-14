// 罚单识别：网页把罚单照片发到这里，这里用存在服务器上的密钥调用 Claude，把读出的内容以 JSON 返回。
// 只有员工名单里的登录账号才能调用。密钥用 `supabase secrets set ANTHROPIC_API_KEY=...` 或在后台 Edge Functions → Secrets 里设置。
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MEDIA = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type Media = (typeof MEDIA)[number];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  // 1) 只让员工用
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const staff = await sb.rpc("is_staff");
  if (staff.error || staff.data !== true) return reply(403, { error: "not staff", code: "not_granted" });

  // 2) 检查输入
  let body: { prompt?: unknown; images?: unknown };
  try { body = await req.json(); } catch { return reply(400, { error: "bad json" }); }
  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const images = Array.isArray(body.images) ? body.images.slice(0, 4) : [];
  if (!prompt || prompt.length > 8000 || images.length === 0) return reply(400, { error: "prompt and images required" });
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const im of images) {
    const type = (im && typeof im.type === "string" ? im.type : "") as Media;
    const data = im && typeof im.data === "string" ? im.data : "";
    if (!MEDIA.includes(type) || !data || data.length > 7_000_000) return reply(400, { error: "bad image" });
    blocks.push({ type: "image", source: { type: "base64", media_type: type, data } });
  }
  blocks.push({ type: "text", text: prompt });

  // 3) 调用 Claude
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return reply(500, { error: "ANTHROPIC_API_KEY is not set", code: "unavailable" });
  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // 万一被安全过滤误拦，自动换一个模型再试
      system: "你负责从交通罚单的照片里读出信息。只输出一个 JSON 对象，不要输出任何别的文字，也不要用代码块包起来。",
      messages: [{ role: "user", content: blocks }],
    });
    if (res.stop_reason === "refusal") return reply(200, { error: "refused", code: "refused" });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const a = text.indexOf("{"), z = text.lastIndexOf("}");
    if (a < 0 || z <= a) return reply(200, { error: "no json in answer", code: "unavailable" });
    try { return reply(200, { result: JSON.parse(text.slice(a, z + 1)) }); }
    catch { return reply(200, { error: "invalid json in answer", code: "unavailable" }); }
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return reply(429, { error: "rate limited", code: "rate_limited" });
    if (e instanceof Anthropic.AuthenticationError) return reply(500, { error: "the Anthropic API key is not valid", code: "unavailable" });
    if (e instanceof Anthropic.APIError) return reply(502, { error: `Claude API error ${e.status}`, code: "unavailable" });
    return reply(500, { error: "unexpected error", code: "unavailable" });
  }
});
