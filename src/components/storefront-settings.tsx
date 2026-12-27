'use client';

import { usePathname } from 'next/navigation';
import { useAdmin } from './admin-provider';

export function StorefrontSettings() {
  const pathname = usePathname();
  const { state, isLoaded } = useAdmin();
  if (pathname.startsWith('/admin') || !isLoaded || !state.settings.announcement.trim()) return null;
  return (
    <aside className="dx-store-announcement" aria-label="Store announcement">
      {state.settings.announcement}
    </aside>
  );
}
