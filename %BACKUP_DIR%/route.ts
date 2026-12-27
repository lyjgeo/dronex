import { NextRequest, NextResponse } from 'next/server';
import { copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HOME_FILE = 'data/source/home.json';
const RECORD_FILES = {
  page: 'data/pages/index.json',
  policy: 'data/policies/index.json',
  article: 'data/articles/index.json',
  product: 'data/products/index.json',
  collection: 'data/collections/index.json',
} as const;

const DEFAULT_GITHUB_REPOSITORY = 'lyjgeo/dronex';
const DEFAULT_GITHUB_BRANCH = 'main';
const GITHUB_CONTENT_LIMIT_BYTES = 900_000;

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

async function authorizeAdminRequest(request: NextRequest): Promise<boolean> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const authorization = request.headers.get('authorization');

  // Keep the existing local-only development mode for projects without Supabase.
  if (!supabaseUrl || !supabaseKey) {
    return process.env.NODE_ENV === 'development' && isLocalRequest(request);
  }

  if (!authorization?.startsWith('Bearer ')) return false;
  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) return false;

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) return false;

  const { data: roles, error: rolesError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id);

  return !rolesError && (roles ?? []).some(
    (entry: { role?: string }) => entry.role === 'admin' || entry.role === 'super_admin',
  );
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

function utf8ToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function saveToGitHub(target: SaveTarget) {
  const token = process.env.DRONEX_GITHUB_TOKEN;
  if (!token) throw new Error('线上源码保存尚未配置 DRONEX_GITHUB_TOKEN。请先在 Cloudflare Worker Secrets 中配置 GitHub Token。');

  const repository = process.env.DRONEX_GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY;
  const branch = process.env.DRONEX_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) throw new Error('DRONEX_GITHUB_REPOSITORY 配置无效。');
  if (!/^[A-Za-z0-9._/-]+$/.test(branch)) throw new Error('DRONEX_GITHUB_BRANCH 配置无效。');

  const byteLength = new TextEncoder().encode(target.content).byteLength;
  if (byteLength > GITHUB_CONTENT_LIMIT_BYTES) {
    throw new Error('该源码文件超过 GitHub 在线内容接口的安全保存上限（约 900 KB），本次没有提交任何修改。');
  }

  const apiBase = `https://api.github.com/repos/${repository}/contents/${target.file.split('/').map(encodeURIComponent).join('/')}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
    'User-Agent': 'DRONEX-Source-Editor',
  };

  let expectedSha = target.expectedSha;
  if (!expectedSha) {
    const currentResponse = await fetch(`${apiBase}?ref=${encodeURIComponent(branch)}`, { method: 'GET', headers });
    if (currentResponse.status === 404) {
      throw new Error(`GitHub 仓库 ${repository} 的 ${target.file} 尚不存在。请先将新版 DRONEX 源码同步到该仓库，再使用线上源码保存。`);
    }
    if (!currentResponse.ok) {
      const detail = await currentResponse.text();
      throw new Error(`读取 GitHub 源码失败（HTTP ${currentResponse.status}）：${detail.slice(0, 500)}`);
    }
    const current = await currentResponse.json() as { sha?: string };
    expectedSha = current.sha;
  }
  if (!expectedSha) throw new Error('GitHub 未返回当前源码版本 SHA，已停止保存。');

  const updateResponse = await fetch(apiBase, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `Update DRONEX source: ${target.file}`,
      content: utf8ToBase64(target.content),
      sha: expectedSha,
      branch,
    }),
  });
  const updateResult = await updateResponse.json().catch(() => ({})) as {
    message?: string;
    commit?: { sha?: string; html_url?: string };
  };
  if (!updateResponse.ok) {
    throw new Error(`提交 GitHub 源码失败（HTTP ${updateResponse.status}）：${updateResult.message || 'GitHub 未提供错误详情'}`);
  }
  return {
    repository,
    branch,
    commit: updateResult.commit?.sha ?? null,
    commitUrl: updateResult.commit?.html_url ?? null,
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
    if (!(await authorizeAdminRequest(request))) {
      return responseError('没有源码保存权限。请使用具有 admin 或 super_admin 角色的账号登录。', 403);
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

async function readGitHubSource(relativeFile: string): Promise<{ content: string; sha: string }> {
  const token = process.env.DRONEX_GITHUB_TOKEN;
  if (!token) throw new Error('线上源码保存尚未配置 DRONEX_GITHUB_TOKEN。请先在 Cloudflare Worker Secrets 中配置 GitHub Token。');
  const repository = process.env.DRONEX_GITHUB_REPOSITORY || DEFAULT_GITHUB_REPOSITORY;
  const branch = process.env.DRONEX_GITHUB_BRANCH || DEFAULT_GITHUB_BRANCH;
  const url = `https://api.github.com/repos/${repository}/contents/${relativeFile.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'DRONEX-Source-Editor',
    },
  });
  if (response.status === 404) throw new Error(`GitHub 仓库 ${repository} 的 ${relativeFile} 尚不存在。请先同步新版源码。`);
  if (!response.ok) throw new Error(`读取 GitHub 文件 ${relativeFile} 失败（HTTP ${response.status}）。`);
  const result = await response.json() as { content?: string; encoding?: string; sha?: string };
  if (result.encoding !== 'base64' || typeof result.content !== 'string' || typeof result.sha !== 'string') {
    throw new Error(`GitHub 未返回可读取的源码文件：${relativeFile}`);
  }
  const binary = atob(result.content.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return { content: new TextDecoder().decode(bytes), sha: result.sha };
}

async function readSourceForEdit(relativeFile: string, request: NextRequest): Promise<{ content: string; sha?: string }> {
  if (process.env.NODE_ENV === 'development' && isLocalRequest(request)) {
    return { content: await readFile(path.join(process.cwd(), relativeFile), 'utf8') };
  }
  return readGitHubSource(relativeFile);
}
