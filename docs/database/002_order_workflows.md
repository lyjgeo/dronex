# DRONEX V3 — Migration 002 order workflows

> Status: applied to the dedicated DRONEX Supabase production project; migration history verified as `001` and `002` applied on 2026-12-24.
> Prerequisite: `supabase/migrations/001_initial_schema.sql` must be applied first.

## What this migration adds

The migration adds seven database functions:

| Function | Purpose |
|---|---|
| `dronex_create_order` | Creates an order from current published standard-product SKU data; snapshots names and prices. |
| `dronex_send_shipping_quote` | Creates a versioned Hong Kong shipping quote after checking the admin role. |
| `dronex_accept_shipping_quote` | Accepts a current quote and atomically reserves stock for a limited period. |
| `dronex_release_expired_reservations` | Releases expired reservations in batches and expires unpaid orders when no active reservation remains. |
| `dronex_finalize_verified_payment` | Consumes reservations, deducts stock, records a verified payment, and marks the order paid in one transaction. |
| `dronex_resolve_guest_order` | Checks an order number and raw guest secret against the stored SHA-256 hash; returns only the internal order UUID. |
| `dronex_create_military_inquiry` | Creates an inquiry only for a published `military_display` product. |

All seven functions revoke execution from `PUBLIC`, `anon`, and `authenticated`; only `service_role` can execute them. The browser must never receive a Supabase secret/service-role key.

## Required Edge Function responsibilities

The SQL functions are transaction primitives, not public customer endpoints. Before calling them, trusted server-side handlers must:

1. **Create order:** validate request shape and rate limits; for a signed-in customer, derive the user ID from a verified Supabase session; for a guest, generate a cryptographically random token, hash it with SHA-256, pass only the hash to SQL, and return/send the raw token once to the customer.
2. **Send quote:** authenticate the staff session and verify the caller has the admin role. Pass the verified staff user ID as `p_actor_id`.
3. **Accept quote:** verify that the signed-in customer owns the order, or verify the guest secret using `dronex_resolve_guest_order` before accepting. Do not expose the raw order record merely because the caller knows the order number.
4. **Release expiry:** invoke `dronex_release_expired_reservations` from a scheduled trusted job. This migration does not create the schedule.
5. **Finalize payment:** independently verify the PayPal capture or TRC20 transfer with the provider/network before calling `dronex_finalize_verified_payment`. Validate currency, destination, amount, transaction reference, and finality. Never trust a browser success callback or uploaded payment screenshot.
6. **Military inquiry:** apply server-side input validation and abuse controls before calling the inquiry function.

## Important limits in this phase

- No Edge Functions, PayPal integration, TRON verification, email delivery, scheduled job, admin UI, or customer UI is created here.
- The guest-order resolver returns an internal order UUID only. The Edge Function must then return a deliberately limited order response.
- The migration does not implement refunds, partial refunds, customer cancellation, or a full order-status transition API.
- Stock is checked when an order is created, but is not reserved until the customer accepts a valid shipping quote. The quote-acceptance transaction rechecks and reserves stock, so competing orders cannot oversell the same SKU.
- Payment finalization must be called only after independent server-side verification. The database function cannot prove a PayPal or blockchain payment by itself.

## Apply order

Only after reviewing both migration files and confirming the DRONEX Supabase project is the target:

1. Run `001_initial_schema.sql`.
2. Confirm it succeeds.
3. Run `002_order_workflows.sql`.
4. Confirm it succeeds.

Do not run `002` before `001`. Do not apply either file to the MembersOnly project.
