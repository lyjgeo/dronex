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
  const { data: sessionData } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sessionData.session?.access_token) headers.Authorization = `Bearer ${sessionData.session.access_token}`;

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
  kind: 'page' | 'product' | 'collection' | 'article' | 'policy',
  path: string,
  values: SourcePageValues,
): Promise<SourceWriteResult> {
  return writeSource({ action: 'save-page', kind, path, values });
}
