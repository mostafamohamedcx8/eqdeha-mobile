import type { NotificationKind } from './types';

/** Icon letter + colors per kind (17-Notifications). */
export const NOTIFICATION_KINDS: Record<NotificationKind, { glyph: string; bg: string; fg: string }> = {
  invoice: { glyph: 'ف', bg: '#FFF1CC', fg: '#8A5A00' },
  order: { glyph: '✓', bg: '#DDF1EE', fg: '#1B6B61' },
  offer: { glyph: 'ع', bg: '#E1EEF0', fg: '#0F4C5C' },
  chat: { glyph: 'ش', bg: '#EEEDFE', fg: '#534AB7' },
  money: { glyph: '★', bg: '#FFF1CC', fg: '#8A5A00' },
  pending: { glyph: '…', bg: '#F1EFE8', fg: '#5B6770' },
  cancel: { glyph: '×', bg: '#FBE3E4', fg: '#A32D2D' },
};
