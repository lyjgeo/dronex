export interface SupabasePublicConfig {
  url: string | null;
  publishableKey: string | null;
}

export const supabasePublicConfig: SupabasePublicConfig = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL || null,
  publishableKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    null,
};

export const isSupabaseConfigured = Boolean(
  supabasePublicConfig.url && supabasePublicConfig.publishableKey,
);
