const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (state: string, status = 200, extra = {}) =>
  Response.json({ state, ...extra }, { headers, status });
const env = (name: string) => Deno.env.get(name)?.trim() || "";
const encoder = new TextEncoder();
async function validSignature(
  secret: string,
  order: string,
  payment: string,
  signature: string,
) {
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) {
    return false;
  }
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
  return crypto.subtle.verify(
    "HMAC",
    key,
    bytes,
    encoder.encode(order + "|" + payment),
  );
}
async function request(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  return await fetch(url, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply("invalid", 405);
  try {
    const base = env("SUPABASE_URL");
    const pub = JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS") || "{}").default ||
      env("SUPABASE_ANON_KEY");
    const service = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default ||
      env("SUPABASE_SERVICE_ROLE_KEY");
    const auth = req.headers.get("authorization") || "";
    if (!/^Bearer \S+$/i.test(auth)) return reply("login", 401);
    const user = await request(base + "/auth/v1/user", {
      apikey: pub,
      Authorization: auth,
    });
    const uid = user.ok && (await user.json()).id;
    if (!uid) return reply("login", 401);
    const {
      plan,
      action,
      razorpay_order_id,
      razorpay_payment_id: pid,
      razorpay_signature,
    } = await req.json();
    if (
      typeof plan !== "string" ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(plan) ||
      !["start", "check", "verify"].includes(action)
    ) return reply("invalid", 400);
    const key = env("RAZORPAY_TEST_KEY_ID"),
      secret = env("RAZORPAY_TEST_KEY_SECRET");
    if (!/^rzp_test_[a-zA-Z0-9]+$/.test(key) || !secret || !service) {
      return reply("config", 503);
    }
    // The service-only RPC checks admin membership and active profile on every call.
    async function rpc(
      step: string,
      order: string | null = null,
      payment: string | null = null,
      amount: number | null = null,
    ) {
      const h: Record<string, string> = {
        apikey: service,
        "Content-Type": "application/json",
      };
      if (service.startsWith("eyJ")) h.Authorization = "Bearer " + service;
      const r = await request(base + "/rest/v1/rpc/rzp_test_order", h, {
        p_student: uid,
        p_plan: plan,
        p_step: step,
        p_order: order,
        p_payment: payment,
        p_amount: amount,
      });
      if (!r.ok) throw Error();
      return await r.json();
    }
    async function api(path: string, body?: unknown) {
      const r = await request("https://api.razorpay.com/v1/" + path, {
        Authorization: "Basic " + btoa(key + ":" + secret),
        "Content-Type": "application/json",
      }, body);
      if (!r.ok) throw Error();
      return await r.json();
    }
    let row = await rpc(action === "start" ? "start" : "check");
    if (row.state === "missing") return reply("missing");
    const amount = row.amount * 100;
    if (!Number.isSafeInteger(amount) || amount <= 0) throw Error();
    if (row.state === "new" && action === "start") {
      const receipt = crypto.randomUUID();
      const created = await api("orders", {
        amount,
        currency: "INR",
        receipt,
        partial_payment: false,
      });
      if (
        created.status !== "created" || created.amount !== amount ||
        created.currency !== "INR" || created.receipt !== receipt ||
        !/^order_[a-zA-Z0-9]+$/.test(created.id)
      ) throw Error();
      row = await rpc("bind", created.id, null, row.amount);
    }
    if (
      row.state !== "open" || row.amount * 100 !== amount ||
      !/^order_[a-zA-Z0-9]+$/.test(row.id)
    ) throw Error();
    async function record(items: { id: string; status: string }[]) {
      const h: Record<string, string> = {
        apikey: service,
        "Content-Type": "application/json",
      };
      if (service.startsWith("eyJ")) h.Authorization = "Bearer " + service;
      const response = await request(
        base + "/rest/v1/rpc/rzp_test_attempts",
        h,
        {
          p_order: row.id,
          p_paise: amount,
          p_rows: items.map(({ id, status }) => ({ id, status })),
        },
      );
      if (!response.ok) throw Error();
      return await response.json();
    }
    let payment;
    if (action === "verify") {
      if (
        razorpay_order_id !== row.id || typeof pid !== "string" ||
        !/^pay_[a-zA-Z0-9]+$/.test(pid) ||
        !await validSignature(secret, row.id, pid, razorpay_signature)
      ) return reply("invalid", 400);
      payment = await api("payments/" + pid);
      if (payment.id !== pid) throw Error();
    }
    if (payment?.status !== "captured") {
      const list = await api("orders/" + row.id + "/payments");
      if (!Array.isArray(list.items) || list.count !== list.items.length) {
        throw Error();
      }
      for (const p of list.items) {
        if (
          p.order_id !== row.id || p.amount !== amount ||
          p.currency !== "INR" || !/^pay_[a-zA-Z0-9]+$/.test(p.id)
        ) throw Error();
      }
      payment = list.items.find((p: { status: string }) =>
        p.status === "captured"
      );
      if (!payment) {
        if (
          list.items.some((p: { status: string }) =>
            !["created", "authorized", "failed"].includes(p.status)
          )
        ) return reply("unconfirmed");
        const state = await record(list.items);
        if (state === "paid" || state === "pending") return reply(state);
        if (!["open", "failed"].includes(state)) throw Error();
        if (
          action === "start" &&
          list.items.every((p: { status: string }) => p.status === "failed")
        ) {
          const order = await api("orders/" + row.id);
          if (
            order.id !== row.id || order.amount !== amount ||
            order.amount_due !== amount || order.amount_paid !== 0 ||
            order.currency !== "INR" ||
            !["created", "attempted"].includes(order.status) ||
            order.attempts !== list.items.length
          ) return reply("unconfirmed");
          return reply("checkout", 200, { key, amount, order: row.id });
        }
        return reply(action === "verify" ? "unconfirmed" : state);
      }
    }
    if (
      payment?.status !== "captured" || payment.captured !== true ||
      payment.order_id !== row.id ||
      payment.amount !== amount || payment.currency !== "INR" ||
      payment.amount_refunded !== 0 ||
      payment.refund_status != null || !/^pay_[a-zA-Z0-9]+$/.test(payment.id)
    ) return reply("unconfirmed");
    const result = await rpc("paid", row.id, payment.id, row.amount);
    return reply(result.state === "paid" ? "paid" : "unconfirmed");
  } catch {
    return reply("unavailable", 503);
  }
});
