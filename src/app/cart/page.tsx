import type { Metadata } from 'next';
import { CartPageContent } from '../../components/cart-page-content';

export const metadata: Metadata = { title: 'Your cart | DRONEX' };

export default function CartPage() {
  return <CartPageContent />;
}
