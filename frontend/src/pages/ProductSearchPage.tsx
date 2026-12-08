import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import type { ProductSearchResponse, ProductSummary } from '../types/api';
import { formatEgp } from '../utils/formatters';

export function ProductSearchPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'exact' | 'barcode' | 'partial'>('exact');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<ProductSearchResponse | null>(null);
  const [catalogue, setCatalogue] = useState<ProductSummary[]>([]);
  const [benchmark, setBenchmark] = useState<Array<{
    inputOrder: string; datasetSize: number; treeHeight: number; isBalanced: boolean; averageComparisons: number; maxComparisons: number;
  }> | null>(null);

  useEffect(() => {
    pharmacyApi.listProducts().then((r) => setCatalogue(r.data)).catch(() => {});
  }, []);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await pharmacyApi.searchProducts(query.trim(), mode, category, true);
      setSearchResult(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  }

  async function runAvlDemo() {
    const res = await pharmacyApi.avlDemo(1000);
    setBenchmark(res.data.benchmarkRuns);
  }

  const displayed = searchResult ? searchResult.items : catalogue;

  return (
    <div>
      <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1>Product Search & Catalogue</h1>
        <div className="row-actions">
          <button type="button" className="btn" onClick={() => void runAvlDemo()}>
            Run AVL O(log n) Benchmark
          </button>
          {user?.role === 'Inventory' && (
            <Link to="/products/new" className="btn btn-primary">Add Product</Link>
          )}
        </div>
      </div>

      <form className="card" onSubmit={handleSearch} style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="search-q">Search query</label>
            <input
              id="search-q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. paracetamol 500, Panadol Extra 500 mg tablet, or barcode"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="search-mode">Search mode</label>
            <select id="search-mode" value={mode} onChange={(e) => setMode(e.target.value as 'exact' | 'barcode' | 'partial')}>
              <option value="exact">Exact Name / Alias (AVL Tree O(log n))</option>
              <option value="barcode">Barcode (SQL Unique Index)</option>
              <option value="partial">Partial Text (SQL Query)</option>
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="search-cat">Category</label>
            <select id="search-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              <option value="medicine">medicine</option>
              <option value="medical_supply">medical_supply</option>
              <option value="personal_care">personal_care</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {searchResult && searchResult.mode === 'exact' && (
        <div className="alert alert-info">
          AVL Exact Search — Comparisons: <strong>{searchResult.avlComparisons}</strong> | Tree Height: <strong>{searchResult.avlTreeHeight}</strong> | Indexed Keys: <strong>{searchResult.avlIndexedKeys}</strong>. Prices and availability are fetched live from SQL Server.
        </div>
      )}

      {searchResult && searchResult.mode === 'partial' && (
        <div className="alert alert-warning">
          Showing <strong>partial-text SQL matches</strong> (not an exact AVL match).
        </div>
      )}

      {benchmark && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3>AVL Tree Demonstration (Sorted vs. Reverse-Sorted vs. Randomized)</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Input Order</th><th>Dataset Size</th><th>Tree Height</th><th>Balanced?</th><th>Avg Comparisons</th><th>Max Comparisons</th>
                </tr>
              </thead>
              <tbody>
                {benchmark.map((r) => (
                  <tr key={r.inputOrder}>
                    <td><code>{r.inputOrder}</code></td>
                    <td>{r.datasetSize}</td>
                    <td>{r.treeHeight}</td>
                    <td>{r.isBalanced ? 'Yes' : 'No'}</td>
                    <td>{r.averageComparisons}</td>
                    <td>{r.maxComparisons}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        {displayed.length === 0 ? (
          <p>No matching products found. Try switching to Partial Text mode or adjusting filters.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code / Barcode</th>
                  <th>Brand & Generic</th>
                  <th>Strength / Form / Pack</th>
                  <th>Category / Class</th>
                  <th>Price</th>
                  <th>Saleable Stock</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.productCode}</code><br /><small>{p.barcode || 'No barcode'}</small></td>
                    <td><strong>{p.brandName}</strong><br /><small>{p.genericName || '—'}</small></td>
                    <td>{[p.strength, p.dosageForm, p.packSize].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{p.category}<br /><small>{p.prescriptionClass}</small></td>
                    <td>{formatEgp(p.salePrice)}</td>
                    <td>{p.saleableQuantity} {p.unitOfMeasure}</td>
                    <td><StatusBadge status={p.availability} /></td>
                    <td><Link to={`/products/${p.id}`}>View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
