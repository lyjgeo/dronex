import type { Metadata } from 'next';
import { AdminShell } from '../../components/admin/shell';
import './admin.css';

export const metadata: Metadata = {
  title: { default: 'DRONEX Admin', template: '%s | DRONEX Admin' },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <AdminShell>{children}</AdminShell>;
}
