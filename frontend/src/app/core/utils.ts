/** Local-date helpers. The API uses ISO dates (yyyy-MM-dd) without time zones. */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromIsoDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function endOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
}

/** Triggers a browser download for a Blob (CSV/PDF/XLSX responses). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Curated palette for accounts/categories (all pass 3:1 against white for icons). */
export const SWATCHES = ['#4F46E5', '#7C3AED', '#DB2777', '#DC2626', '#EA580C', '#CA8A04', '#16A34A', '#0D9488', '#0284C7', '#2563EB', '#475569', '#9333EA'];

export const CATEGORY_ICONS = [
  'payments', 'storefront', 'trending_up', 'redeem', 'restaurant', 'local_grocery_store', 'home', 'directions_car',
  'local_gas_station', 'train', 'bolt', 'wifi', 'smartphone', 'shopping_bag', 'favorite', 'medication', 'movie',
  'sports_esports', 'school', 'work', 'receipt_long', 'flight', 'pets', 'child_care', 'fitness_center', 'savings',
  'card_giftcard', 'build', 'local_cafe', 'category',
];
