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

const publishableKeys = readKeyMap("SUPABASE_PUBLISHABLE_KEYS");
const secretKeys = readKeyMap("SUPABASE_SECRET_KEYS");
const LEGACY_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const PUBLISHABLE_KEY =
  publishableKeys.default ?? LEGACY_ANON_KEY;
const SECRET_KEY =
  secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!PUBLISHABLE_KEY || !SECRET_KEY) {
  throw new Error("Supabase publishable/secret API keys are not configured");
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

const headers = (origin: string | null) => ({
  "Content-Type": "application/json",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  ...(origin && allowedOrigins.has(origin)
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {}),
});

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) {
      return new Response("Origin not allowed", { status: 403 });
    }
    return new Response("ok", { headers: headers(origin) });
  }

  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed" }, origin);
  }
  if (origin && !allowedOrigins.has(origin)) {
    return respond(403, { error: "Origin not allowed" }, origin);
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 4_096) {
    return respond(413, { error: "Request is too large" }, origin);
  }

  try {
    const rawBody = await request.text();
    if (rawBody.length > 4_096) {
      return respond(413, { error: "Request is too large" }, origin);
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return respond(400, { error: "Invalid JSON body" }, origin);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Invalid request body" }, origin);
    }

    const orderNumber = typeof body.order_number === "string"
      ? body.order_number.trim().toUpperCase()
      : "";
    const quoteId = body.quote_id;
    const guestToken = typeof body.guest_access_token === "string"
      ? body.guest_access_token.trim().toLowerCase()
      : "";
    const reservationMinutes = body.reservation_minutes === undefined
      ? 60
      : body.reservation_minutes;

    if (!/^DX-\d{8}-[A-F0-9]{16}$/.test(orderNumber)) {
      return respond(400, { error: "A valid order_number is required" }, origin);
    }
    if (!isUuid(quoteId)) {
      return respond(400, { error: "A valid quote_id is required" }, origin);
    }
    if (!Number.isInteger(reservationMinutes) ||
        (reservationMinutes as number) < 15 ||
        (reservationMinutes as number) > 1440) {
      return respond(400, { error: "reservation_minutes must be an integer from 15 to 1440" }, origin);
    }

    const authorization = request.headers.get("authorization");
    const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch?.[1] ?? null;
    const hasUserSession = Boolean(
      bearerToken && bearerToken !== PUBLISHABLE_KEY && bearerToken !== LEGACY_ANON_KEY
    );

    const serviceClient = createClient(SUPABASE_URL, SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let orderId: string | null = null;

    if (hasUserSession && bearerToken) {
      const userClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: userData, error: userError } = await userClient.auth.getUser(bearerToken);
      if (userError || !userData.user) {
        return respond(401, { error: "Your sign-in session is invalid or expired" }, origin);
      }

      const { data: order, error: orderError } = await serviceClient
        .from("orders")
        .select("id")
        .eq("order_number", orderNumber)
        .eq("user_id", userData.user.id)
        .maybeSingle();

      if (orderError) {
        return respond(500, { error: "Unable to verify order ownership" }, origin);
      }
      if (!order) {
        return respond(404, { error: "Order not found or you do not have access" }, origin);
      }
      orderId = order.id;
    } else {
      if (!/^[a-f0-9]{64}$/.test(guestToken)) {
        return respond(404, { error: "Order not found or access token is invalid" }, origin);
      }

      const { data: resolvedOrderId, error: resolveError } = await serviceClient.rpc(
        "dronex_resolve_guest_order",
        {
          p_order_number: orderNumber,
          p_raw_access_token: guestToken,
        },
      );

      if (resolveError) {
        return respond(500, { error: "Unable to verify guest order access" }, origin);
      }
      if (typeof resolvedOrderId !== "string") {
        return respond(404, { error: "Order not found or access token is invalid" }, origin);
      }
      orderId = resolvedOrderId;
    }

    const { data: reservationExpiresAt, error: acceptError } = await serviceClient.rpc(
      "dronex_accept_shipping_quote",
      {
        p_order_id: orderId,
        p_quote_id: quoteId,
        p_reservation_minutes: reservationMinutes,
      },
    );

    if (acceptError || typeof reservationExpiresAt !== "string") {
      const message = acceptError?.message ?? "";
      const expiredOrUnavailable = [
        "Shipping quote is unavailable or expired",
        "Order is not awaiting quote acceptance",
        "Order not found",
      ].some((entry) => message.includes(entry));
      const insufficientStock = message.includes("Insufficient stock");
      const safeMessage = insufficientStock
        ? "There is not enough stock to accept this quote"
        : expiredOrUnavailable
        ? "This shipping quote is no longer available"
        : message.includes("Reservation duration")
        ? "Reservation duration must be between 15 and 1440 minutes"
        : "Unable to accept shipping quote";
      return respond(insufficientStock || expiredOrUnavailable ? 409 : 400, {
        error: safeMessage,
      }, origin);
    }

    const { data: order, error: readError } = await serviceClient
      .from("orders")
      .select("id, order_number, status, items_subtotal_usd, shipping_fee_usd, total_usd, accepted_quote_id, quote_expires_at, stock_reserved_until")
      .eq("id", orderId)
      .single();

    if (readError || !order) {
      return respond(500, {
        error: "Quote was accepted but order confirmation could not be loaded",
      }, origin);
    }

    return respond(200, {
      order,
      stock_reservation_expires_at: reservationExpiresAt,
      message: "Shipping quote accepted successfully",
    }, origin);
  } catch {
    return respond(500, { error: "Unexpected server error" }, origin);
  }
});
