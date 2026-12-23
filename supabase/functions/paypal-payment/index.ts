import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const PAYPAL_CLIENT_ID = Deno.env.get("PAYPAL_CLIENT_ID") ?? "";
const PAYPAL_CLIENT_SECRET = Deno.env.get("PAYPAL_CLIENT_SECRET") ?? "";
const PAYPAL_MODE = (Deno.env.get("PAYPAL_MODE") ?? "sandbox").toLowerCase();
const PAYPAL_BASE = PAYPAL_MODE === "live"
  ? "https://api-m.paypal.com"
  : "https://api-m.sandbox.paypal.com";

function readKeyMap(name: string): Record<string, string> {
  try {
    const value: unknown = JSON.parse(Deno.env.get(name) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
    ));
  } catch { return {}; }
}

const PUBLISHABLE_KEY = readKeyMap("SUPABASE_PUBLISHABLE_KEYS").default ??
  Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SECRET_KEY = readKeyMap("SUPABASE_SECRET_KEYS").default ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const allowedOrigins = new Set([
  "https://dronexchina.com", "https://www.dronexchina.com",
  "http://localhost:5500", "http://127.0.0.1:5500",
  "http://localhost:8000", "http://127.0.0.1:8000",
  "http://localhost:3000", "http://127.0.0.1:3000",
]);

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      ...(origin && allowedOrigins.has(origin)
        ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
    },
  });
}

function validOrderNumber(value: unknown): value is string {
  return typeof value === "string" && /^DX-\d{8}-[A-F0-9]{16}$/.test(value);
}

async function paypalAccessToken(): Promise<string> {
  const credentials = btoa(PAYPAL_CLIENT_ID + ":" + PAYPAL_CLIENT_SECRET);
  const response = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await response.json();
  if (!response.ok || typeof data.access_token !== "string") {
    console.error("PayPal OAuth failed", response.status, data.name ?? "unknown");
    throw new Error("PayPal authentication failed");
  }
  return data.access_token;
}

async function paypalRequest(path: string, token: string, method: string, body?: unknown, requestId?: string) {
  const response = await fetch(`${PAYPAL_BASE}${path}`, {
    method,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
      "Prefer": "return=representation",
      ...(requestId ? { "PayPal-Request-Id": requestId } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("PayPal API error", response.status, data.name ?? "unknown");
    throw new Error("PayPal transaction could not be completed");
  }
  return data;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: {
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    } });
  }
  if (request.method !== "POST") return respond(405, { error: "Method not allowed" }, origin);
  if (origin && !allowedOrigins.has(origin)) return respond(403, { error: "Origin not allowed" }, origin);
  if (!PUBLISHABLE_KEY || !SECRET_KEY || !PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET ||
      !["sandbox", "live"].includes(PAYPAL_MODE)) {
    return respond(503, { error: "Payment service is not configured" }, origin);
  }

  try {
    const raw = await request.text();
    if (raw.length > 8192) return respond(413, { error: "Request is too large" }, origin);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { return respond(400, { error: "Invalid JSON body" }, origin); }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Invalid request body" }, origin);
    }

    const action = body.action;
    const orderNumber = typeof body.order_number === "string" ? body.order_number.trim().toUpperCase() : "";
    const guestToken = typeof body.guest_access_token === "string" ? body.guest_access_token.trim().toLowerCase() : "";
    if (!validOrderNumber(orderNumber)) return respond(400, { error: "A valid order_number is required" }, origin);

    const authHeader = request.headers.get("authorization") ?? "";
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
    if (!bearer) return respond(401, { error: "Order access is required" }, origin);

    const service = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    let orderQuery = service.from("orders").select(
      "id, order_number, user_id, status, total_usd, currency, stock_reserved_until",
    ).eq("order_number", orderNumber);

    const isPublicKey = bearer === PUBLISHABLE_KEY || bearer === Deno.env.get("SUPABASE_ANON_KEY");
    if (isPublicKey) {
      if (!/^[a-f0-9]{64}$/.test(guestToken)) return respond(404, { error: "Order not found or access token is invalid" }, origin);
      const { data: resolved, error } = await service.rpc("dronex_resolve_guest_order", {
        p_order_number: orderNumber, p_raw_access_token: guestToken,
      });
      if (error || typeof resolved !== "string") return respond(404, { error: "Order not found or access token is invalid" }, origin);
      orderQuery = orderQuery.eq("id", resolved).is("user_id", null);
    } else {
      const userClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: userData, error } = await userClient.auth.getUser(bearer);
      if (error || !userData.user) return respond(401, { error: "Your sign-in session is invalid or expired" }, origin);
      orderQuery = orderQuery.eq("user_id", userData.user.id);
    }

    const { data: order, error: orderError } = await orderQuery.maybeSingle();
    if (orderError) return respond(500, { error: "Unable to load order" }, origin);
    if (!order) return respond(404, { error: "Order not found or you do not have access" }, origin);

    if (action === "create") {
      if (order.status !== "awaiting_payment" || !order.total_usd ||
          !order.stock_reserved_until || new Date(order.stock_reserved_until).getTime() <= Date.now()) {
        return respond(409, { error: "Order is not ready for payment or its stock reservation has expired" }, origin);
      }
      const token = await paypalAccessToken();
      const paypalOrder = await paypalRequest("/v2/checkout/orders", token, "POST", {
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: order.id,
          custom_id: order.id,
          invoice_id: order.order_number,
          amount: { currency_code: "USD", value: Number(order.total_usd).toFixed(2) },
          description: `DRONEX order ${order.order_number}`,
        }],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: "DRONEX",
              user_action: "PAY_NOW",
              return_url: "https://dronexchina.com/payment-return.html",
              cancel_url: "https://dronexchina.com/payment-cancel.html",
            },
          },
        },
      }, order.id);
      const approval = Array.isArray(paypalOrder.links)
        ? paypalOrder.links.find((link: { rel?: string }) => link.rel === "payer-action" || link.rel === "approve")
        : null;
      if (!paypalOrder.id || !approval?.href) {
        return respond(502, { error: "PayPal did not return an approval link" }, origin);
      }
      return respond(200, {
        paypal_order_id: paypalOrder.id,
        approval_url: approval.href,
        paypal_status: paypalOrder.status ?? "CREATED",
        amount_usd: Number(order.total_usd).toFixed(2),
        currency: "USD",
        mode: PAYPAL_MODE,
      }, origin);
    }

    if (action === "capture") {
      const paypalOrderId = typeof body.paypal_order_id === "string" ? body.paypal_order_id.trim() : "";
      if (!/^[A-Z0-9]+$/.test(paypalOrderId) || paypalOrderId.length > 36) {
        return respond(400, { error: "A valid paypal_order_id is required" }, origin);
      }
      if (!["awaiting_payment", "paid"].includes(order.status)) {
        return respond(409, { error: "Order is not awaiting payment" }, origin);
      }

      const token = await paypalAccessToken();
      let paypalOrder = await paypalRequest(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, token, "GET");
      if (paypalOrder.status === "APPROVED") {
        await paypalRequest(
          `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
          token, "POST", {}, order.id,
        );
        paypalOrder = await paypalRequest(
          `/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, token, "GET",
        );
      }
      if (paypalOrder.status !== "COMPLETED" || !Array.isArray(paypalOrder.purchase_units) ||
          paypalOrder.purchase_units.length !== 1) {
        return respond(409, { error: "PayPal payment is not completed" }, origin);
      }

      const unit = paypalOrder.purchase_units[0];
      const capture = unit.payments?.captures?.[0];
      const expectedAmount = Number(order.total_usd).toFixed(2);
      if (unit.custom_id !== order.id || unit.invoice_id !== order.order_number ||
          !capture || capture.status !== "COMPLETED" ||
          capture.amount?.currency_code !== "USD" || capture.amount?.value !== expectedAmount ||
          !capture.id) {
        return respond(409, { error: "PayPal payment details do not match this order" }, origin);
      }

      const { data: paymentId, error: finalizeError } = await service.rpc(
        "dronex_finalize_verified_payment",
        {
          p_order_id: order.id,
          p_provider: "paypal",
          p_amount_usd: expectedAmount,
          p_provider_reference: capture.id,
          p_verification_data: {
            paypal_order_id: paypalOrderId,
            paypal_order_status: paypalOrder.status,
            capture_status: capture.status,
            currency: capture.amount.currency_code,
            mode: PAYPAL_MODE,
          },
        },
      );
      if (finalizeError || typeof paymentId !== "string") {
        console.error("Payment finalization failed", finalizeError?.message ?? "unknown");
        return respond(409, { error: "Payment was captured but order finalization needs review" }, origin);
      }
      return respond(200, {
        payment_id: paymentId,
        order_number: order.order_number,
        status: "paid",
        amount_usd: expectedAmount,
        provider: "paypal",
        provider_reference: capture.id,
        message: "PayPal payment verified and order marked as paid",
      }, origin);
    }

    return respond(400, { error: "action must be create or capture" }, origin);
  } catch (error) {
    console.error("PayPal payment handler error", error instanceof Error ? error.message : "unknown");
    return respond(502, { error: "Unable to process PayPal payment" }, origin);
  }
});
