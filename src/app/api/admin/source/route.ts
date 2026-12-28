import { NextRequest, NextResponse } from 'next/server';
import { copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { supabasePublicConfig } from '../../../../lib/supabase/config';
import { hasDronexAdminRole } from '../../../../lib/admin/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HOME_FILE = 'data/source/home.json';
const BLOG_INDEX_FILE = 'data/source/blog.json';
const RECORD_FILES = {
  page: 'data/pages/index.json',
  policy: 'data/policies/index.json',
  article: 'data/articles/index.json',
  product: 'data/products/index.json',
  collection: 'data/collections/index.json',
} as const;

const DEFAULT_GITHUB_REPOSITORY = 'lyjgeo/dronex';
const DEFAULT_GITHUB_BRANCH = 'main';

type EditorKind = keyof typeof RECORD_FILES;
type JsonRecord = Record<string, unknown>;
type SaveTarget = { file: string; content: string; expectedSha?: string };

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function isLocalRequest(request: NextRequest): boolean {
  const host = request.headers.get('host')?.split(':')[0]?.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1';
}

type AdminAuthorization =
  | { ok: true }
  | { ok: false; status: number; message: string };

async function authorizeAdminRequest(request: NextRequest): Promise<AdminAuthorization> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || supabasePublicConfig.url;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || supabasePublicConfig.publishableKey;
  const authorization = request.headers.get('authorization');

  // Keep the existing local-only development mode for projects without Supabase.
  if (!supabaseUrl || !supabaseKey) {
    return process.env.NODE_ENV === 'development' && isLocalRequest(request)
      ? { ok: true }
      : { ok: false, status: 503, message: '管理员身份服务尚未配置。' };
  }

  if (!authorization?.startsWith('Bearer ')) {
    return { ok: false, status: 401, message: '当前正式域名没有检测到管理员登录会话。请在 dronexchina.com/admin 重新登录后再保存。' };
  }
  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) {
    return { ok: false, status: 401, message: '管理员登录会话为空，请重新登录后再保存。' };
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return { ok: false, status: 401, message: '管理员登录会话已失效，请在正式域名重新登录后再保存。' };
  }

  const { data: roles, error: rolesError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id);

  if (rolesError) {
    console.error('[DRONEX admin source] user_roles lookup failed', {
      code: rolesError.code,
      message: rolesError.message,
      userId: userData.user.id,
    });
    return { ok: false, status: 503, message: '管理员权限验证暂时失败：无法读取 user_roles 权限记录。请稍后重试。' };
  }

  if (!hasDronexAdminRole(roles)) {
    return { ok: false, status: 403, message: '当前登录账号尚未分配 DRONEX admin 或 super_admin 角色。' };
  }

  return { ok: true };
}

function findElementRange(html: string, selector: { id?: string; className?: string }): { start: number; end: number } | null {
  const openingTags = /<([a-z][\w:-]*)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  let found: { start: number; endOfOpen: number; tag: string } | null = null;

  while ((match = openingTags.exec(html))) {
    const tag = match[1].toLowerCase();
    const attributes = match[2];
    const idMatch = attributes.match(/\bid\s*=\s*(["'])(.*?)\1/i);
    const classMatch = attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
    const idMatches = selector.id ? idMatch?.[2] === selector.id : true;
    const classMatches = selector.className
      ? (classMatch?.[2] ?? '').split(/\s+/).includes(selector.className)
      : true;
    if (idMatches && classMatches && (selector.id || selector.className)) {
      if (found) throw new Error('首页源码中找到多个同名模块，已停止保存以避免改错位置。');
      found = { start: match.index, endOfOpen: openingTags.lastIndex, tag };
    }
  }

  if (!found) return null;
  const tagPattern = new RegExp(`<\\/?${found.tag}\\b[^>]*>`, 'gi');
  tagPattern.lastIndex = found.endOfOpen;
  let depth = 1;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagPattern.exec(html))) {
    const token = tagMatch[0];
    if (/^<\//.test(token)) depth -= 1;
    else if (!/\/\s*>$/.test(token)) depth += 1;
    if (depth === 0) return { start: found.start, end: tagPattern.lastIndex };
  }
  throw new Error(`首页源码中的 ${found.tag} 模块没有匹配的结束标签。`);
}

function replaceHomeSection(html: string, sectionId: string, replacement: string): string {
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(sectionId)) throw new Error('模块标识无效。');
  const range = sectionId === 'sq-hero'
    ? findElementRange(html, { className: 'sq-hero' })
    : findElementRange(html, { id: sectionId });
  if (!range) throw new Error(`在首页源码中找不到模块「${sectionId}」。`);
  const replacementId = replacement.match(/\bid\s*=\s*(["'])(.*?)\1/i)?.[2];
  const replacementClass = replacement.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2]?.split(/\s+/) ?? [];
  const valid = sectionId === 'sq-hero'
    ? replacementClass.includes('sq-hero')
    : replacementId === sectionId;
  if (!valid) throw new Error('编辑后的模块结构标识与原模块不一致，已停止保存。');
  return html.slice(0, range.start) + replacement + html.slice(range.end);
}

function serializeJson(value: unknown, original: string): string {
  const indentMatch = original.match(/\n([ \t]+)"/);
  const indent = indentMatch?.[1] ?? '  ';
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  return JSON.stringify(value, null, indent).replace(/\n/g, newline) + newline;
}

async function backupAndWrite(relativeFile: string, content: string): Promise<string> {
  const root = process.cwd();
  const sourcePath = path.join(root, relativeFile);
  const backupDirectory = path.resolve(root, '..', 'dronex-source-backups');
  await mkdir(backupDirectory, { recursive: true });
  const safeName = relativeFile.replace(/[\\/]/g, '__');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDirectory, `${safeName}.${stamp}.bak`);
  await copyFile(sourcePath, backupPath);
  const temporaryPath = `${sourcePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(temporaryPath, content, 'utf8');
    await rename(temporaryPath, sourcePath);
  } catch (error) {
    try { await unlink(temporaryPath); } catch { /* temporary file may not exist */ }
    throw error;
  }
  return backupPath;
}

function updatePageRecord(raw: string, kind: EditorKind, pagePath: string, values: unknown): string {
  const expectedPrefix: Record<EditorKind, string> = {
    page: '/pages/',
    policy: '/policies/',
    article: '/blogs/guides/',
    product: '/products/',
    collection: '/collections/',
  };
  if (!pagePath.startsWith(expectedPrefix[kind]) || pagePath.length > 500) throw new Error('页面路径与页面类型不匹配。');
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('页面内容无效。');
  const input = values as JsonRecord;
  if (typeof input.contentHtml === 'string' && input.contentHtml.length > 4_000_000) throw new Error('页面源码内容超过 4 MB，已停止保存。');
  const data = JSON.parse(raw) as unknown;
  if (!Array.isArray(data)) throw new Error('页面源码数据格式不是数组，已停止保存。');

  const handle = pagePath.split('/').filter(Boolean).at(-1) ?? '';
  const matches = (item: JsonRecord) => {
    if (kind === 'product') return item.handle === handle;
    return item.path === pagePath || (kind === 'collection' && item.handle === handle);
  };
  const indexes = data
    .map((item, index) => ({ item: item as JsonRecord, index }))
    .filter(({ item }) => matches(item));
  if (indexes.length !== 1) throw new Error(`在 ${RECORD_FILES[kind]} 中无法唯一定位 ${pagePath}（匹配 ${indexes.length} 条）。`);

  const record = indexes[0].item;
  if (typeof input.title === 'string') record.title = input.title;
  if (typeof input.metaTitle === 'string') record.metaTitle = input.metaTitle;
  if (kind === 'product') {
    if (typeof input.description === 'string') record.metaDescription = input.description;
    if (typeof input.contentHtml === 'string') record.contentHtml = input.contentHtml;
  } else {
    if (typeof input.description === 'string') record.description = input.description;
    if (typeof input.contentHtml === 'string') {
      if (kind === 'collection' && Object.prototype.hasOwnProperty.call(record, 'introHtml')) record.introHtml = input.contentHtml;
      else record.contentHtml = input.contentHtml;
    }
  }
  return serializeJson(data, raw);
}

function updateBlogIndexRecord(raw: string, pagePath: string, values: unknown): string {
  if (pagePath !== '/blogs/guides') throw new Error('Guides 页面路径不匹配，已停止保存。');
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Guides 页面内容无效。');
  const input = values as JsonRecord;
  if (typeof input.contentHtml === 'string' && input.contentHtml.length > 4_000_000) {
    throw new Error('Guides 页面源码内容超过 4 MB，已停止保存。');
  }
  const document = JSON.parse(raw) as JsonRecord;
  if (document.handle !== 'guides' || document.path !== '/blogs/guides' || typeof document.contentHtml !== 'string') {
    throw new Error('data/source/blog.json 结构与预期不符，已停止保存。');
  }
  if (typeof input.title === 'string') document.title = input.title;
  if (typeof input.metaTitle === 'string') document.metaTitle = input.metaTitle;
  if (typeof input.description === 'string') document.description = input.description;
  if (typeof input.contentHtml === 'string') document.contentHtml = input.contentHtml;
  return serializeJson(document, raw);
}

function utf8ToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

type GitHubContext = {
  token: string;
  repository: string;
  branch: string;
  apiBase: string;
  headers: Record<string, string>;
};

type GitHubTreeEntry = {
  path?: string;
  mode?: string;
  type?: string;
  sha?: string;
};

function getGitHubContext(): GitHubContext {
  const token = process.env.DRONEX_GITHUB_TOKEN;
  if (!token) throw new Error('线上源码保存尚未配置 DRONEX_GITHUB_TOKEN。请先在 Cloudflare Worker Secrets 中配置 GitHub Token。');

  const repository = process.env.DRONEX_GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY;
  const branch = process.env.DRONEX_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('DRONEX_GITHUB_REPOSITORY 配置无效。');
  if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith('/') || branch.endsWith('/') || branch.includes('..')) {
    throw new Error('DRONEX_GITHUB_BRANCH 配置无效。');
  }

  return {
    token,
    repository,
    branch,
    apiBase: `https://api.github.com/repos/${repository}`,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'DRONEX-Source-Editor',
    },
  };
}

async function githubApi<T>(context: GitHubContext, url: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const requestPath = new URL(url).pathname.replace(`/repos/${context.repository}`, '/repos/{repository}');
  const response = await fetch(url, { ...init, headers: { ...context.headers, ...(init?.headers ?? {}) } });
  const requestId = response.headers.get('x-github-request-id');
  const payload = await response.json().catch(() => ({})) as { message?: string } & T;
  if (!response.ok) {
    const detail = typeof payload.message === 'string' ? payload.message : 'GitHub 未提供错误详情';
    const trace = requestId ? `；Request-ID: ${requestId}` : '';
    throw new Error(`GitHub 源码操作失败（HTTP ${response.status}，${method} ${requestPath}${trace}）：${detail.slice(0, 400)}`);
  }
  return payload;
}

function githubBranchRefUrl(context: GitHubContext): string {
  const encodedBranch = context.branch.split('/').map(encodeURIComponent).join('/');
  return `${context.apiBase}/git/ref/heads/${encodedBranch}`;
}

function githubBranchUpdateUrl(context: GitHubContext): string {
  const encodedBranch = context.branch.split('/').map(encodeURIComponent).join('/');
  return `${context.apiBase}/git/refs/heads/${encodedBranch}`;
}

async function getGitHubFileState(context: GitHubContext, relativeFile: string): Promise<{
  headSha: string;
  treeSha: string;
  blobSha: string;
}> {
  const ref = await githubApi<{ object?: { sha?: string } }>(context, githubBranchRefUrl(context));
  const headSha = ref.object?.sha;
  if (!headSha) throw new Error(`GitHub 未返回分支 ${context.branch} 的最新提交 SHA。`);

  const commit = await githubApi<{ tree?: { sha?: string } }>(
    context,
    `${context.apiBase}/git/commits/${encodeURIComponent(headSha)}`,
  );
  const treeSha = commit.tree?.sha;
  if (!treeSha) throw new Error('GitHub 未返回当前提交的目录树 SHA。');

  const tree = await githubApi<{ truncated?: boolean; tree?: GitHubTreeEntry[] }>(
    context,
    `${context.apiBase}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
  );
  if (tree.truncated) throw new Error('GitHub 仓库目录树过大，无法安全确认目标文件位置，已停止保存。');
  const entry = (tree.tree ?? []).find((item) => item.path === relativeFile && item.type === 'blob');
  if (!entry?.sha) {
    throw new Error(`GitHub 仓库 ${context.repository} 的 ${relativeFile} 尚不存在。请先将新版 DRONEX 源码同步到该仓库。`);
  }

  return { headSha, treeSha, blobSha: entry.sha };
}

async function readGitHubSource(relativeFile: string): Promise<{ content: string; sha: string }> {
  const context = getGitHubContext();
  const state = await getGitHubFileState(context, relativeFile);
  const blob = await githubApi<{ content?: string; encoding?: string }>(
    context,
    `${context.apiBase}/git/blobs/${encodeURIComponent(state.blobSha)}`,
  );
  if (blob.encoding !== 'base64' || typeof blob.content !== 'string') {
    throw new Error(`GitHub 未返回可读取的源码 Blob：${relativeFile}`);
  }
  const binary = atob(blob.content.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return { content: new TextDecoder().decode(bytes), sha: state.blobSha };
}

async function saveToGitHub(target: SaveTarget) {
  const context = getGitHubContext();
  const state = await getGitHubFileState(context, target.file);

  if (target.expectedSha && target.expectedSha !== state.blobSha) {
    throw new Error('源码已被其他操作更新，本次保存未提交。请重新载入页面后再保存，避免覆盖他人的修改。');
  }

  const blob = await githubApi<{ sha?: string }>(context, `${context.apiBase}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content: utf8ToBase64(target.content), encoding: 'base64' }),
  });
  if (!blob.sha) throw new Error('GitHub 未返回新源码 Blob SHA，已停止保存。');

  const tree = await githubApi<{ sha?: string }>(context, `${context.apiBase}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({
      base_tree: state.treeSha,
      tree: [{ path: target.file, mode: '100644', type: 'blob', sha: blob.sha }],
    }),
  });
  if (!tree.sha) throw new Error('GitHub 未返回新目录树 SHA，已停止保存。');

  const commit = await githubApi<{ sha?: string; html_url?: string }>(context, `${context.apiBase}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({
      message: `Update DRONEX source: ${target.file}`,
      tree: tree.sha,
      parents: [state.headSha],
    }),
  });
  if (!commit.sha) throw new Error('GitHub 未返回新提交 SHA，已停止更新分支。');

  // A normal (non-force) ref update rejects a concurrent non-fast-forward write.
  await githubApi<{ ref?: string }>(context, githubBranchUpdateUrl(context), {
    method: 'PATCH',
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });

  return {
    repository: context.repository,
    branch: context.branch,
    commit: commit.sha,
    commitUrl: commit.html_url ?? `https://github.com/${context.repository}/commit/${commit.sha}`,
  };
}

async function persistSource(target: SaveTarget, request: NextRequest) {
  if (process.env.NODE_ENV === 'development' && isLocalRequest(request)) {
    const backup = await backupAndWrite(target.file, target.content);
    return { ok: true, mode: 'local', file: target.file, backup };
  }

  const github = await saveToGitHub(target);
  return { ok: true, mode: 'github', file: target.file, ...github };
}

export async function POST(request: NextRequest) {
  try {
    const authorization = await authorizeAdminRequest(request);
    if (!authorization.ok) {
      return responseError(authorization.message, authorization.status);
    }

    const body = await request.json() as JsonRecord;
    let target: SaveTarget;
    const root = process.cwd();

    if (body.action === 'save-home') {
      if (typeof body.contentHtml !== 'string' || body.contentHtml.length > 4_000_000) {
        return responseError('首页源码内容无效或超过 4 MB。', 400);
      }
      const relativeFile = HOME_FILE;
      if (process.env.NODE_ENV === 'development' && isLocalRequest(request)) {
        const file = path.join(root, relativeFile);
        const raw = await readFile(file, 'utf8');
        const home = JSON.parse(raw) as JsonRecord;
        home.contentHtml = body.contentHtml;
        target = { file: relativeFile, content: serializeJson(home, raw) };
      } else {
        // Online saves fetch the current JSON from GitHub before applying the same edit.
        const current = await readGitHubSource(relativeFile);
        const home = JSON.parse(current.content) as JsonRecord;
        home.contentHtml = body.contentHtml;
        target = { file: relativeFile, content: serializeJson(home, current.content), expectedSha: current.sha };
      }
    } else if (body.action === 'save-home-section') {
      if (typeof body.sectionId !== 'string' || typeof body.sectionHtml !== 'string' || body.sectionHtml.length > 4_000_000) {
        return responseError('首页模块内容无效。', 400);
      }
      const relativeFile = HOME_FILE;
      const current = await readSourceForEdit(relativeFile, request);
      const home = JSON.parse(current.content) as JsonRecord;
      if (typeof home.contentHtml !== 'string') throw new Error('home.json 缺少 contentHtml。');
      home.contentHtml = replaceHomeSection(home.contentHtml, body.sectionId, body.sectionHtml);
      target = { file: relativeFile, content: serializeJson(home, current.content), ...(current.sha ? { expectedSha: current.sha } : {}) };
    } else if (body.action === 'save-blog-index') {
      if (typeof body.path !== 'string') return responseError('Guides 页面路径缺失。', 400);
      const current = await readSourceForEdit(BLOG_INDEX_FILE, request);
      target = {
        file: BLOG_INDEX_FILE,
        content: updateBlogIndexRecord(current.content, body.path, body.values),
        ...(current.sha ? { expectedSha: current.sha } : {}),
      };
    } else if (body.action === 'save-page') {
      if (typeof body.kind !== 'string' || !Object.prototype.hasOwnProperty.call(RECORD_FILES, body.kind)) {
        return responseError('不支持的页面类型。', 400);
      }
      const kind = body.kind as EditorKind;
      if (typeof body.path !== 'string') return responseError('页面路径缺失。', 400);
      const relativeFile = RECORD_FILES[kind];
      const current = await readSourceForEdit(relativeFile, request);
      target = {
        file: relativeFile,
        content: updatePageRecord(current.content, kind, body.path, body.values),
        ...(current.sha ? { expectedSha: current.sha } : {}),
      };
    } else {
      return responseError('不支持的源码保存操作。', 400);
    }

    const result = await persistSource(target, request);
    return NextResponse.json(result);
  } catch (error) {
    return responseError(error instanceof Error ? error.message : '源码保存失败。', 500);
  }
}

async function readSourceForEdit(relativeFile: string, request: NextRequest): Promise<{ content: string; sha?: string }> {
  if (process.env.NODE_ENV === 'development' && isLocalRequest(request)) {
    return { content: await readFile(path.join(process.cwd(), relativeFile), 'utf8') };
  }
  return readGitHubSource(relativeFile);
}
