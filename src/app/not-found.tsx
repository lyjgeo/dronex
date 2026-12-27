import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="sq-not-found" id="MainContent">
      <p>404</p>
      <h1>Page not found</h1>
      <p>The page you requested does not exist or may have moved.</p>
      <div><Link href="/">Return home</Link><Link href="/collections/all">Shop all products</Link></div>
    </main>
  );
}
