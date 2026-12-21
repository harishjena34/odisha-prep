// Public endpoint for Razorpay Test Mode. Verify the original bytes before parsing.
const env = (key: string) => Deno.env.get(key)?.trim() || "";
const reply = (status: number) => new Response(null, { status });
const encoder = new TextEncoder();
async function verify(secret: string, raw: ArrayBuffer, signature: string) {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = Uint8Array.from(
    signature.match(/../g)!,
    (pair) => parseInt(pair, 16),
  );
  return crypto.subtle.verify("HMAC", key, bytes, raw);
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply(405);
  try {
    const webhook = env("RAZORPAY_TEST_WEBHOOK_SECRET");
    const id = env("RAZORPAY_TEST_KEY_ID"),
      secret = env("RAZORPAY_TEST_KEY_SECRET");
    if (
      !webhook || !secret || webhook === secret ||
      !/^rzp_test_[A-Za-z0-9]+$/.test(id)
    ) return reply(503);
    const sig = req.headers.get("x-razorpay-signature");
    if (!sig) return reply(401);
    if (Number(req.headers.get("content-length")) > 262144) return reply(413);
    const raw = await req.arrayBuffer();
    if (raw.byteLength > 262144) return reply(413);
    if (!await verify(webhook, raw, sig)) return reply(401);
    let event;
    try {
      event = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      return reply(400);
    }
    if (
      !["payment.captured", "payment.failed", "payment.authorized"].includes(
        event?.event,
      )
    ) return reply(200);
    const p = event.payload?.payment?.entity;
    if (
      !p || event.event !== "payment." + p.status || typeof p.id !== "string" ||
      !/^pay_[A-Za-z0-9]+$/.test(p.id)
    ) return reply(400);
    if (!p.order_id) return reply(200);
    if (
      typeof p.order_id !== "string" ||
      !/^order_[A-Za-z0-9]+$/.test(p.order_id) ||
      p.currency !== "INR" || !Number.isSafeInteger(p.amount) || p.amount <= 0
    ) return reply(400);
    // Confirm against the test account before requesting any change to access.
    const signal = AbortSignal.timeout(4200);
    const r = await fetch("https://api.razorpay.com/v1/payments/" + p.id, {
      signal,
      redirect: "error",
      headers: { Authorization: "Basic " + btoa(id + ":" + secret) },
    });
    if (!r.ok) return reply(503);
    const payment = await r.json();
    if (
      payment.id !== p.id || payment.order_id !== p.order_id ||
      payment.currency !== "INR" || payment.amount !== p.amount
    ) return reply(409);
    if (
      payment.status === "refunded" || payment.amount_refunded > 0 ||
      payment.refund_status != null
    ) return reply(200);
    const attempt = ["created", "authorized", "failed"].includes(
      payment.status,
    );
    if (
      !attempt && (
        payment.status !== "captured" || payment.captured !== true ||
        payment.amount_refunded !== 0
      )
    ) return reply(503);
    const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default ||
      env("SUPABASE_SERVICE_ROLE_KEY");
    if (!key) return reply(503);
    const headers: Record<string, string> = {
      apikey: key,
      "Content-Type": "application/json",
    };
    if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
    const rpc = await fetch(
      env("SUPABASE_URL") + "/rest/v1/rpc/" +
        (attempt ? "rzp_test_attempts" : "rzp_test_capture"),
      {
        method: "POST",
        headers,
        signal,
        redirect: "error",
        body: JSON.stringify({
          p_order: payment.order_id,
          ...(attempt
            ? { p_rows: [{ id: payment.id, status: payment.status }] }
            : { p_payment: payment.id }),
          p_paise: payment.amount,
        }),
      },
    );
    if (!rpc.ok) return reply(503);
    return reply(
      ["paid", "pending", "failed", "ignored"].includes(await rpc.json())
        ? 200
        : 503,
    );
  } catch {
    return reply(503);
  }
});
