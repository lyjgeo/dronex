import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductCard } from '../../components/product-card';
import { searchProducts } from '../../lib/repositories/products';

export const metadata: Metadata = {
  title: 'Search | DRONEX',
  description: 'Search DRONEX products, models and accessories.',
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q = '' } = await searchParams;
  const query = q.trim();
  const results = await searchProducts(query);
  return (
    <main className="sq-search-page" id="MainContent">
      <div className="sq-search-page__header">
        <h1>{query ? `Search results for “${query}”` : 'Search our store'}</h1>
        <form action="/search" method="get" className="sq-search-form" role="search">
          <label className="visually-hidden" htmlFor="sq-search-input">Search products</label>
          <input id="sq-search-input" type="search" name="q" defaultValue={query} placeholder="Search drones, payloads, batteries…" autoComplete="off" />
          <button type="submit">Search</button>
        </form>
        {query && <p>{results.length} {results.length === 1 ? 'result' : 'results'}</p>}
      </div>
      {query && results.length > 0 && <div className="sq-product-grid">{results.map((product) => <ProductCard key={product.id} product={product} />)}</div>}
      {query && results.length === 0 && (
        <div className="sq-collection-empty"><h2>No results found</h2><p>Check the spelling or try a broader product name.</p><Link href="/collections/all">Browse all products</Link></div>
      )}
      {!query && <div className="sq-search-suggestions"><span>Popular searches:</span><a href="/search?q=Matrice+400">Matrice 400</a><a href="/search?q=Matrice+4T">Matrice 4T</a><a href="/search?q=Zenmuse">Zenmuse</a><a href="/search?q=battery">Batteries</a></div>}
    </main>
  );
}
