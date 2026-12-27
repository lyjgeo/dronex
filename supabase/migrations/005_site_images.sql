-- DRONEX Migration 005: simple site-wide image registry
-- Image files stay at their existing URLs; this table stores editable page references only.

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_key text NOT NULL UNIQUE,
  page_path text NOT NULL,
  section_id text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  alt_text text NOT NULL DEFAULT '',
  image_role text NOT NULL DEFAULT 'content',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_images_key_length CHECK (char_length(image_key) BETWEEN 1 AND 200),
  CONSTRAINT site_images_page_path_length CHECK (char_length(page_path) BETWEEN 1 AND 500),
  CONSTRAINT site_images_url_length CHECK (char_length(image_url) BETWEEN 1 AND 4000),
  CONSTRAINT site_images_role_length CHECK (char_length(image_role) BETWEEN 1 AND 80)
);

CREATE INDEX IF NOT EXISTS site_images_page_section_idx
  ON public.site_images (page_path, section_id);

CREATE INDEX IF NOT EXISTS site_images_updated_at_idx
  ON public.site_images (updated_at DESC);

CREATE TRIGGER site_images_set_updated_at
  BEFORE UPDATE ON public.site_images
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.site_images ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.site_images FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.site_images TO authenticated;

CREATE POLICY "Admins manage site images"
  ON public.site_images
  FOR ALL
  TO authenticated
  USING (public.is_dronex_admin())
  WITH CHECK (public.is_dronex_admin());

COMMENT ON TABLE public.site_images IS
  'Simple registry of image references used by DRONEX pages; files remain at their existing URLs.';

COMMIT;
