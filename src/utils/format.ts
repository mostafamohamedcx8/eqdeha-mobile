const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** 120 → "١٢٠" (Arabic-Indic digits, like the design). */
export function ar(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/**
 * Egyptian mobile for display: "+201211868586" / "01211868586" / "1211868586" → "+20 1211868586".
 * Starts with a left-to-right mark (U+200E): it makes the Latin digits count as left-to-right text, so inside
 * Arabic text "+20" stays BEFORE the number on Android and iOS (without it the parts swap places; `writingDirection`
 * only works on iOS). Anything that isn't an Egyptian mobile is shown as it is.
 */
export function phoneDisplay(phone: string | null | undefined): string {
  if (!phone) return '—';
  const digits = phone.replace(/\D/g, '').replace(/^20(?=1\d{9}$)/, '').replace(/^0(?=1\d{9}$)/, '');
  const text = /^1\d{9}$/.test(digits) ? `+20 ${digits}` : phone;
  return `‎${text}‎`;
}

/** 15 → "١٥ ج" */
export function money(value: number): string {
  return `${ar(value)} ج`;
}

/** 5 → "+٥ ج" */
export function moneyPlus(value: number): string {
  return `+${ar(value)} ج`;
}

/** "1042" → "#١٠٤٢" */
export function orderNo(id: string | number): string {
  return `#${ar(id)}`;
}

/** 4.8 → "٤٫٨" */
export function rating(value: number): string {
  return ar(value.toFixed(1)).replace('.', '٫');
}
