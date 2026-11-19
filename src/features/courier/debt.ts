import { money } from '@/utils/format';

/**
 * The courier's signed net position (backend `debt`): positive = owes the app, negative = internal credit
 * (from points discounts / redemptions) that only covers later commissions — never cash.
 */
export function debtView(debt: number): { label: string; amount: string; credit: boolean } {
  if (debt < 0) return { label: 'رصيدك عند التطبيق', amount: `+${money(-debt)}`, credit: true };
  return { label: 'عليك للتطبيق', amount: `−${money(debt)}`, credit: false };
}

/** "−٤٥ ج" / "+١٠ ج رصيد" / "٠ ج" — a position in a sentence. */
export function positionText(debt: number): string {
  const v = Math.round(debt * 100) / 100;
  if (v > 0) return `−${money(v)}`;
  if (v < 0) return `+${money(-v)} رصيد`;
  return money(0);
}
