import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Demo checkout | DRONEX', robots: { index: false, follow: false } };

export default function DemoCheckoutPage() {
  return (
    <main className="sq-not-found" id="MainContent">
      <p>FRONT-END DEMO</p>
      <h1>Checkout is not enabled</h1>
      <p>Your selected products remain in the local demo cart. No order was created, no payment was requested, and no customer information was transmitted.</p>
      <div><Link href="/cart">Return to cart</Link><Link href="/collections/all">Continue shopping</Link></div>
    </main>
  );
}
