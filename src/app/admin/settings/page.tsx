import type { Metadata } from 'next';
import { AdminSettings } from '../../../components/admin/settings';

export const metadata: Metadata = { title: '设置' };

export default function AdminSettingsPage() {
  return <AdminSettings />;
}
