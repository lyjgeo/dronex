-- DRONEX Migration 004: durable DJI product import diagnostics
-- Every import batch, product, and image attempt is retained for audit and recovery.

BEGIN;

CREATE TABLE IF NOT EXISTS public.dji_import_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_by uuid NOT NULL,
    status text NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'partial', 'failed')),
    total_products integer NOT NULL DEFAULT 0 CHECK (total_products >= 0),
    completed_products integer NOT NULL DEFAULT 0 CHECK (completed_products >= 0),
    partial_products integer NOT NULL DEFAULT 0 CHECK (partial_products >= 0),
    failed_products integer NOT NULL DEFAULT 0 CHECK (failed_products >= 0),
    request_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dji_import_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL REFERENCES public.dji_import_batches(id) ON DELETE CASCADE,
    product_id uuid,
    product_name text,
    product_slug text,
    source_url text,
    source_title text,
    status text NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'partial', 'failed')),
    stage text,
    source_image_count integer NOT NULL DEFAULT 0 CHECK (source_image_count >= 0),
    uploaded_count integer NOT NULL DEFAULT 0 CHECK (uploaded_count >= 0),
    failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
    error_code text,
    error_message text,
    error_detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dji_import_image_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    import_item_id uuid NOT NULL REFERENCES public.dji_import_items(id) ON DELETE CASCADE,
    image_index integer NOT NULL CHECK (image_index > 0),
    attempt_no integer NOT NULL DEFAULT 1 CHECK (attempt_no > 0),
    source_url text NOT NULL,
    storage_path text,
    status text NOT NULL CHECK (status IN ('uploaded', 'failed')),
    stage text NOT NULL,
    http_status integer,
    content_type text,
    byte_size bigint,
    error_code text,
    error_message text,
    error_detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dji_import_batches_created_idx
    ON public.dji_import_batches (created_at DESC);
CREATE INDEX IF NOT EXISTS dji_import_batches_status_idx
    ON public.dji_import_batches (status, created_at DESC);
CREATE INDEX IF NOT EXISTS dji_import_items_batch_idx
    ON public.dji_import_items (batch_id, created_at);
CREATE INDEX IF NOT EXISTS dji_import_items_product_idx
    ON public.dji_import_items (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS dji_import_image_logs_item_idx
    ON public.dji_import_image_logs (import_item_id, image_index, attempt_no DESC);

ALTER TABLE public.dji_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dji_import_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dji_import_image_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.dji_import_batches FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dji_import_items FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.dji_import_image_logs FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.dji_import_batches TO service_role;
GRANT ALL ON TABLE public.dji_import_items TO service_role;
GRANT ALL ON TABLE public.dji_import_image_logs TO service_role;

COMMENT ON TABLE public.dji_import_batches IS
    'Durable audit trail for DJI catalog import batches.';
COMMENT ON TABLE public.dji_import_items IS
    'Per-product result and source lookup diagnostics for a DJI import batch.';
COMMENT ON TABLE public.dji_import_image_logs IS
    'Append-only per-image download, Storage upload, database-link, and retry attempts.';

COMMIT;