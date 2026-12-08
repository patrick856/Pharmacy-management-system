import { useEffect, useState } from 'react';
import { pharmacyApi } from '../services/pharmacyApi';
import type { ProductSummary } from '../types/api';
import styles from './ProductOptionsSearch.module.css';

interface ProductOptionsSearchProps {
  selectedLabel: string;
  onSelect: (product: ProductSummary | null) => void;
}

export function ProductOptionsSearch({ selectedLabel, onSelect }: ProductOptionsSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProductSummary[]>([]);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const term = query.trim();
    if (!term || selectedLabel) return;

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await pharmacyApi.searchProducts(term, 'partial', '', true, 10);
        if (!active) return;
        setResults(data.items);
        setStatus(data.items.length ? '' : 'No matching products.');
      } catch (error) {
        if (active) setStatus(error instanceof Error ? error.message : 'Could not search products.');
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, selectedLabel]);

  return (
    <div className={styles.picker}>
      <label>
        Find a product
        <input
          type="search"
          placeholder="Search by product name"
          value={selectedLabel || query}
          onChange={(event) => {
            const value = event.target.value;
            if (selectedLabel) onSelect(null);
            setQuery(value);
            setResults([]);
            setStatus(value.trim() ? 'Searching products…' : '');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </label>
      {status && <small role="status">{status}</small>}
      {results.length > 0 && (
        <ul className={styles.results} aria-label="Matching products">
          {results.map((product) => (
            <li key={product.id}>
              <button type="button" onClick={() => {
                setQuery('');
                setResults([]);
                setStatus('');
                onSelect(product);
              }}>
                {productOptionLabel(product)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function productOptionLabel(product: ProductSummary) {
  return [product.brandName, product.strength, product.dosageForm, product.packSize].filter(Boolean).join(' · ');
}
