export interface SupabasePublicConfig {
  url: string | null;
  publishableKey: string | null;
}

// DRONEX production Supabase project. The publishable key is designed for
// browser use; database access remains protected by Supabase Auth and RLS.
// Environment variables can override these defaults in other environments.
const DRONEX_SUPABASE_URL = "https://kmsfbqjvbtzwukahpjmi.supabase.co";
const DRONEX_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_aTXofjP_-pCxOnXsFUh4rQ_G7CMPTno";

export const supabasePublicConfig: SupabasePublicConfig = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL || DRONEX_SUPABASE_URL,
  publishableKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DRONEX_SUPABASE_PUBLISHABLE_KEY,
};

export const isSupabaseConfigured = Boolean(
  supabasePublicConfig.url && supabasePublicConfig.publishableKey,
);
