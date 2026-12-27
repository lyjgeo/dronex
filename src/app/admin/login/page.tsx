import type { Metadata } from 'next';
import { AdminLogin } from '../../../components/admin/login';

export const metadata: Metadata = { title: '管理员登录', robots: { index: false, follow: false } };

export default function AdminLoginPage() {
  return <AdminLogin />;
}
