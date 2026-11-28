import { useEffect, useState } from 'react';

import { getSupport } from '@/api/support';
import { PhoneCallIcon } from '@/components/icons';
import { Button } from '@/components/ui';
import { colors } from '@/theme';
import { showInfo } from '@/utils/alert';
import { callPhone } from '@/utils/phone';

/** Support number from the backend (`support_phone` config), loaded once per app run. */
let cached: string | null = null;

/** The support / complaints phone ("01215154600"), or null while unknown (loading, no internet, not set). */
export function useSupportPhone(): string | null {
  const [phone, setPhone] = useState<string | null>(cached);
  useEffect(() => {
    if (cached) return;
    let active = true;
    getSupport()
      .then((s) => {
        cached = s.phone || null;
        if (active) setPhone(cached);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return phone;
}

/** A normal phone call to support (outside the app); without a number, a short notice instead. */
export function callSupport(phone: string | null) {
  if (phone) callPhone(phone);
  else showInfo('كلّم الدعم', 'مش قادرين نجيب رقم الدعم دلوقتي، اتأكد من النت وجرّب تاني.');
}

/**
 * "كلّم الدعم للشكاوى" — calls the support / complaints number (the super admin sets it in the config).
 * Hidden while the number is unknown. Chat with an admin comes with the dashboard.
 */
export function SupportCallButton({ title = 'كلّم الدعم للشكاوى' }: { title?: string }) {
  const phone = useSupportPhone();
  if (!phone) return null;
  return (
    <Button
      variant="outline"
      title={title}
      icon={<PhoneCallIcon size={18} color={colors.primary} />}
      onPress={() => callPhone(phone)}
      accessibilityLabel={`${title} ${phone}`}
    />
  );
}
