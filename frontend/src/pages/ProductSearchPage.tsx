import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PromptDialog } from '../components/Modal';
import { EmptyState, LoadingSkeleton, PageHeader, SectionCard, StatCard } from '../components/PageUI';
import { productOptionLabel } from '../components/ProductOptionsSearch';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { pharmacyApi } from '../services/pharmacyApi';
import pageStyles from '../styles/PageUI.module.css';
import type { ProductSearchResponse, ProductSummary } from '../types/api';
import { formatEgp } from '../utils/formatters';

export function ProductSearchPage() {
  const { user } = useAuth();
  const canQuarantine = user?.role === 'Admin';
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'exact' | 'barcode' | 'partial'>('exact');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quarantineTarget, setQuarantineTarget] = useState<ProductSummary | null>(null);
  const [quarantining, setQuarantining] = useState(false);
  const [quarantineMessage, setQuarantineMessage] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<ProductSearchResponse | null>(null);
  const [medicineTotal, setMedicineTotal] = useState<number | null>(null);
  const [catalogue, setCatalogue] = useState<ProductSummary[]>([]);
  const [cataloguePage, setCataloguePage] = useState(1);
  const [cataloguePages, setCataloguePages] = useState(1);
  const [catalogueTotal, setCatalogueTotal] = useState(0);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [catalogueRetry, setCatalogueRetry] = useState(0);
  const [benchmark, setBenchmark] = useState<Array<{
    inputOrder: string; datasetSize: number; treeHeight: number; isBalanced: boolean; averageComparisons: number; maxComparisons: number;
  }> | null>(null);

  useEffect(() => {
    let active = true;
    setCatalogueLoading(true);
    setCatalogueError(null);
    pharmacyApi.listProducts(category, cataloguePage)
      .then(({ data, meta }) => {
        if (!active) return;
        const lastPage = meta ? Math.max(1, Math.ceil(meta.totalItems / meta.pageSize)) : 1;
        setCataloguePages(lastPage);
        setCatalogueTotal(meta?.totalItems ?? data.length);
        if (cataloguePage > lastPage) {
          setCataloguePage(lastPage);
          return;
        }
        setCatalogue(data);
        setCatalogueLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCatalogueError(err instanceof Error ? err.message : 'Could not load the catalogue.');
        setCatalogueLoading(false);
      });
    return () => { active = false; };
  }, [category, cataloguePage, catalogueRetry]);

  useEffect(() => {
    if (searchResult?.mode !== 'exact') return;

    let active = true;
    setMedicineTotal(null);
    pharmacyApi.listProducts('medicine', 1, 1)
      .then(({ meta }) => {
        if (active) setMedicineTotal(meta?.totalItems ?? null);
      })
      .catch(() => {
        if (active) setMedicineTotal(null);
      });
    return () => { active = false; };
  }, [searchResult]);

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

  async function confirmQuarantine(reason: string) {
    if (!canQuarantine || !quarantineTarget || quarantining) return;
    setQuarantineTarget(null);
    setQuarantining(true);
    setQuarantineMessage(null);
    setError(null);
    try {
      const { data } = await pharmacyApi.quarantineProductStock(quarantineTarget.id, reason);
      const updateStock = (product: ProductSummary) => product.id === data.id
        ? { ...product, saleableQuantity: data.saleableQuantity, availability: data.availability }
        : product;
      setCatalogue((current) => current.map(updateStock));
      setSearchResult((current) => current && { ...current, items: current.items.map(updateStock) });
      setQuarantineMessage(`Stock for ${productOptionLabel(data)} is on hold.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not quarantine medicine stock.');
    } finally {
      setQuarantining(false);
    }
  }

  const displayed = searchResult ? searchResult.items : catalogue;
  const inStockCount = displayed.filter((p) => p.availability === 'in_stock').length;
  const pageNumbers = [...new Set([1, cataloguePage - 1, cataloguePage, cataloguePage + 1, cataloguePages])]
    .filter((page) => page >= 1 && page <= cataloguePages)
    .sort((a, b) => a - b);

  return (
    <div className={pageStyles.page}>
      <PageHeader
        eyebrow="Catalogue & AVL Index"
        title="Product Search & Catalogue"
        subtitle="Find products by name, alias, barcode, or partial text."
        actions={
          <>
            <button type="button" className="btn" onClick={() => void runAvlDemo()}>
              Run AVL O(log n) Benchmark
            </button>
            {user?.role === 'Pharmacist' && (
              <Link to="/products/new" className="btn btn-primary">Add Product</Link>
            )}
          </>
        }
      />

      <form className={pageStyles.filterBar} onSubmit={handleSearch}>
        <div className="search-filters" style={{ width: '100%' }}>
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
              <option value="exact">Name or Alias (AVL Tree)</option>
              <option value="barcode">Barcode (SQL Unique Index)</option>
              <option value="partial">Partial Text (SQL Query)</option>
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="search-cat">Category</label>
            <select id="search-cat" value={category} onChange={(e) => {
              setCategory(e.target.value);
              setCataloguePage(1);
            }}>
              <option value="">All categories</option>
              <option value="medicine">medicine</option>
              <option value="medical_supply">medical_supply</option>
              <option value="personal_care">personal_care</option>
            </select>
          </div>
          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Searching...' : 'Search'}
            </button>
            {searchResult && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSearchResult(null);
                  setQuery('');
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </form>

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
      {quarantineMessage && <div className="alert alert-success" role="status">{quarantineMessage}</div>}

      {searchResult && searchResult.mode === 'exact' && (
        <section className={pageStyles.kpiGrid} aria-label="AVL search metrics">
          <StatCard label="Search Mode" value="AVL" hint="In-memory name and alias index" tone="info" />
          <StatCard label={searchResult.avlPrefixChecks == null ? 'AVL Comparisons' : 'AVL Lookup Comparisons'}
            value={searchResult.avlComparisons ?? 0}
            hint={searchResult.avlPrefixChecks == null ? 'Key comparisons made' : `Prefix checks after lookup: ${searchResult.avlPrefixChecks}`}
            tone="primary" />
          <StatCard label="Tree Height" value={searchResult.avlTreeHeight ?? 0} hint="Balanced AVL depth" tone="success" />
          <StatCard label="Total Medicines" value={medicineTotal?.toLocaleString() ?? '—'} hint="Active medicines in the catalogue" tone="neutral" />
        </section>
      )}

      {searchResult?.items[0]?.searchMatchType === 'successor' && (
        <div className="alert alert-warning" style={{ marginBottom: 0 }}>
          Showing the next alphabetical match.
        </div>
      )}

      {searchResult && searchResult.mode === 'partial' && (
        <div className="alert alert-warning" style={{ marginBottom: 0 }}>
          Showing <strong>partial-text SQL matches</strong> (not an exact AVL match).
        </div>
      )}

      {benchmark && (
        <SectionCard
          title="AVL Tree Demonstration (Sorted vs. Reverse-Sorted vs. Randomized)"
          count={benchmark.length}
          actions={
            <button type="button" className="btn" onClick={() => setBenchmark(null)}>
              Hide Benchmark
            </button>
          }
        >
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Input Order</th>
                  <th>Dataset Size</th>
                  <th>Tree Height</th>
                  <th>Balanced?</th>
                  <th>Avg Comparisons</th>
                  <th>Max Comparisons</th>
                </tr>
              </thead>
              <tbody>
                {benchmark.map((r) => (
                  <tr key={r.inputOrder}>
                    <td><code>{r.inputOrder}</code></td>
                    <td>{r.datasetSize}</td>
                    <td>{r.treeHeight}</td>
                    <td><StatusBadge status={r.isBalanced ? 'available' : 'expired'} /></td>
                    <td>{r.averageComparisons}</td>
                    <td>{r.maxComparisons}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SectionCard
        title={searchResult ? 'Search Results' : 'Active Catalogue'}
        count={searchResult ? displayed.length : catalogueTotal}
        countTone={inStockCount > 0 ? 'ok' : undefined}
      >
        {!searchResult && catalogueLoading ? (
          <LoadingSkeleton cards={0} />
        ) : !searchResult && catalogueError ? (
          <div className="row-actions">
            <div className="alert alert-error" role="alert">{catalogueError}</div>
            <button type="button" className="btn" onClick={() => setCatalogueRetry((value) => value + 1)}>Retry</button>
          </div>
        ) : displayed.length === 0 ? (
          <EmptyState
            symbol="⌕"
            title="No matching products found"
            body="Try switching to Partial Text mode or adjusting the category filter."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code / Barcode</th>
                  <th>Brand &amp; Generic</th>
                  <th>Strength / Form / Pack</th>
                  <th>Category / Class</th>
                  <th style={{ textAlign: 'right' }}>Price</th>
                  <th style={{ textAlign: 'right' }}>Saleable Stock</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.productCode}</code><br /><small>{p.barcode || 'No barcode'}</small></td>
                    <td><strong>{p.brandName}</strong><br /><small>{p.genericName || '—'}</small></td>
                    <td>{[p.strength, p.dosageForm, p.packSize].filter(Boolean).join(' · ') || '—'}</td>
                    <td>{p.category}<br /><small>{p.prescriptionClass}</small></td>
                    <td style={{ textAlign: 'right' }}><strong>{formatEgp(p.salePrice)}</strong></td>
                    <td style={{ textAlign: 'right' }}>{p.saleableQuantity} {p.unitOfMeasure}</td>
                    <td><StatusBadge status={p.availability} /></td>
                    <td>
                      <div className="table-actions">
                        <Link to={`/products/${p.id}`} className="btn">View</Link>
                        {canQuarantine && p.category === 'medicine' && p.availability === 'in_stock' && (
                          <button type="button" className="btn btn-danger" disabled={quarantining}
                            onClick={() => setQuarantineTarget(p)}>Quarantine Stock</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!searchResult && cataloguePages > 1 && (
          <nav className="row-actions" aria-label="Catalogue pagination">
            <button type="button" className="btn" aria-label="Previous page"
              disabled={catalogueLoading || cataloguePage === 1} onClick={() => setCataloguePage(cataloguePage - 1)}>‹</button>
            {pageNumbers.map((page, index) => (
              <React.Fragment key={page}>
                {index > 0 && page > pageNumbers[index - 1] + 1 && <span aria-hidden="true">…</span>}
                <button type="button" className={page === cataloguePage ? 'btn btn-primary' : 'btn'}
                  aria-label={`Page ${page}`} aria-current={page === cataloguePage ? 'page' : undefined}
                  disabled={catalogueLoading || page === cataloguePage}
                  onClick={() => setCataloguePage(page)}>{page}</button>
              </React.Fragment>
            ))}
            <button type="button" className="btn" aria-label="Next page"
              disabled={catalogueLoading || cataloguePage >= cataloguePages} onClick={() => setCataloguePage(cataloguePage + 1)}>›</button>
          </nav>
        )}
      </SectionCard>
      <PromptDialog
        open={canQuarantine && quarantineTarget !== null}
        title="Quarantine Medicine Stock"
        subtitle={quarantineTarget ? `This will block all currently saleable batches of ${productOptionLabel(quarantineTarget)} from checkout and dispensing.` : undefined}
        label="Quarantine reason"
        multiline
        tone="danger"
        confirmLabel="Quarantine Stock"
        onCancel={() => setQuarantineTarget(null)}
        onConfirm={(reason) => void confirmQuarantine(reason)}
      />
    </div>
  );
}
