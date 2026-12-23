import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

function readKeyMap(name: string): Record<string, string> {
  const raw = Deno.env.get(name);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1].length > 0
      ),
    );
  } catch {
    return {};
  }
}

const secretKeys = readKeyMap("SUPABASE_SECRET_KEYS");
const SUPABASE_SECRET_KEY =
  secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!SUPABASE_SECRET_KEY) {
  throw new Error("Supabase secret API key is not configured");
}

const allowedOrigins = new Set([
  "https://dronexchina.com",
  "https://www.dronexchina.com",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const jsonHeaders = (origin: string | null) => ({
  "Content-Type": "application/json",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  ...(origin && allowedOrigins.has(origin)
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {}),
});

function response(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: jsonHeaders(origin),
  });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) {
      return new Response("Origin not allowed", { status: 403 });
    }
    return new Response("ok", { headers: jsonHeaders(origin) });
  }

  if (request.method !== "POST") {
    return response(405, { error: "Method not allowed" }, origin);
  }

  if (origin && !allowedOrigins.has(origin)) {
    return response(403, { error: "Origin not allowed" }, origin);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 4_096) {
    return response(413, { error: "Request is too large" }, origin);
  }

  try {
    const rawBody = await request.text();
    if (rawBody.length > 4_096) {
      return response(413, { error: "Request is too large" }, origin);
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return response(400, { error: "Invalid JSON body" }, origin);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return response(400, { error: "Invalid request body" }, origin);
    }

    const orderNumber = typeof body.order_number === "string"
      ? body.order_number.trim().toUpperCase()
      : "";
    const accessToken = typeof body.guest_access_token === "string"
      ? body.guest_access_token.trim().toLowerCase()
      : "";

    if (!/^DX-\d{8}-[A-F0-9]{16}$/.test(orderNumber) ||
        !/^[a-f0-9]{64}$/.test(accessToken)) {
      return response(404, { error: "Order not found or access token is invalid" }, origin);
    }

    const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: orderId, error: resolveError } = await serviceClient.rpc(
      "dronex_resolve_guest_order",
      {
        p_order_number: orderNumber,
        p_raw_access_token: accessToken,
      },
    );

    if (resolveError) {
      return response(500, { error: "Unable to retrieve order" }, origin);
    }

    if (typeof orderId !== "string") {
      return response(404, { error: "Order not found or access token is invalid" }, origin);
    }

    const [orderResult, itemsResult, quotesResult, shipmentResult, historyResult] =
      await Promise.all([
        serviceClient
          .from("orders")
          .select("id, order_number, customer_email, customer_name, customer_phone, shipping_country, shipping_state, shipping_city, shipping_postal_code, shipping_address_line1, shipping_address_line2, currency, items_subtotal_usd, shipping_fee_usd, total_usd, status, quote_expires_at, customer_note, created_at, updated_at")
          .eq("id", orderId)
          .single(),
        serviceClient
          .from("order_items")
          .select("product_name_snapshot, model_snapshot, sku_code_snapshot, variant_snapshot, unit_price_usd, quantity, line_total_usd")
          .eq("order_id", orderId)
          .order("created_at", { ascending: true }),
        serviceClient
          .from("shipping_quotes")
          .select("id, version, origin, shipping_fee_usd, valid_until, status, created_at")
          .eq("order_id", orderId)
          .in("status", ["sent", "accepted"])
          .order("version", { ascending: false }),
        serviceClient
          .from("shipments")
          .select("carrier_name, tracking_number, tracking_url, shipped_at, delivered_at")
          .eq("order_id", orderId)
          .order("created_at", { ascending: false }),
        serviceClient
          .from("order_status_history")
          .select("from_status, to_status, created_at")
          .eq("order_id", orderId)
          .order("created_at", { ascending: true }),
      ]);

    if (
      orderResult.error || !orderResult.data ||
      itemsResult.error || quotesResult.error ||
      shipmentResult.error || historyResult.error
    ) {
      return response(500, { error: "Unable to retrieve order details" }, origin);
    }

    return response(200, {
      order: orderResult.data,
      items: itemsResult.data ?? [],
      shipping_quotes: quotesResult.data ?? [],
      shipments: shipmentResult.data ?? [],
      status_history: historyResult.data ?? [],
    }, origin);
  } catch {
    return response(500, { error: "Unexpected server error" }, origin);
  }
});
