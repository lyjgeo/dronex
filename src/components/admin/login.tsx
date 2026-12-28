'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../../lib/supabase/client';
import { hasDronexAdminRole } from '../../lib/admin/permissions';
import { isSupabaseConfigured } from '../../lib/supabase/config';

export function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Supabase 尚未配置，请先完成部署环境变量设置。');
      return;
    }
    setLoading(true);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError || !data.user) {
      setError(signInError?.message || '登录失败，请检查账号和密码。');
      setLoading(false);
      return;
    }
    const { data: roles, error: roleError } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', data.user.id);
    if (roleError || !hasDronexAdminRole(roles)) {
      await supabase.auth.signOut();
      setError('此账号没有 DRONEX 管理员权限。');
      setLoading(false);
      return;
    }
    router.replace('/admin');
    router.refresh();
  };

  return (
    <main className="dx-admin-login">
      
      <form onSubmit={(event) => void submit(event)} className="dx-admin-login__card">
        <p className="dx-admin-login__eyebrow">SECURE ADMIN ACCESS</p>
        <h1>管理员登录</h1>
        <p>使用现有 DRONEX 管理员账号登录。</p>
        {!isSupabaseConfigured && <div className="dx-admin-login__error">Supabase 尚未配置，登录暂不可用。</div>}
        <label>邮箱<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>密码<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {error && <div className="dx-admin-login__error" role="alert">{error}</div>}
        <button type="submit" disabled={loading || !isSupabaseConfigured}>{loading ? '正在登录…' : '登录后台'}</button>
      </form>
    </main>
  );
}
