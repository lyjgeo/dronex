'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../../../lib/supabase/client';

export function AdminResetPassword() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('暂时无法连接账户服务，请稍后重试。');
      return;
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        setReady(true);
        setError(null);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (password.length < 8) {
      setError('新密码至少需要 8 个字符。');
      return;
    }
    if (password !== confirmPassword) {
      setError('两次输入的新密码不一致。');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('暂时无法连接账户服务，请稍后重试。');
      return;
    }

    setSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setSaving(false);
      return;
    }

    setMessage('密码已更新。现在可以返回管理员登录页面，使用新密码登录。');
    setPassword('');
    setConfirmPassword('');
    setSaving(false);
  };

  return (
    <main className="dx-admin-login">
      <section className="dx-admin-login__card">
        <p className="dx-admin-login__eyebrow">SECURE ADMIN ACCESS</p>
        <h1>设置新密码</h1>
        {!ready ? (
          <>
            <p>正在验证密码重置链接。如果页面没有自动继续，请从最新一封密码重置邮件重新打开链接。</p>
            {error && <div className="dx-admin-login__error" role="alert">{error}</div>}
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)}>
            <label>
              新密码
              <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label>
              确认新密码
              <input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
            {error && <div className="dx-admin-login__error" role="alert">{error}</div>}
            {message && <div className="dx-admin-login__success" role="status">{message}</div>}
            <button type="submit" disabled={saving}>{saving ? '正在保存…' : '更新密码'}</button>
          </form>
        )}
        <p><a href="/admin/login">返回管理员登录</a></p>
      </section>
    </main>
  );
}
