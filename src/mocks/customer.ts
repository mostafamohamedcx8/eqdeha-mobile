import type { Address, ApiItem, CustomerDetails, CustomerProfile, MapPlace } from './types';

export const meResponse: ApiItem<CustomerProfile> = {
  data: {
    id: 1,
    fullName: 'أحمد محمد علي',
    firstName: 'أحمد',
    phone: '1012345678',
    email: 'ahmed@gmail.com',
    photoUrl: null,
    points: 120,
    unreadNotifications: 2,
    memberSince: 'نوفمبر',
    ordersCount: 12,
  },
};

/** Ezbet Sekina area (sample coordinates). */
/** Offline fallback only — the real center comes from the backend (GET /api/v1/places/area): Ezbet Sekina. */
export const AREA_CENTER = { lat: 31.2113, lng: 29.9985 };

export const addressesResponse: ApiItem<Address[]> = {
  data: [
    {
      id: 1,
      label: 'البيت',
      street: 'ش. الجمهورية',
      details: 'عمارة ١٢، الدور ٣',
      building: '١٢',
      floor: '٣',
      apartment: '٥',
      lat: AREA_CENTER.lat,
      lng: AREA_CENTER.lng,
    },
    {
      id: 2,
      label: 'الشغل',
      street: 'ش. النصر',
      details: 'عمارة ٤، الدور ١',
      building: '٤',
      floor: '١',
      lat: AREA_CENTER.lat + 0.002,
      lng: AREA_CENTER.lng + 0.0015,
    },
  ],
};

/** Editable profile details (18-Account). */
export const customerDetailsResponse: ApiItem<CustomerDetails> = {
  data: {
    fullName: 'أحمد محمد علي',
    email: 'ahmed@gmail.com',
    dob: { day: '12', month: '4', year: '1995' },
    gender: 'male',
    secondPhone: '',
    photoUri: null,
  },
};

/** Where the map pin lands (sample reverse-geocode result). */
export const pinPlaceResponse: ApiItem<MapPlace> = {
  data: { title: 'ش. الجمهورية', subtitle: 'ش. الجمهورية، قدام جنينة الحي', lat: AREA_CENTER.lat, lng: AREA_CENTER.lng },
};

/** Sample pickup place for "اطلب أي حاجة" → "أحدد من الخريطة". */
export const samplePickupPlace = 'كشك عم محمد – ناصية ش. النصر';
