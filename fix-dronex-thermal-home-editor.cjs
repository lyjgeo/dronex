'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = process.cwd();
const changes = [
  {
    file: 'src/components/admin/page-editor.tsx',
    expected: '57f3bbbf3b72078829d2486ecece92abe41d1fb9902570b629a3de9660730465',
    replace(oldText, newText, source) {
      const before = `function extractHomepageSection(sectionId: string): string {\n  if (typeof window === 'undefined') return '';\n  const parsed = new DOMParser().parseFromString(home.contentHtml, 'text/html');\n  return parsed.getElementById(sectionId)?.outerHTML ?? '';\n}`;
      const after = `function extractHomepageSection(sectionId: string): string {\n  if (typeof window === 'undefined') return '';\n  const parsed = new DOMParser().parseFromString(home.contentHtml, 'text/html');\n  const element = sectionId === 'sq-hero'\n    ? parsed.querySelector<HTMLElement>('section.sq-hero')\n    : parsed.getElementById(sectionId);\n  return element?.outerHTML ?? '';\n}`;
      if (!source.includes(before)) throw new Error('首页模块提取函数与预期版本不一致');
      return source.replace(before, after);
    }
  },
  {
    file: 'src/components/source-page.tsx',
    expected: 'fda948a2b5807512d14668cbe428d2c77c72812a47c6e09a85193035a18338d4',
    replace(oldText, newText, source) {
      const before = `      const existing = Array.from(parsed.body.querySelectorAll<HTMLElement>('[id]'))\n        .find((element) => element.id === sectionId);\n\n      if (!existing) continue;`;
      const after = `      const existing = sectionId === 'sq-hero'\n        ? parsed.body.querySelector<HTMLElement>('section.sq-hero')\n        : Array.from(parsed.body.querySelectorAll<HTMLElement>('[id]'))\n            .find((element) => element.id === sectionId);\n\n      if (!existing) continue;`;
      if (!source.includes(before)) throw new Error('首页模块替换定位代码与预期版本不一致');
      let result = source.replace(before, after);
      const beforeCheck = `      if (replacement.id !== sectionId) continue;`;
      const afterCheck = `      if (sectionId === 'sq-hero' ? !replacement.classList.contains('sq-hero') : replacement.id !== sectionId) continue;`;
      if (!result.includes(beforeCheck)) throw new Error('首页模块替换校验代码与预期版本不一致');
      result = result.replace(beforeCheck, afterCheck);
      return result;
    }
  }
];
const prepared = [];
for (const item of changes) {
  const full = path.join(root, item.file);
  if (!fs.existsSync(full)) throw new Error(`文件不存在：${item.file}`);
  const source = fs.readFileSync(full, 'utf8');
  const hash = crypto.createHash('sha256').update(source).digest('hex');
  if (hash !== item.expected) {
    console.error(`未修改任何文件：${item.file} 当前版本与补丁依据不一致。`);
    process.exit(1);
  }
  prepared.push({ ...item, full, source, output: item.replace('', '', source) });
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backups = [];
const temps = [];
try {
  for (const item of prepared) {
    const backup = `${item.full}.bak-thermal-editor-${stamp}`;
    const temp = `${item.full}.tmp-thermal-editor-${process.pid}`;
    fs.copyFileSync(item.full, backup, fs.constants.COPYFILE_EXCL);
    backups.push({ full: item.full, backup });
    fs.writeFileSync(temp, item.output, 'utf8');
    temps.push({ full: item.full, temp });
  }
  for (const item of temps) fs.renameSync(item.temp, item.full);
  console.log('已修复 Thermal imaging · Public safety 首页模块定位。');
  console.log('现在编辑器会读取 .sq-hero 实际 HTML，并将保存内容替换回首页原位置。');
  console.log('备份文件：');
  for (const item of backups) console.log(` - ${path.relative(root, item.backup)}`);
  console.log('修改文件：');
  for (const item of prepared) console.log(` - ${item.file}`);
} catch (error) {
  for (const item of temps) { try { if (fs.existsSync(item.temp)) fs.unlinkSync(item.temp); } catch {} }
  for (const item of backups.reverse()) {
    try { fs.copyFileSync(item.backup, item.full); } catch (rollbackError) { console.error('回滚失败：', item.full, rollbackError); }
  }
  console.error('补丁应用失败：', error && error.stack ? error.stack : error);
  process.exit(1);
}
