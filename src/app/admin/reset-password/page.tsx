import type { Metadata } from 'next';
import { AdminResetPassword } from '../../../components/admin/reset-password';

export const metadata: Metadata = { title: '设置新密码', robots: { index: false, follow: false } };

export default function AdminResetPasswordPage() {
  return <AdminResetPassword />;
}
