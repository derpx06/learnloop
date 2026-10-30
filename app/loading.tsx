import { NeoLoading } from '@/components/play/loading';

/** Shown by Next while any route segment loads, so every screen change has the same friendly state. */
export default function Loading() {
  return <NeoLoading compact />;
}
