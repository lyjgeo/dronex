'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ADMIN_CHANGE_EVENT,
  ADMIN_STORAGE_KEY,
  createDefaultAdminState,
  localAdminRepository,
  sanitizeAdminState,
  type AdminProductOverride,
  type AdminState,
  type AdminStoreSettings,
  type HomepageHeroSettings,
} from '../lib/admin/store';
import { getSupabaseClient } from '../lib/supabase/client';

interface AdminContextValue {
  state: AdminState;
  isLoaded: boolean;
  storageError: string | null;
  dataSource: 'local' | 'supabase';
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  updateProduct: (handle: string, override: AdminProductOverride) => void;
  resetProduct: (handle: string) => void;
  updateSettings: (settings: AdminStoreSettings) => void;
  updateHomepage: (settings: HomepageHeroSettings) => void;
  resetHomepage: () => void;
  resetAll: () => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminState>(createDefaultAdminState);
  const [isLoaded, setIsLoaded] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'local' | 'supabase'>('local');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saveQueue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void (async () => {
      const supabase = getSupabaseClient();
      if (supabase) {
        setDataSource('supabase');
        const { data, error } = await supabase
          .from('storefront_admin_state')
          .select('state')
          .eq('singleton', true)
          .maybeSingle();
        if (error) throw new Error(`Supabase 数据读取失败：${error.message}`);
        if (!active) return;
        setState(data?.state ? sanitizeAdminState(data.state as unknown) : createDefaultAdminState());
      } else {
        setDataSource('local');
        const localState = await localAdminRepository.load();
        if (!active) return;
        setState(localState);
      }
      if (active) {
        setStorageError(null);
        setIsLoaded(true);
      }
    })().catch((error: unknown) => {
      if (!active) return;
      if (getSupabaseClient()) {
        setDataSource('supabase');
        setState(createDefaultAdminState());
      }
      setStorageError(error instanceof Error ? error.message : '读取店铺数据失败。');
      setIsLoaded(true);
    });
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== ADMIN_STORAGE_KEY) return;
      try {
        setState(event.newValue ? sanitizeAdminState(JSON.parse(event.newValue) as unknown) : createDefaultAdminState());
      } catch {
        setState(createDefaultAdminState());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const commit = useCallback((recipe: (current: AdminState) => AdminState) => {
    setState((current) => {
      const next = { ...recipe(current), updatedAt: new Date().toISOString() };
      setSaveStatus('saving');
      saveQueue.current = saveQueue.current.catch(() => undefined).then(async () => {
        const supabase = getSupabaseClient();
        if (supabase) {
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (userError || !userData.user) {
            throw new Error('请先使用管理员账号登录后再保存。');
          }
          const { error } = await supabase.from('storefront_admin_state').upsert({
            singleton: true,
            state: next,
            updated_at: next.updatedAt,
            updated_by: userData.user.id,
          }, { onConflict: 'singleton' });
          if (error) throw new Error(`Supabase 保存失败：${error.message}`);
          setDataSource('supabase');
        }
        if (supabase) {
          try {
            await localAdminRepository.save(next);
          } catch {
            // The local cache is optional; the authoritative Supabase save has already succeeded.
          }
        } else {
          await localAdminRepository.save(next);
        }
        setStorageError(null);
        setSaveStatus('saved');
      }).catch((error: unknown) => {
        setStorageError(error instanceof Error ? error.message : '保存失败，请检查数据库连接。');
        setSaveStatus('error');
      });
      window.dispatchEvent(new CustomEvent<AdminState>(ADMIN_CHANGE_EVENT, { detail: next }));
      return next;
    });
  }, []);

  const updateProduct = useCallback((handle: string, override: AdminProductOverride) => {
    commit((current) => {
      const previous = current.products[handle] ?? {};
      return {
        ...current,
        products: {
          ...current.products,
          [handle]: {
            ...previous,
            ...override,
            variants: {
              ...previous.variants,
              ...override.variants,
            },
          },
        },
      };
    });
  }, [commit]);

  const resetProduct = useCallback((handle: string) => {
    commit((current) => {
      const products = { ...current.products };
      delete products[handle];
      return { ...current, products };
    });
  }, [commit]);

  const updateSettings = useCallback((settings: AdminStoreSettings) => {
    commit((current) => ({ ...current, settings }));
  }, [commit]);

  const updateHomepage = useCallback((homepage: HomepageHeroSettings) => {
    commit((current) => ({ ...current, homepage }));
  }, [commit]);

  const resetHomepage = useCallback(() => {
    commit((current) => ({ ...current, homepage: null }));
  }, [commit]);

  const resetAll = useCallback(() => {
    commit((current) => ({
      ...createDefaultAdminState(),
      homepage: current.homepage,
    }));
  }, [commit]);

  const value = useMemo<AdminContextValue>(() => ({
    state,
    isLoaded,
    storageError,
    dataSource,
    saveStatus,
    updateProduct,
    resetProduct,
    updateSettings,
    updateHomepage,
    resetHomepage,
    resetAll,
  }), [dataSource, isLoaded, resetAll, resetHomepage, resetProduct, saveStatus, state, storageError, updateHomepage, updateProduct, updateSettings]);

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminContextValue {
  const context = useContext(AdminContext);
  if (!context) throw new Error('useAdmin must be used inside AdminProvider');
  return context;
}
