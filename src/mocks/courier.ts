import type { ApiItem } from './types';

export type CourierProfile = {
  id: number;
  name: string;
  firstName: string;
  initial: string;
  phone: string; // 10 digits after +20
  address: string;
  dob: string;
  wallet: { label: string; number: string };
  vehicle: { type: string; color: string; plate: string };
  idVerified: boolean;
  rating: number;
  reviewsCount: number;
  points: number;
  earnings: { today: number; week: number; month: number };
  monthCommission: number;
  warnings: { count: number; max: number };
};

export type WalletTxn = { id: number; title: string; sub: string; amount: number; confirmed?: boolean };

export type CourierWallet = {
  debt: number;
  stopAt: number;
  advance: number; // سلفة
  payTo: { code: 'VC' | 'IP'; label: string; value: string }[];
  transactions: WalletTxn[];
};

export const courierMeResponse: ApiItem<CourierProfile> = {
  data: {
    id: 7,
    name: 'محمود سعيد',
    firstName: 'محمود',
    initial: 'م',
    phone: '1122334455',
    address: 'ش. المدارس، عمارة ٣',
    dob: '٣ / ٨ / ١٩٩٨',
    wallet: { label: 'فودافون كاش', number: '01122334455' },
    vehicle: { type: 'موتوسيكل', color: 'أحمر', plate: 'س ع د ١٢٣' },
    idVerified: true,
    rating: 4.9,
    reviewsCount: 184,
    points: 640,
    earnings: { today: 70, week: 490, month: 3240 },
    monthCommission: 345,
    warnings: { count: 1, max: 3 },
  },
};

export const courierWalletResponse: ApiItem<CourierWallet> = {
  data: {
    debt: 45,
    stopAt: 100,
    advance: 50,
    payTo: [
      { code: 'VC', label: 'فودافون كاش', value: '[رقم المحفظة]' },
      { code: 'IP', label: 'إنستاباي', value: '[عنوان إنستاباي]' },
    ],
    transactions: [
      { id: 2, title: 'سداد عمولة', sub: 'الإدارة أكدته', amount: 100, confirmed: true },
      { id: 1, title: 'عمولة أوردر #١٠٣٨', sub: '٣٠٪ من توصيل ١٥ ج', amount: -4.5 },
    ],
  },
};
