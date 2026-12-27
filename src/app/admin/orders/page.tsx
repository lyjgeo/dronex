import type { Metadata } from 'next';
import { AdminOrders } from '../../../components/admin/secondary-pages';

export const metadata: Metadata = { title: '订单' };

export default function AdminOrdersPage() {
  return <AdminOrders />;
}
