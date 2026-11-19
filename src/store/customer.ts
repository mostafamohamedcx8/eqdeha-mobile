import { create } from 'zustand';

import { customerDetailsResponse } from '@/mocks/customer';
import type { CustomerDetails } from '@/mocks/types';

type CustomerState = {
  details: CustomerDetails;
  saveDetails: (d: Partial<CustomerDetails>) => void;
};

/** Customer profile details (local only — no profile-edit endpoint yet). Notifications: store/notifications.ts. */
export const useCustomer = create<CustomerState>((set) => ({
  details: customerDetailsResponse.data,
  saveDetails: (d) => set((s) => ({ details: { ...s.details, ...d } })),
}));
