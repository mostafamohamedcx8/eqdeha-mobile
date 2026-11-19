import type { Shop } from '@/api/catalog';
import { ar } from '@/utils/format';

/** "21:30" → "٩:٣٠ بالليل", "13:00" → "١ الضهر" (Egyptian way of saying the time, like the design). */
export function spokenTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return ar(hhmm);
  const period = h >= 5 && h < 12 ? 'الصبح' : h >= 12 && h < 15 ? 'الضهر' : h >= 15 && h < 18 ? 'العصر' : 'بالليل';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const minutes = m ? `:${String(m).padStart(2, '0')}` : '';
  return `${ar(`${hour12}${minutes}`)} ${period}`;
}

/** Hours line under the shop name in 06-Shops. */
export function shopHoursText(shop: Pick<Shop, 'opensAt' | 'closesAt' | 'isOpen' | 'openNow'>): string {
  if (!shop.isOpen) return 'مقفول دلوقتي';
  if (shop.opensAt === shop.closesAt) return 'مفتوح ٢٤ ساعة';
  if (shop.openNow) return `مفتوح لحد ${spokenTime(shop.closesAt)}`;
  return `بيفتح الساعة ${spokenTime(shop.opensAt)}`;
}

/** Shop tile letter: the first letter of the name, skipping a leading "ال". */
export function shopInitial(name: string): string {
  const n = name.trim();
  return (n.startsWith('ال') && n.length > 2 ? n.slice(2) : n).charAt(0);
}
