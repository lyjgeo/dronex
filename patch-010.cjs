const fs = require('fs');
const path = require('path');

const root = process.cwd();
const changes = [];

function readFile(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) throw new Error('文件不存在：' + file);
  const raw = fs.readFileSync(full, 'utf8');
  return {
    raw,
    eol: raw.includes('\r\n') ? '\r\n' : '\n',
    text: raw.replace(/\r\n/g, '\n')
  };
}

function replaceOnce(file, source, oldText, newText, label) {
  const count = source.split(oldText).length - 1;
  if (count !== 1) {
    throw new Error(file + '：' + label + ' 匹配次数为 ' + count + '，停止修改');
  }
  return source.replace(oldText, newText);
}

function addChange(file, oldText, newText, eol) {
  changes.push({ file, oldText, newText: newText.replace(/\n/g, eol) });
}

// 1. admin-provider：管理员读取完整数据，其他用户只读取公开数据。
{
  const file = 'src/components/admin-provider.tsx';
  const data = readFile(file);
  const start = '  useEffect(() => {\n    let active = true;';
  const end = '  }, []);';
  const i = data.text.indexOf(start);
  if (i < 0 || data.text.indexOf(start, i + 1) >= 0) {
    throw new Error(file + '：加载 effect 起始位置不唯一');
  }
  const j = data.text.indexOf(end, i + start.length);
  if (j < 0) throw new Error(file + '：加载 effect 结束位置不存在');

  const replacement = `  useEffect(() => {
    let active = true;
    void (async () => {
      const supabase = getSupabaseClient();
      if (supabase) {
        setDataSource('supabase');

        // Fail closed: only verified administrators can read private state.
        let isAdmin = false;
        const { data: userData, error: userError } = await supabase.auth.getUser();

        if (!userError && userData.user) {
          const { data: roles, error: rolesError } = await supabase
            .from('user_roles')
            .select('role')
            .eq('user_id', userData.user.id);

          isAdmin = !rolesError && (roles ?? []).some(
            (entry) => entry.role === 'admin' || entry.role === 'super_admin',
          );
        }

        if (!active) return;

        if (isAdmin) {
          const { data, error } = await supabase
            .from('storefront_admin_state')
            .select('state')
            .eq('singleton', true)
            .maybeSingle();

          if (error) throw new Error(\`Supabase 管理数据读取失败：\${error.message}\`);
          if (!active) return;

          setState(data?.state ? sanitizeAdminState(data.state as unknown) : createDefaultAdminState());
        } else {
          const { data, error } = await supabase.rpc('get_storefront_public_state');

          if (error) throw new Error(\`Supabase 公开店铺数据读取失败：\${error.message}\`);
          if (!active) return;

          setState(data ? sanitizeAdminState(data as unknown) : createDefaultAdminState());
        }
      } else {
        setDataSource('local');
        const localState = await localAdminRepository.load();
        if (!active) return;
        setState(localState);
      }

      if (active) {
        setStorageError(null);
        setIsLoaded(true);
      }
    })().catch((error: unknown) => {
      if (!active) return;
      if (getSupabaseClient()) {
        setDataSource('supabase');
        setState(createDefaultAdminState());
      }
      setStorageError(error instanceof Error ? error.message : '读取店铺数据失败。');
      setIsLoaded(true);
    });

    const handleStorage = (event: StorageEvent) => {
      if (getSupabaseClient() || event.key !== ADMIN_STORAGE_KEY) return;
      try {
        setState(event.newValue ? sanitizeAdminState(JSON.parse(event.newValue) as unknown) : createDefaultAdminState());
      } catch {
        setState(createDefaultAdminState());
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
    };
  }, []);`;

  const next = data.text.slice(0, i) + replacement + data.text.slice(j + end.length);
  addChange(file, data.raw, next.replace(/\n/g, data.eol), data.eol);
}

// 2. storefront-state：前台不再直接查询完整后台表。
{
  const file = 'src/lib/admin/storefront-state.ts';
  const data = readFile(file);
  let next = data.text;

  next = replaceOnce(
    file,
    next,
    `  const { data, error } = await supabase
    .from('storefront_admin_state')
    .select('state')
    .eq('singleton', true)
    .maybeSingle();`,
    `  const { data, error } = await supabase.rpc('get_storefront_public_state');`,
    '公开数据查询'
  );

  next = replaceOnce(
    file,
    next,
    '    throw new Error(\`Supabase product data could not be loaded: \${error.message}\`);',
    '    throw new Error(\`Supabase public storefront data could not be loaded: \${error.message}\`);',
    '错误提示'
  );

  next = replaceOnce(
    file,
    next,
    '    state: data?.state ? sanitizeAdminState(data.state as unknown) : createDefaultAdminState(),',
    '    state: data ? sanitizeAdminState(data as unknown) : createDefaultAdminState(),',
    '公开数据解析'
  );

  addChange(file, data.raw, next, data.eol);
}

// 3. source-page：将完整 section 覆盖真正应用到页面，并支持 reset 恢复。
{
  const file = 'src/components/source-page.tsx';
  const data = readFile(file);
  let next = data.text;

  next = replaceOnce(
    file,
    next,
    "import { useEffect, useRef } from 'react';",
    "import { useEffect, useRef, useState } from 'react';",
    'React hooks import'
  );

  next = replaceOnce(
    file,
    next,
    '  const contentHtml = pageOverride?.contentHtml ?? document.contentHtml;',
    `  const contentHtml = pageOverride?.contentHtml ?? document.contentHtml;
  const [renderedContentHtml, setRenderedContentHtml] = useState(contentHtml);

  useEffect(() => {
    if (!isLoaded || typeof DOMParser === 'undefined') return;

    const overrides = Object.entries(state.homepageSectionOverrides);
    if (overrides.length === 0) {
      setRenderedContentHtml(contentHtml);
      return;
    }

    const parsed = new DOMParser().parseFromString(contentHtml, 'text/html');
    let changed = false;

    for (const [sectionId, override] of overrides) {
      if (!override?.contentHtml) continue;

      const existing = Array.from(parsed.body.querySelectorAll<HTMLElement>('[id]'))
        .find((element) => element.id === sectionId);

      if (!existing) continue;

      const replacementDocument = new DOMParser().parseFromString(
        override.contentHtml,
        'text/html',
      );
      const replacement = replacementDocument.body.firstElementChild;

      if (!(replacement instanceof HTMLElement)) continue;
      if (replacement.id !== sectionId) continue;

      existing.replaceWith(replacement);
      changed = true;
    }

    setRenderedContentHtml(changed ? parsed.body.innerHTML : contentHtml);
  }, [contentHtml, isLoaded, state.homepageSectionOverrides]);`,
    '首页模块覆盖逻辑'
  );

  next = replaceOnce(
    file,
    next,
    '        dangerouslySetInnerHTML={{ __html: contentHtml }}',
    '        dangerouslySetInnerHTML={{ __html: renderedContentHtml }}',
    '页面 HTML 输出'
  );

  addChange(file, data.raw, next, data.eol);
}

// 全部检查通过后才备份和写入。
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(root, '.dronex-backup-010-' + stamp);

for (const item of changes) {
  const backup = path.join(backupDir, item.file);
  fs.mkdirSync(path.dirname(backup), { recursive: true });
  fs.writeFileSync(backup, item.oldText, 'utf8');
}

const written = [];

try {
  for (const item of changes) {
    const target = path.join(root, item.file);
    const temp = target + '.patch-010-tmp';
    fs.writeFileSync(temp, item.newText, 'utf8');
    fs.renameSync(temp, target);
    written.push(item);
  }
} catch (error) {
  for (const item of written.reverse()) {
    fs.writeFileSync(path.join(root, item.file), item.oldText, 'utf8');
  }
  throw error;
}

console.log('');
console.log('010 本地源码修复成功：');
for (const item of changes) console.log('  ' + item.file);
console.log('');
console.log('原文件备份：' + backupDir);
console.log('没有执行 Git、推送或部署。');
