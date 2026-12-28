import { NextRequest, NextResponse } from 'next/server';

const CANONICAL_HOST = 'dronexchina.com';
const LEGACY_WORKER_HOST = 'dronex-storefront.lyjgeo.workers.dev';

export function middleware(request: NextRequest) {
  const host = request.headers.get('host')?.split(':')[0]?.toLowerCase();
  if (host !== LEGACY_WORKER_HOST) return NextResponse.next();

  // Browser navigations move to the single official origin. Do not redirect
  // cross-origin API mutations, which browsers may block after a CORS redirect.
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return NextResponse.json(
      { error: `请使用正式网站 https://${CANONICAL_HOST} 访问 DRONEX。` },
      { status: 421 },
    );
  }

  const destination = new URL(request.url);
  destination.protocol = 'https:';
  destination.hostname = CANONICAL_HOST;
  destination.port = '';
  return NextResponse.redirect(destination, 308);
}

export const config = {
  matcher: ['/((?!_next/static).*)'],
};
