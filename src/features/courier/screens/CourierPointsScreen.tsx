import { PointsView } from '@/components/PointsView';

/** 32-CPoints: balance, redeem (credit against the debt), history. */
export default function CourierPointsScreen() {
  return <PointsView role="courier" backTo="/courier-home" />;
}
