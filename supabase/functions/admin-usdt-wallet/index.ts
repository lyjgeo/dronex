import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

function readKeyMap(name: string): Record<string, string> {
  try {
    const value: unknown = JSON.parse(Deno.env.get(name) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
    ));
  } catch {
    return {};
  }
}

const PUBLISHABLE_KEY = readKeyMap("SUPABASE_PUBLISHABLE_KEYS").default ??
  Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SECRET_KEY = readKeyMap("SUPABASE_SECRET_KEYS").default ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const ALLOWED_ORIGINS = new Set([
  "https://dronexchina.com",
  "https://www.dronexchina.com",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function headers(origin: string | null) {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    ...(origin && ALLOWED_ORIGINS.has(origin)
      ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
      : {}),
  };
}

function respond(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}

function decodeBase58(value: string): Uint8Array | null {
  let number = 0n;
  for (const char of value) {
    const digit = BASE58.indexOf(char);
    if (digit < 0) return null;
    number = number * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 255n));
    number >>= 8n;
  }
  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === "1") leadingZeroes++;
  return new Uint8Array([...new Array(leadingZeroes).fill(0), ...bytes]);
}

async function isValidTronAddress(address: string): Promise<boolean> {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) return false;
  const decoded = decodeBase58(address);
  if (!decoded || decoded.length !== 25 || decoded[0] !== 0x41) return false;
  const payload = decoded.slice(0, 21);
  const first = await crypto.subtle.digest("SHA-256", payload);
  const second = await crypto.subtle.digest("SHA-256", first);
  const checksum = new Uint8Array(second).slice(0, 4);
  return checksum.every((byte, index) => byte === decoded[21 + index]);
}

async function authenticateAdmin(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !SUPABASE_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
    return { error: "Administrator sign-in is required" as const, status: 401 as const };
  }

  const userClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const serviceClient = createClient(SUPABASE_URL, SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return { error: "Administrator session is invalid or expired" as const, status: 401 as const };
  }

  const { data: roles, error: roleError } = await serviceClient
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .in("role", ["admin", "super_admin"]);

  if (roleError) return { error: "Unable to verify administrator permissions" as const, status: 500 as const };
  if (!roles?.length) return { error: "Administrator permission required" as const, status: 403 as const };

  return { userId: userData.user.id, serviceClient };
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response("ok", { headers: headers(origin) });
  }
  if (!["GET", "POST"].includes(request.method)) {
    return respond(405, { error: "Method not allowed" }, origin);
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return respond(403, { error: "Origin not allowed" }, origin);
  }

  try {
    const auth = await authenticateAdmin(request);
    if ("error" in auth) return respond(auth.status ?? 401, { error: auth.error }, origin);

    if (request.method === "GET") {
      const [{ data: settings, error: settingsError }, { data: audit, error: auditError }] = await Promise.all([
        auth.serviceClient.from("usdt_wallet_settings")
          .select("wallet_address, network, token_symbol, token_contract, updated_at")
          .eq("singleton", true).maybeSingle(),
        auth.serviceClient.from("usdt_wallet_audit_logs")
          .select("id, old_wallet_address, new_wallet_address, actor_id, note, created_at")
          .order("created_at", { ascending: false }).limit(20),
      ]);
      if (settingsError || auditError) {
        return respond(500, { error: "Unable to load USDT wallet settings" }, origin);
      }
      return respond(200, {
        wallet: settings ?? {
          wallet_address: null,
          network: "TRON",
          token_symbol: "USDT",
          token_contract: CONTRACT,
          updated_at: null,
        },
        audit_logs: audit ?? [],
      }, origin);
    }

    const raw = await request.text();
    if (raw.length > 4096) return respond(413, { error: "Request is too large" }, origin);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return respond(400, { error: "Invalid JSON body" }, origin);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(400, { error: "Invalid request body" }, origin);
    }

    const walletAddress = typeof body.wallet_address === "string" ? body.wallet_address.trim() : "";
    const note = body.note === undefined || body.note === null ? null :
      typeof body.note === "string" ? body.note.trim() : "";
    if (note !== null && note.length > 500) {
      return respond(400, { error: "Note must be 500 characters or fewer" }, origin);
    }
    if (!await isValidTronAddress(walletAddress)) {
      return respond(400, { error: "Invalid TRON mainnet wallet address (Base58Check validation failed)" }, origin);
    }

    const { data, error } = await auth.serviceClient.rpc("dronex_set_usdt_wallet", {
      p_actor_id: auth.userId,
      p_new_wallet_address: walletAddress,
      p_note: note,
    });
    if (error) {
      const message = error.message ?? "";
      const status = message.includes("Administrator permission required") ? 403 : 400;
      return respond(status, { error: status === 403 ? "Administrator permission required" : "Unable to update USDT wallet" }, origin);
    }

    return respond(200, {
      success: true,
      wallet_address: walletAddress,
      network: "TRON",
      token_symbol: "USDT",
      token_contract: CONTRACT,
      result: data,
    }, origin);
  } catch (error) {
    console.error("Admin USDT wallet error", error instanceof Error ? error.message : "unknown");
    return respond(500, { error: "Unexpected server error" }, origin);
  }
});
