import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Product } from '../types';
import { formatDateTime, getAssetsByType, getTask, isImageAsset } from '../utils';
import { ProcessBadge } from './ProcessBadge';

interface GraphicsViewProps {
  products: Product[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const SIZE_CHART_TEMPLATE = `Velikost | Hrudník (cm) | Pas (cm) | Délka (cm)
S        | 88–92        | 70–74    | 68
M        | 94–98        | 76–80    | 70
L        | 100–104      | 82–86    | 72
XL       | 106–112      | 88–94    | 74`;

export const GraphicsView: React.FC<GraphicsViewProps> = ({
  products,
  onRefresh,
  onNotify,
}) => {
  const [descriptions, setDescriptions] = useState<Record<string, string>>({});
  const [sizeCharts, setSizeCharts] = useState<Record<string, string>>({});
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [guidelinesOpen, setGuidelinesOpen] = useState(true);

  const graphicsProducts = useMemo(() => {
    return products
      .filter((p) => Boolean(getTask(p, 'graphics')))
      .sort((a, b) => {
        const aDone = getTask(a, 'graphics')?.is_done ? 1 : 0;
        const bDone = getTask(b, 'graphics')?.is_done ? 1 : 0;
        return aDone - bDone;
      });
  }, [products]);

  useEffect(() => {
    setDescriptions((prev) => {
      const next = { ...prev };
      for (const p of graphicsProducts) {
        if (next[p.id] === undefined) next[p.id] = p.description ?? '';
      }
      return next;
    });
    setSizeCharts((prev) => {
      const next = { ...prev };
      for (const p of graphicsProducts) {
        if (next[p.id] === undefined) next[p.id] = p.size_chart ?? '';
      }
      return next;
    });
  }, [graphicsProducts]);

  const persistTextAssets = async (product: Product) => {
    const desc = (descriptions[product.id] ?? product.description ?? '').trim();
    const chart = (sizeCharts[product.id] ?? product.size_chart ?? '').trim();
    await api.uploadProductAsset(product.id, {
      type: 'sizechart',
      description: desc,
      size_chart_text: chart,
    });
  };

  const handleSaveTextAssets = async (product: Product) => {
    setBusyProductId(product.id);
    try {
      await persistTextAssets(product);
      onNotify(`Popis a size chart pro „${product.name}“ uloženy na Google Drive.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Uložení podkladů selhalo', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleFileUpload = async (
    product: Product,
    file: File | null,
    assetType: 'sizechart' | 'graphics',
  ) => {
    if (!file) return;
    setBusyProductId(product.id);
    try {
      await api.uploadProductAsset(product.id, {
        file,
        type: assetType,
        description: descriptions[product.id] ?? product.description ?? '',
        size_chart_text: sizeCharts[product.id] ?? product.size_chart ?? '',
      });
      onNotify(`Soubor „${file.name}“ byl nahrán do Google Drive.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nahrání souboru selhalo', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleCompleteTask = async (product: Product) => {
    setBusyProductId(product.id);
    try {
      await persistTextAssets(product);
      await api.completeTask(product.id, 'graphics');
      onNotify(`Úkol grafiky pro „${product.name}“ dokončen. Alert (assets ready) byl odeslán.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Dokončení úkolu selhalo', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <section className="role-view">
      <div className="view-header">
        <div>
          <h1>Graphics Team Workspace</h1>
          <p className="muted-text">
            Příprava brandového popisu, tvorba velikostní tabulky (Size chart) a nahrání podkladů
            na Google Drive.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setGuidelinesOpen((prev) => !prev)}
        >
          {guidelinesOpen ? 'Skrýt Brand Guidelines' : 'Zobrazit Brand Guidelines'}
        </button>
      </div>

      {guidelinesOpen && (
        <div className="guidelines-banner">
          <div className="guidelines-title">Brand Guidelines (OMO Fashion)</div>
          <ul>
            <li>
              <strong>Tón komunikace:</strong> moderní, sebevědomý a přehledný styl bez zbytečných
              superlativů.
            </li>
            <li>
              <strong>Struktura popisu:</strong> 1) Charakteristika střihu a příležitost nošení, 2)
              Složení materiálu a gramáž, 3) Doporučení pro péči a praní.
            </li>
            <li>
              <strong>Size chart:</strong> uveďte míry v cm pro všechny dostupné velikosti (hrudník,
              pas, délka) a volitelně přiložte grafickou tabulku (PNG/PDF).
            </li>
          </ul>
        </div>
      )}

      {graphicsProducts.length === 0 ? (
        <div className="empty-state">
          <h3>Žádné produkty nečekají na grafiku</h3>
          <p className="muted-text">
            Po schválení testu produktu Managerem se zde zobrazí úkoly pro tvorbu popisu a size
            chartu.
          </p>
        </div>
      ) : (
        <div className="cards-grid">
          {graphicsProducts.map((product) => {
            const task = getTask(product, 'graphics');
            const isDone = Boolean(task?.is_done);
            const isBusy = busyProductId === product.id;
            const graphicsAssets = [
              ...getAssetsByType(product, 'sizechart'),
              ...getAssetsByType(product, 'graphics'),
            ];

            return (
              <article key={product.id} className="product-card">
                <div className="product-card-top">
                  <div>
                    <h3 className="product-title">{product.name}</h3>
                    <div className="product-meta-row">
                      <span>Rozměry: {product.dimensions || 'neuvedeny'}</span>
                      <span>•</span>
                      <span>
                        Úkol grafiky:{' '}
                        {isDone ? (
                          <strong className="text-success">
                            Dokončeno ({formatDateTime(task?.completed_at)})
                          </strong>
                        ) : (
                          <strong className="text-amber">Čeká na popis a size chart</strong>
                        )}
                      </span>
                    </div>
                  </div>
                  <span className={`pill-tag ${isDone ? 'tag-green' : 'tag-blue'}`}>
                    {isDone ? 'alert: assets ready ✓' : 'Úkol: graphics'}
                  </span>
                </div>

                <ProcessBadge status={product.status} />

                <div className="stack-form mt-sm">
                  <div className="form-group">
                    <label htmlFor={`desc-${product.id}`}>
                      Write description using brand guidelines
                    </label>
                    <textarea
                      id={`desc-${product.id}`}
                      rows={4}
                      value={descriptions[product.id] ?? ''}
                      onChange={(e) =>
                        setDescriptions((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                      placeholder="Elegantní střih z prémiového materiálu… Složení: 100 % len. Péče: jemné praní na 30 °C."
                    />
                  </div>

                  <div className="form-group">
                    <div className="label-with-action">
                      <label htmlFor={`chart-${product.id}`}>
                        Create size chart (textová tabulka velikostí)
                      </label>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() =>
                          setSizeCharts((prev) => ({
                            ...prev,
                            [product.id]: SIZE_CHART_TEMPLATE,
                          }))
                        }
                      >
                        Vložit šablonu S–XL
                      </button>
                    </div>
                    <textarea
                      id={`chart-${product.id}`}
                      rows={4}
                      className="mono-textarea"
                      value={sizeCharts[product.id] ?? ''}
                      onChange={(e) =>
                        setSizeCharts((prev) => ({ ...prev, [product.id]: e.target.value }))
                      }
                      placeholder="Velikost | Hrudník | Pas | Délka…"
                    />
                  </div>

                  <div className="upload-zone-card">
                    <div className="upload-zone-header">
                      <div>
                        <strong>Nahrát Size Chart / Grafiku na Google Drive</strong>
                        <p className="muted-text">
                          Obrázek (PNG/JPG/WebP) nebo PDF dokument s velikostní tabulkou.
                        </p>
                      </div>
                      <label className={`btn btn-secondary ${isBusy ? 'is-disabled' : ''}`}>
                        {isBusy ? 'Nahrávám…' : '+ Nahrát soubor (Drive)'}
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          hidden
                          disabled={isBusy}
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            void handleFileUpload(product, file, 'sizechart');
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    {graphicsAssets.length > 0 && (
                      <div className="asset-thumb-grid mt-sm">
                        {graphicsAssets.map((asset) => (
                          <div key={asset.id} className="asset-thumb-card">
                            {isImageAsset(asset) ? (
                              <img src={asset.file_url} alt={asset.file_name} />
                            ) : (
                              <div className="file-placeholder">PDF / Soubor: {asset.file_name}</div>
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
                  </div>
                </div>

                <div className="card-footer-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isBusy}
                    onClick={() => handleSaveTextAssets(product)}
                  >
                    Uložit koncept na Google Drive
                  </button>

                  {isDone ? (
                    <span className="status-badge badge-green">
                      Alert odeslán (assets ready)
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={isBusy}
                      onClick={() => handleCompleteTask(product)}
                    >
                      Dokončit a odeslat alert (Send completion alert)
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
