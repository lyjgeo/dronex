import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Account | DRONEX', robots: { index: false, follow: false } };

export default function DemoAccountPage() {
  return (
    <main className="sq-not-found" id="MainContent">
      <p>FRONT-END DEMO</p>
      <h1>Account sign-in is not enabled</h1>
      <p>This replication does not collect credentials or connect to customer accounts. Product browsing, articles and the local demo cart remain available.</p>
      <div><Link href="/">Return home</Link><Link href="/collections/all">Browse products</Link></div>
    </main>
  );
}
