'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { applyProductOverride, isPublished } from '../lib/admin/store';
import { formatMoney } from '../lib/format';
import type { Collection, Product } from '../lib/types';
import { useAdmin } from './admin-provider';
import { ProductCard } from './product-card';

const PAGE_SIZE = 24;
export type SortOrder = 'featured' | 'title-ascending' | 'title-descending' | 'price-ascending' | 'price-descending';

interface CollectionExperienceProps {
  collection: Collection;
  products: Product[];
  initialPage?: number;
  initialSort?: SortOrder;
}

export function CollectionExperience({ collection, products: sourceProducts, initialPage = 1, initialSort = 'featured' }: CollectionExperienceProps) {
  const { state: adminState } = useAdmin();
  const products = useMemo(() => sourceProducts
    .map((product) => applyProductOverride(product, adminState.products[product.handle]))
    .filter((product) => isPublished(adminState.products[product.handle])), [adminState.products, sourceProducts]);
  const highestPrice = Math.max(0, ...products.map((product) => product.price_min));
  const [inStock, setInStock] = useState(false);
  const [outOfStock, setOutOfStock] = useState(false);
  const [minimumPrice, setMinimumPrice] = useState(0);
  const [maximumPrice, setMaximumPrice] = useState(highestPrice);
  const [sort, setSort] = useState<SortOrder>(initialSort);
  const [page, setPage] = useState(Math.max(1, initialPage));

  const filtered = useMemo(() => {
    const result = products.filter((product) => {
      if (inStock !== outOfStock) {
        if (inStock && !product.available) return false;
        if (outOfStock && product.available) return false;
      }
      return product.price_min >= minimumPrice && product.price_min <= maximumPrice;
    });
    if (sort === 'title-ascending') return result.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'title-descending') return result.sort((a, b) => b.title.localeCompare(a.title));
    if (sort === 'price-ascending') return result.sort((a, b) => a.price_min - b.price_min);
    if (sort === 'price-descending') return result.sort((a, b) => b.price_min - a.price_min);
    return result;
  }, [inStock, maximumPrice, minimumPrice, outOfStock, products, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleProducts = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const updateUrl = (nextPage: number, nextSort: SortOrder) => {
    const url = new URL(window.location.href);
    if (nextPage > 1) url.searchParams.set('page', String(nextPage));
    else url.searchParams.delete('page');
    if (nextSort === 'featured') url.searchParams.delete('sort_by');
    else url.searchParams.set('sort_by', nextSort);
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };
  const resetPage = () => {
    setPage(1);
    updateUrl(1, sort);
  };
  const clearFilters = () => {
    setInStock(false);
    setOutOfStock(false);
    setMinimumPrice(0);
    setMaximumPrice(highestPrice);
    resetPage();
  };
  const changePage = (nextPage: number) => {
    setPage(nextPage);
    updateUrl(nextPage, sort);
    document.getElementById('sq-collection-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const handleHistory = () => {
      const params = new URLSearchParams(window.location.search);
      setPage(Math.max(1, Number(params.get('page')) || 1));
      const requestedSort = params.get('sort_by') as SortOrder | null;
      if (requestedSort && ['featured', 'title-ascending', 'title-descending', 'price-ascending', 'price-descending'].includes(requestedSort)) setSort(requestedSort);
      else setSort('featured');
    };
    window.addEventListener('popstate', handleHistory);
    return () => window.removeEventListener('popstate', handleHistory);
  }, []);

  return (
    <>
      <div className="sq-source-fragment" data-source-fragment dangerouslySetInnerHTML={{ __html: collection.introHtml }} />
      <section className="sq-collection-results" id="sq-collection-results" aria-label={`${collection.title} products`}>
        <div className="sq-collection-toolbar">
          <div className="sq-collection-filters" aria-label="Filters">
            <details className="sq-filter">
              <summary>Availability <ChevronDown size={14} /></summary>
              <div className="sq-filter__panel">
                <label><input type="checkbox" checked={inStock} onChange={(event) => { setInStock(event.target.checked); resetPage(); }} /> In stock <span>{products.filter((product) => product.available).length}</span></label>
                <label><input type="checkbox" checked={outOfStock} onChange={(event) => { setOutOfStock(event.target.checked); resetPage(); }} /> Out of stock <span>{products.filter((product) => !product.available).length}</span></label>
                <button type="button" onClick={() => { setInStock(false); setOutOfStock(false); resetPage(); }}>Clear</button>
              </div>
            </details>
            <details className="sq-filter">
              <summary>Price <ChevronDown size={14} /></summary>
              <div className="sq-filter__panel sq-filter__price">
                <div>
                  <label><span>$</span><input type="number" min={0} max={highestPrice / 100} value={minimumPrice / 100} onChange={(event) => { setMinimumPrice(Math.max(0, Number(event.target.value) * 100)); resetPage(); }} aria-label="Low price" /></label>
                  <span>to</span>
                  <label><span>$</span><input type="number" min={0} max={highestPrice / 100} value={maximumPrice / 100} onChange={(event) => { setMaximumPrice(Math.max(0, Number(event.target.value) * 100)); resetPage(); }} aria-label="High price" /></label>
                </div>
                <p>The highest price is {formatMoney(highestPrice)}</p>
                <button type="button" onClick={() => { setMinimumPrice(0); setMaximumPrice(highestPrice); resetPage(); }}>Clear</button>
              </div>
            </details>
            {(inStock || outOfStock || minimumPrice > 0 || maximumPrice < highestPrice) && <button className="sq-clear-all" type="button" onClick={clearFilters}>Clear all</button>}
          </div>
          <p className="sq-collection-count" role="status">{filtered.length} items</p>
          <label className="sq-collection-sort">Sort
            <select value={sort} onChange={(event) => { const nextSort = event.target.value as SortOrder; setSort(nextSort); setPage(1); updateUrl(1, nextSort); }}>
              <option value="featured">Most relevant</option>
              <option value="title-ascending">Alphabetically, A-Z</option>
              <option value="title-descending">Alphabetically, Z-A</option>
              <option value="price-ascending">Price, low to high</option>
              <option value="price-descending">Price, high to low</option>
            </select>
          </label>
        </div>
        {visibleProducts.length ? (
          <div className="sq-product-grid">{visibleProducts.map((product) => <ProductCard key={product.id} product={product} />)}</div>
        ) : (
          <div className="sq-collection-empty"><h2>No products found</h2><p>Try changing or clearing the filters.</p><button type="button" onClick={clearFilters}>Clear filters</button></div>
        )}
        {pageCount > 1 && (
          <nav className="sq-pagination" aria-label="Pagination">
            <button type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page"><ChevronLeft size={18} /></button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
              <button key={pageNumber} type="button" className={pageNumber === currentPage ? 'is-current' : ''} onClick={() => changePage(pageNumber)} aria-label={`Go to page ${pageNumber}`} aria-current={pageNumber === currentPage ? 'page' : undefined}>{pageNumber}</button>
            ))}
            <button type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage === pageCount} aria-label="Next page"><ChevronRight size={18} /></button>
          </nav>
        )}
      </section>
    </>
  );
}
