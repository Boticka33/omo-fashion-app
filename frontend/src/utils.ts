import type { Asset, AssetType, Product, Review, Task, TaskType } from './types';

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('cs-CZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPrice(price?: number | null): string {
  if (price === null || price === undefined || Number.isNaN(Number(price))) {
    return 'Cena nezadána';
  }
  return `${Number(price).toLocaleString('cs-CZ')} Kč`;
}

export function getTask(product: Product, taskType: TaskType): Task | undefined {
  return product.tasks?.find((t) => t.task_type === taskType);
}

export function getSortedReviews(product: Product): Review[] {
  const list = [...(product.reviews ?? [])];
  return list.sort(
    (a, b) => new Date(b.requested_at).getTime() - new Date(a.requested_at).getTime(),
  );
}

export function getLatestReview(product: Product): Review | undefined {
  return getSortedReviews(product)[0] ?? product.latest_review ?? undefined;
}

export function getPendingReview(product: Product): Review | undefined {
  return getSortedReviews(product).find((r) => r.decision === 'pending');
}

export function getAssetsByType(product: Product, type?: AssetType): Asset[] {
  const assets = product.assets ?? [];
  return type ? assets.filter((a) => a.type === type) : assets;
}

export function isImageAsset(asset: Asset): boolean {
  if (!asset.file_url) return false;
  const target = (asset.file_name || asset.file_url).toLowerCase();
  return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(target);
}

export function getSlaDeadline(requestedAt: string): Date {
  return new Date(new Date(requestedAt).getTime() + 24 * 60 * 60 * 1000);
}
