# DRONEX — create-order Edge Function

## Status

- Source committed to `main`.
- Not deployed to Supabase yet.
- Uses the current `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_SECRET_KEYS` environment variables, with legacy key fallbacks during the transition.
- Not connected to the live storefront yet.
- Requires migrations `001` and `002` to be applied first (already completed in the DRONEX project).

## What it does

- Accepts guest and signed-in customer orders.
- Validates customer fields and SKU/quantity request shape.
- For signed-in users, validates the Supabase access token and derives `user_id` from the verified session. It never accepts a user ID from the browser.
- For guests, generates a cryptographically random 32-byte access token, stores only its SHA-256 hash through `dronex_create_order`, and returns the raw token once in the response.
- Calls the database function to read current published standard-product SKU prices and create the order.
- Returns a minimal order confirmation without returning the shipping address or payment details.

The function does not calculate or accept a price from the browser. Shipping is quoted later by staff.

## Files

- `supabase/functions/create-order/index.ts`
- `supabase/config.toml`

## Deployment

From a local clone of this repository, in Windows Command Prompt:

```bat
supabase login
supabase link --project-ref kmsfbqjvbtzwukahpjmi
supabase functions deploy create-order
```

The function is configured with `verify_jwt = false` because guest checkout must be available without an account. The handler still validates a signed-in user's access token itself. Supabase's built-in function environment provides the project URL and API keys; never put the service-role key in frontend code.

## Request example

```json
{
  "customer": {
    "name": "Alex Morgan",
    "email": "alex@example.com",
    "phone": "+1 555 0100",
    "country": "United States",
    "state": "California",
    "city": "Los Angeles",
    "postal_code": "90001",
    "address_line1": "100 Example Street",
    "address_line2": "Suite 2"
  },
  "items": [
    {
      "sku_id": "00000000-0000-4000-8000-000000000000",
      "quantity": 1
    }
  ],
  "customer_note": "Please contact me by email."
}
```

The SKU UUID above is an example placeholder, not a real product ID.

## Response

For a guest, the response includes `order` and `guest_access_token`. The customer must keep the token; later guest-order lookup will require both the order number and this secret. Do not log or expose the token in analytics.

For a signed-in customer, the response includes `order` but no guest token.

## Not included yet

- Emailing the guest token or order confirmation.
- Rate limiting / abuse protection.
- Guest order lookup endpoint.
- Shipping quote administration and quote acceptance endpoints.
- Payment provider verification.
- End-to-end deployment or live HTTP tests.

Do not announce checkout as live until deployment, endpoint tests, and storefront integration are complete.
