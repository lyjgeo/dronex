import type { Metadata } from 'next';
import { AdminProvider } from '../components/admin-provider';
import { CartDrawer } from '../components/cart-drawer';
import { CartProvider } from '../components/cart-provider';
import { SourceRuntime } from '../components/source-runtime';
import { StorefrontSettings } from '../components/storefront-settings';
import { SiteAnalytics } from '../components/site-analytics';
import { getSiteLayoutSource } from '../lib/repositories/pages';
import './globals.css';
import '../styles/skyquest/head.css';
import '../styles/skyquest/base.css';
import '../styles/skyquest/compiled-1.css';
import '../styles/skyquest/overflow-list.css';
import '../styles/skyquest/local.css';
import '../styles/skyquest/dronex.css';

export const metadata: Metadata = {
  title: {
    default: 'DRONEX | Enterprise DJI Drone Store',
    template: '%s',
  },
  description: 'Enterprise DJI drones, payloads, batteries, accessories and technical guidance from DRONEX.',
  icons: {
    icon: [{ url: '/dronex-mark.svg', type: 'image/svg+xml' }],
    shortcut: ['/dronex-mark.svg'],
  },
  robots: { index: true, follow: true },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const source = await getSiteLayoutSource();
  return (
    <html lang="en">
      <body>
        <AdminProvider>
          <CartProvider>
            <div className="sq-source-header" data-source-fragment dangerouslySetInnerHTML={{ __html: source.headerHtml }} />
            <StorefrontSettings />
            {children}
            <div className="sq-source-footer" data-source-fragment dangerouslySetInnerHTML={{ __html: source.footerHtml }} />
            <SiteAnalytics />
            <CartDrawer />
            <SourceRuntime />
          </CartProvider>
        </AdminProvider>
      </body>
    </html>
  );
}
