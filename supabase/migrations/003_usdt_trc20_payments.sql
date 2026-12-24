-- DRONEX V3 — Migration 003: USDT TRC20 payment foundation
-- This migration has already been applied manually in the DRONEX Supabase SQL Editor.
-- Keep this file synchronized with the applied database migration.
-- Chain verification and payment finalization remain server-side Edge Function work.

BEGIN;

-- 1. Global USDT wallet settings
CREATE TABLE IF NOT EXISTS public.usdt_wallet_settings (
    singleton boolean PRIMARY KEY DEFAULT true
        CHECK (singleton = true),
    wallet_address text,
    network text NOT NULL DEFAULT 'TRON'
        CHECK (network = 'TRON'),
    token_symbol text NOT NULL DEFAULT 'USDT'
        CHECK (token_symbol = 'USDT'),
    token_contract text NOT NULL
        DEFAULT 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
        CHECK (
            token_contract =
            'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'
        ),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.usdt_wallet_settings (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

-- 2. Wallet change audit logs
CREATE TABLE IF NOT EXISTS public.usdt_wallet_audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    old_wallet_address text,
    new_wallet_address text NOT NULL,
    actor_id uuid NOT NULL,
    note text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. USDT payment intents
CREATE TABLE IF NOT EXISTS public.usdt_payment_intents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES public.orders(id),
    attempt_no integer NOT NULL CHECK (attempt_no > 0),
    network text NOT NULL DEFAULT 'TRON' CHECK (network = 'TRON'),
    token_symbol text NOT NULL DEFAULT 'USDT' CHECK (token_symbol = 'USDT'),
    token_contract text NOT NULL
        DEFAULT 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    wallet_address text NOT NULL,
    amount_usd numeric(20,2) NOT NULL CHECK (amount_usd > 0),
    amount_usdt numeric(20,6) NOT NULL CHECK (amount_usdt > 0),
    exchange_rate numeric(12,6) NOT NULL DEFAULT 1 CHECK (exchange_rate = 1),
    status text NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'verifying',
                'succeeded',
                'failed',
                'expired',
                'manual_review'
            )
        ),
    txid text,
    verification_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    expires_at timestamptz NOT NULL,
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (order_id, attempt_no)
);

-- 4. A blockchain transaction can only be assigned once
CREATE UNIQUE INDEX IF NOT EXISTS
    usdt_payment_intents_txid_unique
ON public.usdt_payment_intents (txid)
WHERE txid IS NOT NULL;

-- 5. Only one active payment intent per order
CREATE UNIQUE INDEX IF NOT EXISTS
    usdt_payment_intents_one_open_per_order
ON public.usdt_payment_intents (order_id)
WHERE status IN ('pending', 'verifying');

-- 6. Order lookup index
CREATE INDEX IF NOT EXISTS
    usdt_payment_intents_order_created_idx
ON public.usdt_payment_intents (order_id, created_at DESC);

-- 7. Enable RLS
ALTER TABLE public.usdt_wallet_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usdt_wallet_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usdt_payment_intents ENABLE ROW LEVEL SECURITY;

-- 8. Restrict direct table access
REVOKE ALL ON TABLE public.usdt_wallet_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.usdt_wallet_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.usdt_payment_intents FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.usdt_wallet_settings TO service_role;
GRANT ALL ON TABLE public.usdt_wallet_audit_logs TO service_role;
GRANT ALL ON TABLE public.usdt_payment_intents TO service_role;

-- 9. Admin wallet update function
CREATE OR REPLACE FUNCTION public.dronex_set_usdt_wallet(
    p_actor_id uuid,
    p_new_wallet_address text,
    p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_old_address text;
    v_new_address text;
BEGIN
    IF p_actor_id IS NULL THEN
        RAISE EXCEPTION 'Administrator identity is required';
    END IF;

    v_new_address := btrim(p_new_wallet_address);

    IF v_new_address IS NULL OR v_new_address = '' THEN
        RAISE EXCEPTION 'Wallet address is required';
    END IF;

    -- Basic TRON Base58 address format check.
    -- Full Base58Check validation is also required in the server-side Edge Function.
    IF v_new_address !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' THEN
        RAISE EXCEPTION 'Invalid TRON wallet address format';
    END IF;

    -- Verify administrator role. The Edge Function must independently
    -- authenticate the caller's JWT before invoking this service-role-only RPC.
    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = p_actor_id
          AND ur.role::text IN ('admin', 'super_admin')
    ) THEN
        RAISE EXCEPTION 'Administrator permission required';
    END IF;

    SELECT wallet_address
    INTO v_old_address
    FROM public.usdt_wallet_settings
    WHERE singleton = true
    FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO public.usdt_wallet_settings (
            singleton, wallet_address, updated_by, updated_at
        )
        VALUES (true, v_new_address, p_actor_id, now());
    ELSE
        UPDATE public.usdt_wallet_settings
        SET wallet_address = v_new_address,
            updated_by = p_actor_id,
            updated_at = now()
        WHERE singleton = true;
    END IF;

    INSERT INTO public.usdt_wallet_audit_logs (
        old_wallet_address, new_wallet_address, actor_id, note
    )
    VALUES (
        v_old_address,
        v_new_address,
        p_actor_id,
        NULLIF(btrim(COALESCE(p_note, '')), '')
    );

    RETURN jsonb_build_object(
        'success', true,
        'wallet_address', v_new_address
    );
END;
$$;

-- 10. Create or reuse a USDT payment intent
CREATE OR REPLACE FUNCTION public.dronex_create_usdt_payment_intent(
    p_order_id uuid
)
RETURNS public.usdt_payment_intents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order public.orders%ROWTYPE;
    v_wallet text;
    v_existing public.usdt_payment_intents%ROWTYPE;
    v_result public.usdt_payment_intents%ROWTYPE;
    v_attempt integer;
    v_expiry timestamptz;
    v_amount numeric(20,2);
BEGIN
    IF p_order_id IS NULL THEN
        RAISE EXCEPTION 'Order ID is required';
    END IF;

    SELECT *
    INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_order.status <> 'awaiting_payment' THEN
        RAISE EXCEPTION 'Order is not awaiting payment';
    END IF;

    IF btrim(v_order.currency) <> 'USD' THEN
        RAISE EXCEPTION 'Only USD orders are supported';
    END IF;

    IF v_order.total_usd IS NULL OR v_order.total_usd <= 0 THEN
        RAISE EXCEPTION 'Invalid order total';
    END IF;

    IF v_order.stock_reserved_until IS NULL
       OR v_order.stock_reserved_until <= now() THEN
        RAISE EXCEPTION 'Order stock reservation has expired';
    END IF;

    v_amount := round(v_order.total_usd, 2);

    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Invalid payment amount';
    END IF;

    SELECT *
    INTO v_existing
    FROM public.usdt_payment_intents
    WHERE order_id = p_order_id
      AND status IN ('pending', 'verifying')
    ORDER BY attempt_no DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing.status = 'verifying' THEN
            RETURN v_existing;
        END IF;

        IF v_existing.expires_at > now() THEN
            RETURN v_existing;
        END IF;

        UPDATE public.usdt_payment_intents
        SET status = 'expired',
            updated_at = now()
        WHERE id = v_existing.id
          AND status = 'pending';
    END IF;

    SELECT wallet_address
    INTO v_wallet
    FROM public.usdt_wallet_settings
    WHERE singleton = true;

    IF v_wallet IS NULL OR btrim(v_wallet) = '' THEN
        RAISE EXCEPTION 'USDT wallet has not been configured';
    END IF;

    v_expiry := LEAST(
        v_order.stock_reserved_until,
        now() + interval '30 minutes'
    );

    IF v_expiry <= now() THEN
        RAISE EXCEPTION 'Payment expiry has passed';
    END IF;

    SELECT COALESCE(MAX(attempt_no), 0) + 1
    INTO v_attempt
    FROM public.usdt_payment_intents
    WHERE order_id = p_order_id;

    INSERT INTO public.usdt_payment_intents (
        order_id,
        attempt_no,
        network,
        token_symbol,
        token_contract,
        wallet_address,
        amount_usd,
        amount_usdt,
        exchange_rate,
        status,
        expires_at
    )
    VALUES (
        p_order_id,
        v_attempt,
        'TRON',
        'USDT',
        'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        v_wallet,
        v_amount,
        v_amount,
        1,
        'pending',
        v_expiry
    )
    RETURNING *
    INTO v_result;

    RETURN v_result;
END;
$$;

-- 11. Restrict function execution
REVOKE ALL ON FUNCTION
    public.dronex_set_usdt_wallet(uuid, text, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.dronex_create_usdt_payment_intent(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.dronex_set_usdt_wallet(uuid, text, text)
TO service_role;

GRANT EXECUTE ON FUNCTION
    public.dronex_create_usdt_payment_intent(uuid)
TO service_role;

COMMIT;
