'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface SiteVisitStats {
  uniqueVisitors: number;
  totalPageViews: number;
}

function getVisitorId(): string {
  const storageKey = 'dronex_visitor_id';
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) {
      return existing;
    }
    const created = window.crypto.randomUUID();
    window.localStorage.setItem(storageKey, created);
    return created;
  } catch {
    return window.crypto.randomUUID();
  }
}

export function SiteAnalytics() {
  const pathname = usePathname();
  const lastTrackedPath = useRef<string | null>(null);
  const [stats, setStats] = useState<SiteVisitStats | null>(null);

  useEffect(() => {
    if (!pathname || pathname === '/admin' || pathname.startsWith('/admin/')) return;
    if (lastTrackedPath.current === pathname) return;
    lastTrackedPath.current = pathname;

    let active = true;
    void fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ visitorId: getVisitorId() }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to record site visit');
        return (await response.json()) as SiteVisitStats;
      })
      .then((nextStats) => {
        if (active && pathname === '/') setStats(nextStats);
      })
      .catch(() => {
        // Analytics must never interfere with normal page navigation.
      });

    return () => {
      active = false;
    };
  }, [pathname]);

  if (pathname !== '/') return null;

  const number = (value: number) => new Intl.NumberFormat('en-US').format(value);

  return (
    <section
      aria-label="Website visitor statistics"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '10px 28px',
        padding: '16px 20px',
        borderTop: '1px solid #e5e7eb',
        background: '#f8fafc',
        color: '#64748b',
        fontSize: '12px',
        lineHeight: 1.5,
        textAlign: 'center',
      }}
    >
      <span>
        Unique visitors:{' '}
        <strong style={{ color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>
          {stats ? number(stats.uniqueVisitors) : '—'}
        </strong>
      </span>
      <span>
        Total visits:{' '}
        <strong style={{ color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>
          {stats ? number(stats.totalPageViews) : '—'}
        </strong>
      </span>
    </section>
  );
}
