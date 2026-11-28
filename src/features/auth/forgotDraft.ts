import { create } from 'zustand';

/**
 * Forgot-password steps (phone → code → new password). The reset token is kept here, not in route params, so it
 * never ends up in a URL. Memory only.
 */
type ForgotDraft = {
  /** 10 digits after +20 */
  phone: string | null;
  /** seconds before "resend" is allowed, from the last send */
  resendAfterSeconds: number;
  resetToken: string | null;
  setSent: (phone: string, resendAfterSeconds: number) => void;
  setVerified: (resetToken: string) => void;
  reset: () => void;
};

const empty = { phone: null, resendAfterSeconds: 60, resetToken: null };

export const useForgotDraft = create<ForgotDraft>((set) => ({
  ...empty,
  setSent: (phone, resendAfterSeconds) => set({ phone, resendAfterSeconds, resetToken: null }),
  setVerified: (resetToken) => set({ resetToken }),
  reset: () => set(empty),
}));
