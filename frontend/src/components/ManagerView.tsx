import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Product, ProductStatus, Role, User } from '../types';
import {
  formatDateTime,
  formatPrice,
  getAssetsByType,
  getLatestReview,
  getPendingReview,
  getSlaDeadline,
  isImageAsset,
} from '../utils';
import { ProcessBadge, STATUS_META } from './ProcessBadge';

interface ManagerViewProps {
  currentUser: User;
  products: Product[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type StatusFilter = 'all' | ProductStatus;

const ROLES: Role[] = ['Manager', 'Photographer', 'Graphics team', 'Webmaster'];

const FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Všechny' },
  { value: 'test', label: 'Test' },
  { value: 'waiting_for_assets', label: 'Podklady' },
  { value: 'ready_for_listing', label: 'K listingu' },
  { value: 'in_review', label: 'In Review' },
  { value: 'changes_requested', label: 'Úpravy' },
  { value: 'approved', label: 'Schváleno' },
  { value: 'published', label: 'Publikováno' },
  { value: 'canceled', label: 'Zamítnuto' },
];

interface ProductFormState {
  name: string;
  price: string;
  dimensions: string;
  description: string;
  size_chart: string;
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  name: '',
  price: '',
  dimensions: '',
  description: '',
  size_chart: '',
};

interface UserFormState {
  name: string;
  email: string;
  password: string;
  role: Role;
}

const EMPTY_USER_FORM: UserFormState = {
  name: '',
  email: '',
  password: '',
  role: 'Photographer',
};

export const ManagerView: React.FC<ManagerViewProps> = ({
  currentUser,
  products,
  onRefresh,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'products' | 'users'>('products');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Test notes per product
  const [testNotes, setTestNotes] = useState<Record<string, string>>({});

  // Product CRUD modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);

  // Review Page modal
  const [reviewModalProductId, setReviewModalProductId] = useState<string | null>(null);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Users CRUD state
  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userForm, setUserForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [savingUser, setSavingUser] = useState(false);

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      const list = await api.getUsers();
      setUsers(list);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nepodařilo se načíst uživatele', 'error');
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'users') {
      void loadUsers();
    }
  }, [activeTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProductModalOpen(false);
        setReviewModalProductId(null);
        setUserModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.dimensions || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [products, statusFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    for (const p of products) {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
    }
    return counts;
  }, [products]);

  const reviewProduct = useMemo(
    () => products.find((p) => p.id === reviewModalProductId) ?? null,
    [products, reviewModalProductId],
  );

  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingProduct(product);
    setProductForm({
      name: product.name ?? '',
      price: product.price !== null && product.price !== undefined ? String(product.price) : '',
      dimensions: product.dimensions ?? '',
      description: product.description ?? '',
      size_chart: product.size_chart ?? '',
    });
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) return;
    setSavingProduct(true);
    try {
      const parsedPrice =
        productForm.price.trim() === '' ? null : Number(productForm.price.replace(',', '.'));
      if (parsedPrice !== null && Number.isNaN(parsedPrice)) {
        onNotify('Cena musí být platné číslo.', 'error');
        setSavingProduct(false);
        return;
      }

      if (editingProduct) {
        await api.updateProduct(editingProduct.id, {
          name: productForm.name.trim(),
          price: parsedPrice,
          dimensions: productForm.dimensions.trim(),
          description: productForm.description.trim(),
          size_chart: productForm.size_chart.trim(),
        });
        onNotify('Produkt byl aktualizován.');
      } else {
        await api.createProduct({
          name: productForm.name.trim(),
          price: parsedPrice,
          dimensions: productForm.dimensions.trim(),
          description: productForm.description.trim(),
          size_chart: productForm.size_chart.trim(),
        });
        onNotify('Nový produkt byl vytvořen ve stavu Test.');
      }
      setProductModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Chyba při ukládání produktu', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!window.confirm(`Opravdu chcete smazat produkt „${product.name}“?`)) return;
    setBusyId(product.id);
    try {
      await api.deleteProduct(product.id);
      onNotify(`Produkt „${product.name}“ byl smazán.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nepodařilo se smazat produkt', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTestDecision = async (product: Product, approved: boolean) => {
    setBusyId(product.id);
    try {
      const note = testNotes[product.id] ?? '';
      await api.testProduct(product.id, approved, note);
      onNotify(
        approved
          ? `Test produktu „${product.name}“ schválen. Úkoly odeslány týmu.`
          : `Produkt „${product.name}“ byl zamítnut (canceled).`,
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Chyba při vyhodnocení testu', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulate24h = async (product: Product) => {
    const pending = getPendingReview(product) ?? getLatestReview(product);
    if (!pending) {
      onNotify('Produkt nemá záznam review pro simulaci 24h SLA.', 'error');
      return;
    }
    setBusyId(product.id);
    try {
      await api.simulate24hReminder(pending.id);
      onNotify(`Simulováno +24h pro „${product.name}“. Byla odeslána automatická upomínka.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Simulace +24h selhala', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openReviewModal = (product: Product) => {
    setReviewModalProductId(product.id);
    setFeedbackComment('');
    setReviewError(null);
  };

  const handleReviewDecision = async (decision: 'approved' | 'changes_requested') => {
    if (!reviewProduct) return;
    if (decision === 'changes_requested' && !feedbackComment.trim()) {
      setReviewError('Pro vrácení k úpravám (Request changes) je nutné vyplnit komentář pro Webmastera.');
      return;
    }
    setReviewError(null);
    setBusyId(reviewProduct.id);
    try {
      await api.reviewProduct(reviewProduct.id, decision, feedbackComment.trim());
      onNotify(
        decision === 'approved'
          ? `Produkt „${reviewProduct.name}“ byl schválen (Send approval).`
          : `Produkt „${reviewProduct.name}“ byl vrácen k úpravám (Request changes).`,
      );
      setReviewModalProductId(null);
      await onRefresh();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Chyba při ukládání review');
    } finally {
      setBusyId(null);
    }
  };

  // User management handlers
  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm(EMPTY_USER_FORM);
    setUserModalOpen(true);
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setUserForm({
      name: u.name,
      email: u.email,
      password: '',
      role: u.role,
    });
    setUserModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUser) {
        const payload: Partial<UserFormState> = {
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          role: userForm.role,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password.trim();
        }
        await api.updateUser(editingUser.id, payload);
        onNotify(`Uživatel ${userForm.name} byl upraven.`);
      } else {
        await api.createUser({
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          password: userForm.password.trim() || '1234',
          role: userForm.role,
        });
        onNotify(`Uživatel ${userForm.name} byl přidán.`);
      }
      setUserModalOpen(false);
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Chyba při ukládání uživatele', 'error');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUser = async (u: User) => {
    if (u.id === currentUser.id) {
      onNotify('Nelze smazat právě přihlášený účet.', 'error');
      return;
    }
    if (!window.confirm(`Opravdu chcete smazat uživatele „${u.name}“ (${u.role})?`)) return;
    try {
      await api.deleteUser(u.id);
      onNotify(`Uživatel ${u.name} byl smazán.`);
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nepodařilo se smazat uživatele', 'error');
    }
  };

  return (
    <section className="role-view">
      <div className="view-header">
        <div>
          <h1>Manager Dashboard</h1>
          <p className="muted-text">
            Kompletní řízení procesu: založení a test produktů, finální schválení listingu a správa
            týmu.
          </p>
        </div>

        <div className="view-header-actions">
          <div className="segmented-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'products'}
              className={`tab-btn ${activeTab === 'products' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              Produkty ({products.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'users'}
              className={`tab-btn ${activeTab === 'users' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('users')}
            >
              Správa uživatelů
            </button>
          </div>

          {activeTab === 'products' ? (
            <button type="button" className="btn btn-primary" onClick={openCreateProduct}>
              + Nový produkt
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={openCreateUser}>
              + Přidat uživatele
            </button>
          )}
        </div>
      </div>

      {activeTab === 'products' ? (
        <>
          <div className="toolbar-card">
            <div className="filter-pills" role="group" aria-label="Filtr podle stavu">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-pill ${statusFilter === opt.value ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter(opt.value)}
                >
                  <span>{opt.label}</span>
                  <span className="pill-count">{statusCounts[opt.value] ?? 0}</span>
                </button>
              ))}
            </div>
            <div className="search-wrap">
              <input
                type="search"
                className="search-input"
                placeholder="Hledat produkt podle názvu, rozměrů…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="empty-state">
              <h3>Žádné produkty neodpovídají filtru</h3>
              <p className="muted-text">
                Vytvořte nový produkt nebo změňte vybraný stav ve filtru.
              </p>
            </div>
          ) : (
            <div className="cards-grid">
              {filteredProducts.map((product) => {
                const pendingReview = getPendingReview(product);
                const latestReview = getLatestReview(product);
                const photos = getAssetsByType(product, 'photo');
                const isBusy = busyId === product.id;

                return (
                  <article key={product.id} className="product-card">
                    <div className="product-card-top">
                      <div>
                        <h3 className="product-title">{product.name}</h3>
                        <div className="product-meta-row">
                          <span>Cena: <strong>{formatPrice(product.price)}</strong></span>
                          <span>•</span>
                          <span>Rozměry: {product.dimensions || 'neuvedeny'}</span>
                          <span>•</span>
                          <span>Vytvořeno: {formatDateTime(product.created_at)}</span>
                        </div>
                      </div>
                      <div className="card-crud-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEditProduct(product)}
                        >
                          Upravit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          disabled={isBusy}
                          onClick={() => handleDeleteProduct(product)}
                        >
                          Smazat
                        </button>
                      </div>
                    </div>

                    <ProcessBadge status={product.status} />

                    {product.description && (
                      <p className="product-desc-preview">{product.description}</p>
                    )}

                    {/* TEST PHASE */}
                    {product.status === 'test' && (
                      <div className="workflow-action-panel panel-amber">
                        <div className="panel-title">Krok TO-BE: Test product</div>
                        <p className="panel-help">
                          Ověřte kvalitu a specifikaci vzorku. Po schválení se automaticky zadají
                          úkoly pro Photographer a Graphics team.
                        </p>
                        <div className="form-group">
                          <label htmlFor={`test-note-${product.id}`}>Poznámka k testu (volitelná)</label>
                          <input
                            id={`test-note-${product.id}`}
                            type="text"
                            placeholder="Např. Materiál i švy v pořádku, připraveno na focení…"
                            value={testNotes[product.id] ?? product.test_note ?? ''}
                            onChange={(e) =>
                              setTestNotes((prev) => ({ ...prev, [product.id]: e.target.value }))
                            }
                          />
                        </div>
                        <div className="btn-row">
                          <button
                            type="button"
                            className="btn btn-success"
                            disabled={isBusy}
                            onClick={() => handleTestDecision(product, true)}
                          >
                            Schválit test (test approved)
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger"
                            disabled={isBusy}
                            onClick={() => handleTestDecision(product, false)}
                          >
                            Zamítnout test (cancel product)
                          </button>
                        </div>
                      </div>
                    )}

                    {/* CANCELED INFO */}
                    {product.status === 'canceled' && product.test_note && (
                      <div className="alert-box alert-danger">
                        <strong>Důvod zamítnutí:</strong> {product.test_note}
                      </div>
                    )}

                    {/* IN REVIEW PHASE */}
                    {product.status === 'in_review' && (
                      <div className="workflow-action-panel panel-violet">
                        <div className="panel-title">Krok TO-BE: Review page & 24h SLA</div>
                        {pendingReview ? (
                          <div className="sla-box">
                            <div>
                              <strong>Vyžádáno:</strong> {formatDateTime(pendingReview.requested_at)}
                            </div>
                            <div>
                              <strong>24h SLA lhůta do:</strong>{' '}
                              {formatDateTime(getSlaDeadline(pendingReview.requested_at).toISOString())}
                            </div>
                            <div>
                              <strong>Stav upomínky:</strong>{' '}
                              {pendingReview.reminder_sent ? (
                                <span className="pill-tag tag-orange">
                                  Automatic reminder odeslán
                                </span>
                              ) : (
                                <span className="pill-tag tag-gray">Čeká v limitu 24h</span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="muted-text">Produkt čeká na posouzení Manažerem.</p>
                        )}
                        <div className="btn-row">
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => openReviewModal(product)}
                          >
                            Review page ({photos.length} fotek)
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={isBusy}
                            onClick={() => handleSimulate24h(product)}
                          >
                            Simulovat +24h (Automatic reminder)
                          </button>
                        </div>
                      </div>
                    )}

                    {/* CHANGES REQUESTED SUMMARY */}
                    {product.status === 'changes_requested' && latestReview?.feedback_comment && (
                      <div className="alert-box alert-warning">
                        <strong>Poslední připomínka pro Webmastera:</strong>{' '}
                        {latestReview.feedback_comment}
                      </div>
                    )}

                    {/* PUBLISHED INFO */}
                    {product.status === 'published' && product.shopify_url && (
                      <div className="alert-box alert-success">
                        <strong>Publikováno na Shopify:</strong>{' '}
                        <span className="mono-text">{product.shopify_url}</span>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="table-card">
          <div className="table-card-header">
            <div>
              <h2>Správa uživatelů a rolí</h2>
              <p className="muted-text">
                Přidávejte členy týmu nebo upravujte jejich role v TO-BE procesu.
              </p>
            </div>
            <span className="muted-text">Celkem: {users.length}</span>
          </div>

          {loadingUsers ? (
            <div className="loading-inline">Načítám uživatele…</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Jméno</th>
                    <th>E-mail</th>
                    <th>Role</th>
                    <th className="text-right">Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.name}</strong>
                        {u.id === currentUser.id && (
                          <span className="pill-tag tag-blue ml-xs">Vy</span>
                        )}
                      </td>
                      <td className="mono-text">{u.email}</td>
                      <td>
                        <span className="status-badge badge-slate">{u.role}</span>
                      </td>
                      <td className="text-right">
                        <div className="btn-row-end">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openEditUser(u)}
                          >
                            Upravit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            disabled={u.id === currentUser.id}
                            onClick={() => handleDeleteUser(u)}
                          >
                            Smazat
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PRODUCT CREATE/EDIT MODAL */}
      {productModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProductModalOpen(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="product-modal-title">
                {editingProduct ? `Upravit produkt: ${editingProduct.name}` : 'Nový produkt'}
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Zavřít"
                onClick={() => setProductModalOpen(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="stack-form">
              <div className="form-group">
                <label htmlFor="prod-name">Název produktu *</label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="Např. Lněné sako Milano Beige"
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label htmlFor="prod-price">Orientační cena (Kč)</label>
                  <input
                    id="prod-price"
                    type="number"
                    min="0"
                    step="1"
                    value={productForm.price}
                    onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                    placeholder="2490"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prod-dimensions">Rozměry / velikosti</label>
                  <input
                    id="prod-dimensions"
                    type="text"
                    value={productForm.dimensions}
                    onChange={(e) =>
                      setProductForm({ ...productForm, dimensions: e.target.value })
                    }
                    placeholder="XS–XL, délka 72 cm"
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="prod-desc">Předběžný popis</label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm({ ...productForm, description: e.target.value })
                  }
                  placeholder="Základní poznámka ke střihu, materiálu a kolekci…"
                />
              </div>

              <div className="form-group">
                <label htmlFor="prod-sizechart">Size chart (textová tabulka)</label>
                <textarea
                  id="prod-sizechart"
                  rows={3}
                  value={productForm.size_chart}
                  onChange={(e) =>
                    setProductForm({ ...productForm, size_chart: e.target.value })
                  }
                  placeholder="S: hrudník 92 cm | M: hrudník 98 cm | L: hrudník 104 cm"
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setProductModalOpen(false)}
                >
                  Zrušit
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingProduct}>
                  {savingProduct
                    ? 'Ukládám…'
                    : editingProduct
                      ? 'Uložit změny'
                      : 'Vytvořit produkt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REVIEW PAGE MODAL */}
      {reviewProduct && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReviewModalProductId(null);
          }}
        >
          <div className="modal-card modal-lg">
            <div className="modal-header">
              <div>
                <h2 id="review-modal-title">Review page: {reviewProduct.name}</h2>
                <span className="status-badge badge-violet">
                  {STATUS_META[reviewProduct.status].label}
                </span>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Zavřít"
                onClick={() => setReviewModalProductId(null)}
              >
                ×
              </button>
            </div>

            <div className="review-preview-grid">
              <div className="review-media-col">
                <h3>Fotografie z Google Drive</h3>
                {getAssetsByType(reviewProduct, 'photo').length === 0 ? (
                  <div className="muted-box">Žádné nahrané fotografie.</div>
                ) : (
                  <div className="asset-thumb-grid">
                    {getAssetsByType(reviewProduct, 'photo').map((asset) => (
                      <div key={asset.id} className="asset-thumb-card">
                        {isImageAsset(asset) ? (
                          <img src={asset.file_url} alt={asset.file_name} />
                        ) : (
                          <div className="file-placeholder">{asset.file_name}</div>
                        )}
                        <div className="asset-thumb-caption">
                          <span className="truncate-text">{asset.file_name}</span>
                          <a
                            href={asset.drive_url}
                            target="_blank"
                            rel="noreferrer"
                            className="drive-link"
                          >
                            Google Drive ↗
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(getAssetsByType(reviewProduct, 'sizechart').length > 0 ||
                  getAssetsByType(reviewProduct, 'graphics').length > 0) && (
                  <div className="mt-md">
                    <h3>Nahraný Size Chart / Grafika (Google Drive)</h3>
                    <div className="asset-thumb-grid">
                      {getAssetsByType(reviewProduct, 'sizechart')
                        .concat(getAssetsByType(reviewProduct, 'graphics'))
                        .map((asset) => (
                          <div key={asset.id} className="asset-thumb-card">
                            {isImageAsset(asset) ? (
                              <img src={asset.file_url} alt={asset.file_name} />
                            ) : (
                              <div className="file-placeholder">{asset.file_name}</div>
                            )}
                            <div className="asset-thumb-caption">
                              <span className="truncate-text">{asset.file_name}</span>
                              <a
                                href={asset.drive_url}
                                target="_blank"
                                rel="noreferrer"
                                className="drive-link"
                              >
                                Google Drive ↗
                              </a>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="review-info-col">
                <div className="review-detail-block">
                  <div className="detail-label">Finální cena</div>
                  <div className="review-price">{formatPrice(reviewProduct.price)}</div>
                </div>

                <div className="review-detail-block">
                  <div className="detail-label">Rozměry</div>
                  <div>{reviewProduct.dimensions || 'Neuvedeno'}</div>
                </div>

                <div className="review-detail-block">
                  <div className="detail-label">Popis produktu (Brand guidelines)</div>
                  <div className="pre-wrap-box">
                    {reviewProduct.description || 'Popis nebyl vyplněn.'}
                  </div>
                </div>

                <div className="review-detail-block">
                  <div className="detail-label">Size chart</div>
                  <pre className="sizechart-pre">
                    {reviewProduct.size_chart || 'Velikostní tabulka není vyplněna.'}
                  </pre>
                </div>
              </div>
            </div>

            <div className="review-decision-box">
              {reviewError && (
                <div className="alert-box alert-danger" role="alert">
                  {reviewError}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="review-feedback">
                  Komentář / požadavek na úpravy (povinný při „Request changes“)
                </label>
                <textarea
                  id="review-feedback"
                  rows={3}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Např. Doplnit složení materiálu do popisu a upravit cenu na 2 690 Kč."
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReviewModalProductId(null)}
                >
                  Zavřít
                </button>
                <button
                  type="button"
                  className="btn btn-warning"
                  disabled={busyId === reviewProduct.id}
                  onClick={() => handleReviewDecision('changes_requested')}
                >
                  Request changes
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={busyId === reviewProduct.id}
                  onClick={() => handleReviewDecision('approved')}
                >
                  Send approval
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USER CREATE/EDIT MODAL */}
      {userModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setUserModalOpen(false);
          }}
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="user-modal-title">
                {editingUser ? `Upravit uživatele: ${editingUser.name}` : 'Přidat uživatele'}
              </h2>
              <button
                type="button"
                className="modal-close"
                aria-label="Zavřít"
                onClick={() => setUserModalOpen(false)}
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="stack-form">
              <div className="form-group">
                <label htmlFor="user-name">Jméno *</label>
                <input
                  id="user-name"
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  placeholder="Např. Jana Nováková"
                />
              </div>
              <div className="form-group">
                <label htmlFor="user-email">E-mail *</label>
                <input
                  id="user-email"
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  placeholder="jana@fashion.cz"
                />
              </div>
              <div className="form-group">
                <label htmlFor="user-role">Role *</label>
                <select
                  id="user-role"
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value as Role })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="user-password">
                  {editingUser ? 'Nové heslo (nechte prázdné pro zachování)' : 'Heslo *'}
                </label>
                <input
                  id="user-password"
                  type="password"
                  required={!editingUser}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder={editingUser ? '••••' : '1234'}
                />
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setUserModalOpen(false)}
                >
                  Zrušit
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingUser}>
                  {savingUser ? 'Ukládám…' : editingUser ? 'Uložit změny' : 'Vytvořit uživatele'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
