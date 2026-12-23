import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;

// Prefer the current publishable/secret API keys. Keep legacy fallbacks while
// this project transitions away from anon/service_role keys.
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
const SUPABASE_PUBLISHABLE_KEY =
  publishableKeys.default ?? Deno.env.get("SUPABASE_ANON_KEY");
const SUPABASE_SECRET_KEY =
  secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!SUPABASE_PUBLISHABLE_KEY || !SUPABASE_SECRET_KEY) {
  throw new Error("Supabase publishable/secret API keys are not configured");
}

const publicApiKeys = new Set([
  SUPABASE_PUBLISHABLE_KEY,
  Deno.env.get("SUPABASE_ANON_KEY"),
  ...Object.values(publishableKeys),
].filter((key): key is string => typeof key === "string" && key.length > 0));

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

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length > 0 && result.length <= maxLength ? result : null;
}

function optionalString(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  return cleanString(value, maxLength);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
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
  if (contentLength > 16_384) {
    return response(413, { error: "Request is too large" }, origin);
  }

  try {
    const rawBody = await request.text();
    if (rawBody.length > 16_384) {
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

    const customerInput = body.customer as Record<string, unknown> | undefined;
    if (!customerInput || typeof customerInput !== "object" || Array.isArray(customerInput)) {
      return response(400, { error: "Customer details are required" }, origin);
    }

    const name = cleanString(customerInput.name, 120);
    const email = cleanString(customerInput.email, 254)?.toLowerCase() ?? null;
    const country = cleanString(customerInput.country, 100);
    const city = cleanString(customerInput.city, 120);
    const addressLine1 = cleanString(customerInput.address_line1, 200);

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !country || !city || !addressLine1) {
      return response(400, {
        error: "Name, valid email, country, city and address line 1 are required",
      }, origin);
    }

    const customer = {
      name,
      email,
      phone: optionalString(customerInput.phone, 40),
      country,
      state: optionalString(customerInput.state, 120),
      city,
      postal_code: optionalString(customerInput.postal_code, 32),
      address_line1: addressLine1,
      address_line2: optionalString(customerInput.address_line2, 200),
    };

    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
      return response(400, { error: "Provide between 1 and 50 order items" }, origin);
    }

    const items: Array<{ sku_id: string; quantity: number }> = [];
    for (const item of body.items) {
      if (!item || typeof item !== "object" || Array.isArray(item) ||
          !isUuid((item as Record<string, unknown>).sku_id)) {
        return response(400, { error: "Each item must contain a valid sku_id" }, origin);
      }

      const quantity = (item as Record<string, unknown>).quantity;
      if (!Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 100) {
        return response(400, { error: "Each item quantity must be an integer from 1 to 100" }, origin);
      }

      items.push({
        sku_id: (item as Record<string, unknown>).sku_id as string,
        quantity: quantity as number,
      });
    }

    const authorization = request.headers.get("authorization");
    let userId: string | null = null;

    if (authorization) {
      const match = authorization.match(/^Bearer\s+(.+)$/i);
      if (!match) {
        return response(401, { error: "Invalid authorization header" }, origin);
      }

      const accessToken = match[1];
      // Public API keys identify the project, not a user. Treat them as guest
      // credentials; only a verified access token may create a signed-in order.
      if (!publicApiKeys.has(accessToken)) {
        const userClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data, error } = await userClient.auth.getUser(accessToken);
        if (error || !data.user) {
          return response(401, { error: "Your session is invalid or expired" }, origin);
        }
        userId = data.user.id;
      }
    }

    let guestToken: string | null = null;
    let guestTokenHash: string | null = null;

    if (!userId) {
      guestToken = randomHex(32);
      guestTokenHash = await sha256Hex(guestToken);
    }

    const serviceClient = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: orderId, error: createError } = await serviceClient.rpc("dronex_create_order", {
      p_customer: customer,
      p_items: items,
      p_user_id: userId,
      p_guest_access_token_hash: guestTokenHash,
      p_customer_note: optionalString(body.customer_note, 1000),
    });

    if (createError || typeof orderId !== "string") {
      const message = createError?.message ?? "Unable to create order";
      const safeMessages = [
        "Invalid customer details",
        "Order must contain between 1 and 50 item lines",
        "A guest access token hash is required for guest orders",
        "Customer email, name, country, city and address are required",
        "Duplicate SKU lines are not allowed",
        "Each item requires a valid sku_id and integer quantity",
        "Item quantity must be between 1 and 100",
        "A selected SKU is unavailable",
        "Order subtotal must be greater than zero",
      ];
      const safeMessage = safeMessages.find((entry) => message.includes(entry)) ??
        (message.includes("Insufficient available stock") ? message : "Unable to create order");
      return response(400, { error: safeMessage }, origin);
    }

    const { data: order, error: readError } = await serviceClient
      .from("orders")
      .select("id, order_number, currency, items_subtotal_usd, status, created_at")
      .eq("id", orderId)
      .single();

    if (readError || !order) {
      // The order exists, but do not return an unverified partial response.
      return response(500, { error: "Order was created but its confirmation could not be loaded" }, origin);
    }

    return response(201, {
      order,
      ...(guestToken ? { guest_access_token: guestToken } : {}),
      message: "Order created. Shipping cost will be quoted separately.",
    }, origin);
  } catch {
    return response(500, { error: "Unexpected server error" }, origin);
  }
});
