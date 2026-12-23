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
const PUBLISHABLE_KEY =
  publishableKeys.default ?? Deno.env.get("SUPABASE_ANON_KEY");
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

function cleanOptional(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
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
  if (contentLength > 8_192) {
    return respond(413, { error: "Request is too large" }, origin);
  }

  try {
    const rawBody = await request.text();
    if (rawBody.length > 8_192) {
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

    const authorization = request.headers.get("authorization");
    const match = authorization?.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return respond(401, { error: "Administrator sign-in is required" }, origin);
    }

    const serviceClient = createClient(SUPABASE_URL, SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const userClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser(match[1]);
    if (userError || !userData.user) {
      return respond(401, { error: "Your administrator session is invalid or expired" }, origin);
    }

    const { data: roleRows, error: roleError } = await serviceClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .in("role", ["admin", "super_admin"]);

    if (roleError) {
      return respond(500, { error: "Unable to verify administrator permissions" }, origin);
    }
    if (!roleRows || roleRows.length === 0) {
      return respond(403, { error: "Administrator permission required" }, origin);
    }

    const orderId = body.order_id;
    const fee = body.shipping_fee_usd;
    const validUntilRaw = body.valid_until;
    if (!isUuid(orderId)) {
      return respond(400, { error: "A valid order_id is required" }, origin);
    }
    if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0 || fee > 1_000_000) {
      return respond(400, { error: "shipping_fee_usd must be a number from 0 to 1000000" }, origin);
    }
    if (typeof validUntilRaw !== "string" || !Number.isFinite(Date.parse(validUntilRaw)) ||
        Date.parse(validUntilRaw) <= Date.now()) {
      return respond(400, { error: "valid_until must be a future ISO date/time" }, origin);
    }

    const carrierReference = cleanOptional(body.carrier_quote_reference, 200);
    const adminNote = cleanOptional(body.admin_note, 1000);
    if (body.carrier_quote_reference !== undefined && body.carrier_quote_reference !== null &&
        body.carrier_quote_reference !== "" && carrierReference === null) {
      return respond(400, { error: "carrier_quote_reference is invalid or too long" }, origin);
    }
    if (body.admin_note !== undefined && body.admin_note !== null &&
        body.admin_note !== "" && adminNote === null) {
      return respond(400, { error: "admin_note is invalid or too long" }, origin);
    }

    const { data: quoteId, error: quoteError } = await serviceClient.rpc(
      "dronex_send_shipping_quote",
      {
        p_order_id: orderId,
        p_actor_id: userData.user.id,
        p_shipping_fee_usd: fee,
        p_valid_until: new Date(validUntilRaw).toISOString(),
        p_carrier_quote_reference: carrierReference,
        p_admin_note: adminNote,
      },
    );

    if (quoteError || typeof quoteId !== "string") {
      const message = quoteError?.message ?? "";
      const safe = [
        "Administrator permission required",
        "Shipping fee must be zero or greater",
        "Quote expiry must be in the future",
        "Order is not awaiting a shipping quote",
      ].find((entry) => message.includes(entry));
      return respond(400, { error: safe ?? "Unable to send shipping quote" }, origin);
    }

    const { data: quote, error: readError } = await serviceClient
      .from("shipping_quotes")
      .select("id, order_id, version, origin, shipping_fee_usd, carrier_quote_reference, valid_until, status, created_at")
      .eq("id", quoteId)
      .single();

    if (readError || !quote) {
      return respond(500, { error: "Quote was sent but its confirmation could not be loaded" }, origin);
    }

    return respond(201, {
      quote,
      message: "Shipping quote sent successfully",
    }, origin);
  } catch {
    return respond(500, { error: "Unexpected server error" }, origin);
  }
});
