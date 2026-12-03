import React, { useMemo, useState } from 'react';
import { api } from '../api';
import type { Asset, Product } from '../types';
import { formatDateTime, getAssetsByType, getTask, isImageAsset } from '../utils';
import { ProcessBadge } from './ProcessBadge';

interface PhotographerViewProps {
  products: Product[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PhotographerView: React.FC<PhotographerViewProps> = ({
  products,
  onRefresh,
  onNotify,
}) => {
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);

  const photoProducts = useMemo(() => {
    return products
      .filter((p) => Boolean(getTask(p, 'photos')))
      .sort((a, b) => {
        const aDone = getTask(a, 'photos')?.is_done ? 1 : 0;
        const bDone = getTask(b, 'photos')?.is_done ? 1 : 0;
        return aDone - bDone;
      });
  }, [products]);

  const handleFileUpload = async (productId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyProductId(productId);
    try {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        await api.uploadProductAsset(productId, { file, type: 'photo' });
      }
      onNotify(
        `Nahráno ${fileArray.length} ${
          fileArray.length === 1 ? 'fotografie' : 'fotografií'
        } do Google Drive.`,
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nahrání fotografií selhalo', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleDeletePhoto = async (productId: string, asset: Asset) => {
    setDeletingAssetId(asset.id);
    try {
      await api.deleteAsset(productId, asset.id);
      onNotify(`Fotografie „${asset.file_name}“ byla odstraněna.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Smazání fotografie selhalo', 'error');
    } finally {
      setDeletingAssetId(null);
    }
  };

  const handleCompleteTask = async (product: Product) => {
    setBusyProductId(product.id);
    try {
      await api.completeTask(product.id, 'photos');
      onNotify(`Úkol focení pro „${product.name}“ dokončen. Alert (photo ready) byl odeslán.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Nepodařilo se dokončit úkol', 'error');
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <section className="role-view">
      <div className="view-header">
        <div>
          <h1>Photographer Workspace</h1>
          <p className="muted-text">
            Nahrávejte produktové fotografie přímo do napojeného Google Drive úložiště a odešlete
            completion alert Webmasterovi.
          </p>
        </div>
        <div className="drive-connection-pill">
          <span className="dot-online" aria-hidden="true" />
          Google Drive připojeno (Upload photos to connected storage)
        </div>
      </div>

      {photoProducts.length === 0 ? (
        <div className="empty-state">
          <h3>Žádné produkty nečekají na focení</h3>
          <p className="muted-text">
            Jakmile Manager schválí test nového produktu, objeví se zde úkol pro nafocení.
          </p>
        </div>
      ) : (
        <div className="cards-grid">
          {photoProducts.map((product) => {
            const task = getTask(product, 'photos');
            const photos = getAssetsByType(product, 'photo');
            const isDone = Boolean(task?.is_done);
            const isBusy = busyProductId === product.id;

            return (
              <article key={product.id} className="product-card">
                <div className="product-card-top">
                  <div>
                    <h3 className="product-title">{product.name}</h3>
                    <div className="product-meta-row">
                      <span>Rozměry: {product.dimensions || 'neuvedeny'}</span>
                      <span>•</span>
                      <span>
                        Úkol focení:{' '}
                        {isDone ? (
                          <strong className="text-success">
                            Dokončeno ({formatDateTime(task?.completed_at)})
                          </strong>
                        ) : (
                          <strong className="text-amber">Čeká na fotografie</strong>
                        )}
                      </span>
                    </div>
                  </div>
                  <span className={`pill-tag ${isDone ? 'tag-green' : 'tag-blue'}`}>
                    {isDone ? 'alert: photo ready ✓' : 'Úkol: photos'}
                  </span>
                </div>

                <ProcessBadge status={product.status} />

                <div className="upload-zone-card">
                  <div className="upload-zone-header">
                    <div>
                      <strong>Upload photos to connected storage (Google Drive)</strong>
                      <p className="muted-text">
                        Podporované formáty: JPG, PNG, WebP. Soubory se uloží na Google Drive a
                        automaticky zpřístupní Webmasterovi.
                      </p>
                    </div>
                    <label className={`btn btn-secondary ${isBusy ? 'is-disabled' : ''}`}>
                      {isBusy ? 'Nahrávám…' : '+ Vybrat fotky'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        multiple
                        hidden
                        disabled={isBusy}
                        onChange={(e) => {
                          void handleFileUpload(product.id, e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {photos.length === 0 ? (
                    <div className="muted-box mt-sm">Zatím nebyly nahrány žádné fotografie.</div>
                  ) : (
                    <div className="asset-thumb-grid mt-sm">
                      {photos.map((photo) => (
                        <div key={photo.id} className="asset-thumb-card">
                          {isImageAsset(photo) ? (
                            <img src={photo.file_url} alt={photo.file_name} />
                          ) : (
                            <div className="file-placeholder">{photo.file_name}</div>
                          )}
                          <div className="asset-thumb-caption">
                            <span className="truncate-text" title={photo.file_name}>
                              {photo.file_name}
                            </span>
                            <div className="asset-thumb-links">
                              <a
                                href={photo.drive_url}
                                target="_blank"
                                rel="noreferrer"
                                className="drive-link"
                              >
                                Google Drive ↗
                              </a>
                              {!isDone && (
                                <button
                                  type="button"
                                  className="btn-link text-danger"
                                  disabled={deletingAssetId === photo.id}
                                  onClick={() => handleDeletePhoto(product.id, photo)}
                                >
                                  {deletingAssetId === photo.id ? 'Mažu…' : 'Smazat'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="card-footer-actions">
                  <span className="muted-text">Nahráno fotografií: {photos.length}</span>
                  {isDone ? (
                    <span className="status-badge badge-green">
                      Alert odeslán (photo ready)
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
