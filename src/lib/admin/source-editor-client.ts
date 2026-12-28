import { getSupabaseClient } from '../supabase/client';

export interface SourcePageValues {
  title: string;
  metaTitle: string;
  description: string;
  contentHtml: string;
}

export interface SourceWriteResult {
  ok: true;
  mode: 'local' | 'github';
  file: string;
  backup?: string;
  repository?: string;
  branch?: string;
  commit?: string | null;
  commitUrl?: string | null;
}

async function writeSource(payload: Record<string, unknown>): Promise<SourceWriteResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase 登录服务未连接。请从 dronexchina.com/admin 登录后再保存。');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error(`读取管理员登录会话失败：${sessionError.message}`);
  }
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('当前正式域名没有管理员登录会话。请在 dronexchina.com/admin 重新登录后再保存。');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };

  const response = await fetch('/api/admin/source', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const result = await response.json().catch(() => ({})) as Partial<SourceWriteResult> & { error?: string; message?: string };
  if (!response.ok) {
    throw new Error(result.error || result.message || `源码保存失败（HTTP ${response.status}）。`);
  }
  if (result.ok !== true || (result.mode !== 'local' && result.mode !== 'github')) {
    throw new Error('服务器没有返回有效的源码保存结果。');
  }
  return result as SourceWriteResult;
}

export function saveHomeSource(contentHtml: string): Promise<SourceWriteResult> {
  return writeSource({ action: 'save-home', contentHtml });
}

export function saveHomeSectionSource(sectionId: string, sectionHtml: string): Promise<SourceWriteResult> {
  return writeSource({ action: 'save-home-section', sectionId, sectionHtml });
}

export function savePageSource(
  kind: 'page' | 'product' | 'collection' | 'article' | 'policy' | 'blog-index',
  path: string,
  values: SourcePageValues,
): Promise<SourceWriteResult> {
  return writeSource({ action: kind === 'blog-index' ? 'save-blog-index' : 'save-page', kind, path, values });
}
