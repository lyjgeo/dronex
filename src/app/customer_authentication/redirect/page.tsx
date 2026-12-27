import { redirect } from 'next/navigation';

export default function CustomerAuthenticationFallback() {
  redirect('/account/login');
}
