import { PointsView } from '@/components/PointsView';

/** 10-Points: balance, redeem (a discount off the next order's delivery fee), history. */
export default function PointsScreen() {
  return <PointsView role="customer" backTo="/home" />;
}
