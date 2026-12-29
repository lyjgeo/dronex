import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { supabasePublicConfig } from '../../../../lib/supabase/config';

export async function POST(request: Request) {
  let visitorId: unknown;
  try {
    const body = (await request.json()) as { visitorId?: unknown };
    visitorId = body.visitorId;
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  if (
    typeof visitorId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)
  ) {
    return NextResponse.json({ error: 'Invalid visitor identifier' }, { status: 400 });
  }

  if (!supabasePublicConfig.url || !supabasePublicConfig.publishableKey) {
    return NextResponse.json({ error: 'Analytics is not configured' }, { status: 503 });
  }

  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(visitorId.toLowerCase()),
  );
  const visitorHash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

  const supabase = createClient(
    supabasePublicConfig.url,
    supabasePublicConfig.publishableKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data, error } = await supabase.rpc('record_site_visit', {
    p_visitor_hash: visitorHash,
  });

  if (error) {
    console.error('Unable to record DRONEX site visit:', error.message);
    return NextResponse.json({ error: 'Unable to record site visit' }, { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json(
    {
      uniqueVisitors: Number(row?.unique_visitors ?? 0),
      totalPageViews: Number(row?.total_page_views ?? 0),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
