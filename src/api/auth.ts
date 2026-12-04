import { api } from './client';
import { appendImage, multipart } from './multipart';

/* ---------- types (mirror the backend DTOs) ---------- */

export type OtpSent = { message: string; expiresInSeconds: number; resendAfterSeconds: number };
export type OtpVerified = { verificationToken: string; expiresInSeconds: number };

export type UserProfile = {
  id: number;
  role: 'customer' | 'courier';
  name: string;
  phone: string;
  email?: string;
  gender?: 'male' | 'female';
  birthDate?: string;
  photoUrl?: string;
  status: string;
  createdAt?: string;
  /** Couriers only. */
  courier?: CourierInfo;
  /** false → a newer terms version exists; show it and call acceptTerms() */
  termsUpToDate?: boolean;
};

export type ApprovalStatus = 'pending' | 'needs_fix' | 'approved' | 'rejected';

export type CourierInfo = {
  address?: string;
  vehicleType?: string;
  vehicleColor?: string;
  plateNumber?: string;
  vehiclePhotoUrl?: string;
  approvalStatus: ApprovalStatus;
  /** the admin's note (rejected / needs_fix) */
  reviewNote?: string;
  walletNumber?: string;
  walletType?: string;
};

export type AuthResponse = {
  accessToken: string;
  tokenType: string;
  expiresAt: string;
  /** null = home; 'fix_application' = courier must fix the application (limited token); 'add_wallet' */
  nextStep: 'fix_application' | 'add_wallet' | null;
  user: UserProfile;
};

export type CustomerSignupInput = {
  verificationToken: string;
  fullName: string;
  password: string;
  /** yyyy-MM-dd */
  birthDate: string;
  gender: 'male' | 'female';
  email?: string;
  /** local image URI from the picker (optional) */
  photoUri?: string | null;
};

/** Backend wants +201XXXXXXXXX; screens keep the 10 digits after +20. */
const e164 = (phone10: string) => `+20${phone10}`;

/* ---------- login (customer and courier: one login page, the response says which) ---------- */

export async function login(phone10: string, password: string): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/api/v1/auth/login', { phone: e164(phone10), password });
  return data;
}

/** Current account (customer / approved courier). A needs_fix courier's limited token gets 403 here. */
export async function getMe(timeout = 8_000): Promise<UserProfile> {
  // short timeout: the splash waits for this; on failure the saved profile is used
  const { data } = await api.get<UserProfile>('/api/v1/auth/me', { timeout });
  return data;
}

/* ---------- signup steps 1–2 (same for customer and courier) ---------- */

export type SignupRole = 'customer' | 'courier';

/** `termsVersion` = the version of the terms the user agreed to (from GET /api/v1/terms). */
export async function signupSendOtp(role: SignupRole, phone10: string, termsVersion: number): Promise<OtpSent> {
  const { data } = await api.post<OtpSent>(`/api/v1/auth/${role}/signup/send-otp`, {
    phone: e164(phone10),
    acceptTerms: true,
    termsVersion,
  });
  return data;
}

export async function signupVerifyOtp(role: SignupRole, phone10: string, code: string): Promise<OtpVerified> {
  const { data } = await api.post<OtpVerified>(`/api/v1/auth/${role}/signup/verify-otp`, {
    phone: e164(phone10),
    code,
  });
  return data;
}

export const customerSendOtp = (phone10: string, termsVersion: number) => signupSendOtp('customer', phone10, termsVersion);
export const customerVerifyOtp = (phone10: string, code: string) => signupVerifyOtp('customer', phone10, code);

/* ---------- forgot password (customers and couriers): phone → WhatsApp code → new password ---------- */

/** Unknown phone → 404 PHONE_NOT_REGISTERED (field phone); max 4 reset codes per phone in 24 h → 429 OTP_DAILY_LIMIT. */
export async function forgotSendOtp(phone10: string): Promise<OtpSent> {
  const { data } = await api.post<OtpSent>('/api/v1/auth/password/forgot', { phone: e164(phone10) });
  return data;
}

/** Correct code → a one-time reset token (15 min) for resetPassword. */
export async function forgotVerifyOtp(phone10: string, code: string): Promise<OtpVerified> {
  const { data } = await api.post<OtpVerified>('/api/v1/auth/password/verify-otp', { phone: e164(phone10), code });
  return data;
}

/** Sets the new password; every session of the account is signed out. */
export async function resetPassword(resetToken: string, newPassword: string): Promise<void> {
  await api.post('/api/v1/auth/password/reset', { resetToken, newPassword });
}

/* ---------- change phone (signed in): code to the NEW number; the number changes only after it is verified ---------- */

/** Same number → PHONE_SAME, used by another account → PHONE_ALREADY_REGISTERED (both on field phone). */
export async function changePhoneSendOtp(phone10: string): Promise<OtpSent> {
  const { data } = await api.post<OtpSent>('/api/v1/auth/phone/change/send-otp', { phone: e164(phone10) });
  return data;
}

/** Correct code → the account now has the new number (returns the updated profile); wrong code → unchanged. */
export async function changePhoneVerify(phone10: string, code: string): Promise<UserProfile> {
  const { data } = await api.post<UserProfile>('/api/v1/auth/phone/change/verify', { phone: e164(phone10), code });
  return data;
}

/** "تعديل بياناتي" (customer). Only the fields given are sent; the rest stay as they are on the server. */
export type ProfileUpdateInput = {
  fullName?: string;
  /** '' = remove the email */
  email?: string;
  /** yyyy-MM-dd */
  birthDate?: string;
  gender?: 'male' | 'female';
  /** local image URI of a NEW photo */
  photoUri?: string;
  removePhoto?: boolean;
};

export async function updateProfile(input: ProfileUpdateInput): Promise<UserProfile> {
  const form = new FormData();
  if (input.fullName !== undefined) form.append('fullName', input.fullName.trim());
  if (input.email !== undefined) form.append('email', input.email.trim());
  if (input.birthDate !== undefined) form.append('birthDate', input.birthDate);
  if (input.gender !== undefined) form.append('gender', input.gender);
  if (input.photoUri) await appendImage(form, 'photo', input.photoUri);
  else if (input.removePhoto) form.append('removePhoto', 'true');

  const { data } = await api.patch<UserProfile>('/api/v1/auth/me', form, multipart());
  return data;
}

/**
 * "مسح الحساب" (soft delete): the account is switched off on the server, every session ends, nothing is removed.
 * 409 ACCOUNT_HAS_ACTIVE_ORDERS (an order still running) / ACCOUNT_HAS_DEBT (courier owes the app).
 */
export async function deleteAccount(): Promise<void> {
  await api.delete('/api/v1/auth/me');
}

/** "+201012345678" → "1012345678" (the 10 digits the screens use). */
export const localPhone = (e164Phone: string) => e164Phone.replace(/^\+?20/, '');

/* ---------- customer signup step 3 ---------- */

export async function customerCompleteSignup(input: CustomerSignupInput): Promise<AuthResponse> {
  const form = new FormData();
  form.append('verificationToken', input.verificationToken);
  form.append('fullName', input.fullName.trim());
  form.append('password', input.password);
  form.append('birthDate', input.birthDate);
  form.append('gender', input.gender);
  if (input.email?.trim()) form.append('email', input.email.trim());
  if (input.photoUri) await appendImage(form, 'photo', input.photoUri);

  const { data } = await api.post<AuthResponse>('/api/v1/auth/customer/signup/complete', form, multipart());
  return data;
}

/* ---------- courier signup step 3 ---------- */

export type VehicleType = 'motorcycle' | 'scooter' | 'bicycle' | 'car';
export type WalletType = 'vodafone_cash' | 'instapay';

export type CourierSignupInput = {
  verificationToken: string;
  fullName: string;
  password: string;
  /** yyyy-MM-dd */
  birthDate: string;
  address: string;
  walletType: WalletType;
  /** 01XXXXXXXXX, or name@instapay for InstaPay */
  walletNumber: string;
  vehicleType: VehicleType;
  vehicleColor: string;
  plateNumber?: string;
  /** local image URIs — all four are required */
  photoUri: string;
  idCardFrontUri: string;
  idCardBackUri: string;
  vehiclePhotoUri: string;
};

/** No token: the account stays pending until an admin approves it. */
export type CourierSignupResponse = { userId: number; status: string; approvalStatus: string; message: string };

export async function courierCompleteSignup(input: CourierSignupInput): Promise<CourierSignupResponse> {
  const form = new FormData();
  form.append('verificationToken', input.verificationToken);
  form.append('fullName', input.fullName.trim());
  form.append('password', input.password);
  form.append('birthDate', input.birthDate);
  form.append('address', input.address.trim());
  form.append('walletType', input.walletType);
  form.append('walletNumber', input.walletNumber.trim());
  form.append('vehicleType', input.vehicleType);
  form.append('vehicleColor', input.vehicleColor);
  if (input.plateNumber?.trim()) form.append('plateNumber', input.plateNumber.trim());
  await appendImage(form, 'photo', input.photoUri);
  await appendImage(form, 'idCardFront', input.idCardFrontUri);
  await appendImage(form, 'idCardBack', input.idCardBackUri);
  await appendImage(form, 'vehiclePhoto', input.vehiclePhotoUri);

  // four photos: allow more time than the default 30 s on slow connections
  const { data } = await api.post<CourierSignupResponse>('/api/v1/auth/courier/signup/complete', form, {
    ...multipart(),
    timeout: 120_000,
  });
  return data;
}

