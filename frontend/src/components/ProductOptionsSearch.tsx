import { useState } from 'react';
import { pharmacyApi } from '../services/pharmacyApi';
import type { ProductSummary } from '../types/api';

interface ProductOptionsSearchProps {
  onResults: (products: ProductSummary[]) => void;
  onError: (message: string | null) => void;
}

export function ProductOptionsSearch({ onResults, onError }: ProductOptionsSearchProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  async function search() {
    const term = query.trim();
    if (loading || !term) return;
    setLoading(true);
    setStatus('');
    onError(null);
    try {
      const { data } = await pharmacyApi.searchProducts(term, 'partial');
      onResults(data.items);
      setStatus(data.items.length ? '' : 'No matching products.');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not search products.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="inline-fields">
      <label>
        Find a product
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void search();
            }
          }} />
      </label>
      <button type="button" className="btn" disabled={loading || !query.trim()} onClick={search}>
        {loading ? 'Searching…' : 'Search products'}
      </button>
      {status && <span role="status">{status}</span>}
    </div>
  );
}

export function mergeProductOptions(current: ProductSummary[], results: ProductSummary[]) {
  const matches = new Set(results.map((product) => product.id));
  return [...results, ...current.filter((product) => !matches.has(product.id))];
}

export function productOptionLabel(product: ProductSummary) {
  return [product.brandName, product.strength, product.dosageForm, product.packSize].filter(Boolean).join(' · ');
}
