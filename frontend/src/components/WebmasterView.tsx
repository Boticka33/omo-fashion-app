import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Product, ProductStatus } from '../types';
import {
  formatDateTime,
  formatPrice,
  getAssetsByType,
  getLatestReview,
  getTask,
  isImageAsset,
} from '../utils';
import { ProcessBadge } from './ProcessBadge';

interface WebmasterViewProps {
  products: Product[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PRIORITY_ORDER: Record<ProductStatus, number> = {
  changes_requested: 0,
  ready_for_listing: 1,
  approved: 2,
  waiting_for_assets: 3,
  in_review: 4,
  published: 5,
  test: 6,
  canceled: 7,
};

interface ListingDraft {
  price: string;
  description: string;
  size_chart_text: string;
}

export const WebmasterView: React.FC<WebmasterViewProps> = ({
  products,
  onRefresh,
  onNotify,
}) => {
  const [drafts, setDrafts] = useState<Record<string, ListingDraft>>({});
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [shopifyModalProductId, setShopifyModalProductId] = useState<string | null>(null);
  const [selectedPreviewImg, setSelectedPreviewImg] = useState<string | null>(null);

  const webmasterProducts = useMemo(() => {
    return products
      .filter((p) => p.status !== 'test' && p.status !== 'canceled')
      .sort((a, b) => (PRIORITY_ORDER[a.status] ?? 99) - (PRIORITY_ORDER[b.status] ?? 99));
  }, [products]);

  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of webmasterProducts) {
        const isEditable = p.status === 'ready_for_listing' || p.status === 'changes_requested';
        if (!isEditable || !next[p.id]) {
          next[p.id] = {
            price: p.price !== null && p.price !== undefined ? String(p.price) : '',
            description: p.description ?? '',
            size_chart_text: p.size_chart ?? '',
          };
        }
      }
      return next;
    });
  }, [webmasterProducts]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShopifyModalProductId(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const shopifyProduct = useMemo(
    () => products.find((p) => p.id === shopifyModalProductId) ?? null,
    [products, shopifyModalProductId],
  );

  const updateDraft = (productId: string, patch: Partial<ListingDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [productId]: {
        price: prev[productId]?.price ?? '',
        description: prev[productId]?.description ?? '',
        size_chart_text: prev[productId]?.size_chart_text ?? '',
        ...patch,
      },
    }));
  };

  const handleSubmitListing = async (e: React.FormEvent, product: Product) => {
    e.preventDefault();
    const draft = drafts[product.id] ?? {
      price: product.price ? String(product.price) : '',
      description: product.description ?? '',
      size_chart_text: product.size_chart ?? '',
    };

    const parsedPrice = Number(draft.price.replace(',', '.'));
    if (!draft.price.trim() || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      onNotify('Zadejte platnou prodejní cenu vyšší než 0.', 'error');
      return;
    }

    setBusyProductId(product.id);
    try {
      await api.submitListing(product.id, {
        price: parsedPrice,
        description: draft.description.trim(),
        size_chart_text: draft.size_chart_text.trim(),
      });
      onNotify(
        `Listing pro „${product.name}“ odeslán ke schválení (Send review request).`,
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Odeslání listingu selhalo', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  const handlePublishShopify = async (product: Product) => {
    setBusyProductId(product.id);
    try {
      await api.publishProduct(product.id);
      onNotify(`Produkt „${product.name}“ byl úspěšně publikován na Shopify!`);
      await onRefresh();
      setSelectedPreviewImg(null);
      setShopifyModalProductId(product.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Publikace na Shopify selhala', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <section className="role-view">
      <div className="view-header">
        <div>
          <h1>Webmaster Workspace</h1>
          <p className="muted-text">
            Sledujte alerty z přípravy podkladů, pracujte se soubory přímo z Google Drive bez
            stahování a publikujte schválené produkty na Shopify.
          </p>
        </div>
        <div className="drive-connection-pill">
          <span className="dot-online" aria-hidden="true" />
          Sync files directly from connected storage aktivní
        </div>
      </div>

      {webmasterProducts.length === 0 ? (
        <div className="empty-state">
          <h3>Žádné produkty připravené pro Webmastera</h3>
          <p className="muted-text">
            Jakmile Manager schválí test produktu, zobrazí se zde průběh přípravy fotek a grafiky.
          </p>
        </div>
      ) : (
        <div className="cards-grid">
          {webmasterProducts.map((product) => {
            const photoTask = getTask(product, 'photos');
            const graphicsTask = getTask(product, 'graphics');
            const photoReady = Boolean(photoTask?.is_done);
            const assetsReady = Boolean(graphicsTask?.is_done);
            const allAssets = product.assets ?? [];
            const latestReview = getLatestReview(product);
            const hasChangesFeedback =
              product.status === 'changes_requested' && Boolean(latestReview?.feedback_comment);
            const isEditable =
              product.status === 'ready_for_listing' || product.status === 'changes_requested';
            const isBusy = busyProductId === product.id;

            const draft = drafts[product.id] ?? {
              price: product.price !== null && product.price !== undefined ? String(product.price) : '',
              description: product.description ?? '',
              size_chart_text: product.size_chart ?? '',
            };

            return (
              <article key={product.id} className="product-card">
                <div className="product-card-top">
                  <div>
                    <h3 className="product-title">{product.name}</h3>
                    <div className="product-meta-row">
                      <span>Cena: <strong>{formatPrice(product.price)}</strong></span>
                      <span>•</span>
                      <span>Rozměry: {product.dimensions || 'neuvedeny'}</span>
                    </div>
                  </div>
                </div>

                <ProcessBadge status={product.status} />

                {/* ALERTS & SYNC INDICATORS */}
                <div className="alerts-sync-strip">
                  <div className={`signal-pill ${photoReady ? 'signal-ready' : 'signal-waiting'}`}>
                    <span className="signal-dot" aria-hidden="true" />
                    alert: photo ready {photoReady ? '✓' : '(čeká)'}
                  </div>
                  <div className={`signal-pill ${assetsReady ? 'signal-ready' : 'signal-waiting'}`}>
                    <span className="signal-dot" aria-hidden="true" />
                    alert: assets ready {assetsReady ? '✓' : '(čeká)'}
                  </div>
                  <div
                    className={`signal-pill ${
                      product.assets_synced ? 'signal-synced' : 'signal-waiting'
                    }`}
                  >
                    <span className="signal-dot" aria-hidden="true" />
                    Sync files directly from connected storage:{' '}
                    {product.assets_synced ? 'Synchronizováno ✓' : 'Čeká na dokončení obou alertů'}
                  </div>
                </div>

                {/* SYNCHRONIZED GALLERY DIRECTLY IN CARD */}
                <div className="sync-gallery-box">
                  <div className="sync-gallery-header">
                    <strong>Synchronizované podklady z Google Drive ({allAssets.length})</strong>
                    <span className="muted-text">
                      Přímý náhled ze sdíleného úložiště (bez stahování na PC)
                    </span>
                  </div>
                  {allAssets.length === 0 ? (
                    <div className="muted-box mt-xs">
                      Zatím nebyly nahrány žádné soubory od Photographer / Graphics team.
                    </div>
                  ) : (
                    <div className="asset-thumb-grid mt-xs">
                      {allAssets.map((asset) => (
                        <div key={asset.id} className="asset-thumb-card">
                          {isImageAsset(asset) ? (
                            <img src={asset.file_url} alt={asset.file_name} />
                          ) : (
                            <div className="file-placeholder">{asset.file_name}</div>
                          )}
                          <div className="asset-thumb-caption">
                            <span className="asset-type-tag">{asset.type}</span>
                            <a
                              href={asset.drive_url}
                              target="_blank"
                              rel="noreferrer"
                              className="drive-link"
                            >
                              Drive ↗
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* REQUEST CHANGES FEEDBACK BANNER */}
                {hasChangesFeedback && (
                  <div className="feedback-highlight-banner" role="alert">
                    <div className="feedback-banner-title">
                      Požadavek na úpravy od Managera (Request changes)
                    </div>
                    <p>{latestReview?.feedback_comment}</p>
                    <div className="feedback-banner-meta">
                      Zadáno: {formatDateTime(latestReview?.reviewed_at ?? latestReview?.requested_at)}
                    </div>
                  </div>
                )}

                {/* LISTING FORM */}
                {isEditable && (
                  <form
                    onSubmit={(e) => handleSubmitListing(e, product)}
                    className="workflow-action-panel panel-teal"
                  >
                    <div className="panel-title">
                      {product.status === 'changes_requested'
                        ? 'Update product based on feedback'
                        : 'Create listing'}
                    </div>

                    <div className="form-grid-2">
                      <div className="form-group">
                        <label htmlFor={`wm-price-${product.id}`}>Prodejní cena (Kč) *</label>
                        <input
                          id={`wm-price-${product.id}`}
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={draft.price}
                          onChange={(e) => updateDraft(product.id, { price: e.target.value })}
                          placeholder="2490"
                        />
                      </div>
                      <div className="form-group">
                        <label>Rozměry (z karty produktu)</label>
                        <input type="text" readOnly value={product.dimensions || 'Neuvedeno'} />
                      </div>
                    </div>

                    <div className="form-group">
                      <label htmlFor={`wm-desc-${product.id}`}>
                        Kontrola a úprava popisu produktu
                      </label>
                      <textarea
                        id={`wm-desc-${product.id}`}
                        rows={3}
                        required
                        value={draft.description}
                        onChange={(e) =>
                          updateDraft(product.id, { description: e.target.value })
                        }
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor={`wm-chart-${product.id}`}>
                        Kontrola velikostní tabulky (Size chart)
                      </label>
                      <textarea
                        id={`wm-chart-${product.id}`}
                        rows={3}
                        className="mono-textarea"
                        value={draft.size_chart_text}
                        onChange={(e) =>
                          updateDraft(product.id, { size_chart_text: e.target.value })
                        }
                      />
                    </div>

                    <div className="btn-row">
                      <button type="submit" className="btn btn-primary" disabled={isBusy}>
                        {isBusy
                          ? 'Odesílám…'
                          : product.status === 'changes_requested'
                            ? 'Uložit úpravy & Send review request'
                            : 'Create listing & Send review request'}
                      </button>
                    </div>
                  </form>
                )}

                {/* IN REVIEW INFO */}
                {product.status === 'in_review' && (
                  <div className="alert-box alert-info">
                    Listing byl odeslán Managerovi ke schválení (Send review request). Čeká se na
                    rozhodnutí v Review page.
                  </div>
                )}

                {/* APPROVED -> PUBLISH TO SHOPIFY */}
                {product.status === 'approved' && (
                  <div className="workflow-action-panel panel-emerald">
                    <div className="panel-title">Schváleno Managerem — připraveno k publikaci</div>
                    <p className="panel-help">
                      Produkt prošel kontrolou (Send approval). Nyní jej můžete publikovat na
                      Shopify.
                    </p>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={isBusy}
                        onClick={() => handlePublishShopify(product)}
                      >
                        {isBusy ? 'Publikuji…' : 'Publish product na Shopify'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setSelectedPreviewImg(null);
                          setShopifyModalProductId(product.id);
                        }}
                      >
                        Náhled Shopify stránky
                      </button>
                    </div>
                  </div>
                )}

                {/* PUBLISHED */}
                {product.status === 'published' && (
                  <div className="workflow-action-panel panel-green">
                    <div className="panel-title">Produkt je živě na Shopify</div>
                    <div className="shopify-live-row">
                      <span className="mono-text">
                        {product.shopify_url || 'https://omo-fashion.myshopify.com/products/...'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setSelectedPreviewImg(null);
                          setShopifyModalProductId(product.id);
                        }}
                      >
                        Otevřít náhled Shopify stránky
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* SHOPIFY STOREFRONT PREVIEW MODAL */}
      {shopifyProduct && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shopify-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShopifyModalProductId(null);
          }}
        >
          <div className="modal-card modal-lg shopify-modal">
            <div className="shopify-browser-bar">
              <div className="browser-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="shopify-url-bar">
                {shopifyProduct.shopify_url ||
                  `https://omo-fashion.myshopify.com/products/${shopifyProduct.id}`}
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Zavřít náhled"
                onClick={() => setShopifyModalProductId(null)}
              >
                ×
              </button>
            </div>

            <div className="shopify-storefront">
              <div className="shopify-store-header">
                <span className="shopify-logo">OMO FASHION STUDIO</span>
                <span className="shopify-nav-hint">Nová kolekce / Produkty</span>
              </div>

              <div className="shopify-product-grid">
                <div className="shopify-gallery">
                  {(() => {
                    const photos = getAssetsByType(shopifyProduct, 'photo').filter(isImageAsset);
                    const mainPhoto = selectedPreviewImg ?? photos[0]?.file_url;
                    return (
                      <>
                        <div className="shopify-main-photo">
                          {mainPhoto ? (
                            <img src={mainPhoto} alt={shopifyProduct.name} />
                          ) : (
                            <div className="file-placeholder">Produktová fotografie</div>
                          )}
                        </div>
                        {photos.length > 1 && (
                          <div className="shopify-thumbs">
                            {photos.map((ph) => (
                              <button
                                key={ph.id}
                                type="button"
                                className={`shopify-thumb-btn ${
                                  mainPhoto === ph.file_url ? 'is-selected' : ''
                                }`}
                                onClick={() => setSelectedPreviewImg(ph.file_url)}
                              >
                                <img src={ph.file_url} alt={ph.file_name} />
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="shopify-info">
                  <div className="shopify-badge">
                    {shopifyProduct.shopify_published ? 'LIVE NA SHOPIFY' : 'NÁHLED PŘED PUBLIKACÍ'}
                  </div>
                  <h2 id="shopify-modal-title" className="shopify-title">
                    {shopifyProduct.name}
                  </h2>
                  <div className="shopify-price">{formatPrice(shopifyProduct.price)}</div>

                  <div className="shopify-sizes">
                    <span>Velikosti / rozměry:</span>
                    <strong>{shopifyProduct.dimensions || 'S, M, L'}</strong>
                  </div>

                  <button type="button" className="shopify-cta-btn" disabled>
                    Přidat do košíku (Simulace Shopify)
                  </button>

                  <div className="shopify-section">
                    <h4>Popis produktu</h4>
                    <p className="pre-wrap-box">
                      {shopifyProduct.description || 'Bez popisu.'}
                    </p>
                  </div>

                  <div className="shopify-section">
                    <h4>Tabulka velikostí (Size Chart)</h4>
                    <pre className="sizechart-pre">
                      {shopifyProduct.size_chart || 'Velikostní tabulka není přiložena.'}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
