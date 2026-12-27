import {
  createDefaultAdminState,
  localAdminRepository,
  sanitizeAdminState,
  type AdminState,
} from './store';
import { getSupabaseClient } from '../supabase/client';

export async function loadStorefrontAdminState(): Promise<{ state: AdminState; source: 'local' | 'supabase' }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { state: await localAdminRepository.load(), source: 'local' };
  }

  const { data, error } = await supabase.rpc('get_storefront_public_state');

  if (error) {
    throw new Error(`Supabase public storefront data could not be loaded: ${error.message}`);
  }

  return {
    state: data ? sanitizeAdminState(data as unknown) : createDefaultAdminState(),
    source: 'supabase',
  };
}
