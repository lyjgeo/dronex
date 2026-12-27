import type { Metadata } from 'next';
import { AdminCustomers } from '../../../components/admin/secondary-pages';

export const metadata: Metadata = { title: '客户' };

export default function AdminCustomersPage() {
  return <AdminCustomers />;
}
