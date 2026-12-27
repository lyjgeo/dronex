const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const target = path.join(process.cwd(), 'src', 'components', 'admin', 'page-editor.tsx');
const expectedSha256 = 'ad21a319a6da52f7facac6a2a2a4c10c16c8da64dec366be2e7bbea0636e358f';

if (!fs.existsSync(target)) {
  console.error('停止：未找到 src/components/admin/page-editor.tsx。请在 DRONEX 项目根目录运行。');
  process.exit(1);
}

const original = fs.readFileSync(target, 'utf8');
const actualSha256 = crypto.createHash('sha256').update(original, 'utf8').digest('hex');
if (actualSha256 !== expectedSha256) {
  console.error('停止：page-editor.tsx 与本次检查的源码版本不一致。没有修改任何文件。');
  console.error(`当前 SHA-256：${actualSha256}`);
  console.error(`要求 SHA-256：${expectedSha256}`);
  process.exit(1);
}

const helperAnchor = `function makePageForm(source: ContentRecord, override?: PageContentOverride): PageContentOverride {`;
const loadAnchor = `      const html = savedModuleOverride?.contentHtml ?? extractHomepageSection(selected.moduleId);`;
const dirtyAnchor = `      : moduleHtml !== (savedModuleOverride?.contentHtml ?? (selected.moduleId ? extractHomepageSection(selected.moduleId) : ''))`;

const counts = [
  ['helper insertion anchor', original.split(helperAnchor).length - 1],
  ['module load expression', original.split(loadAnchor).length - 1],
  ['dirty comparison expression', original.split(dirtyAnchor).length - 1],
];
if (counts.some(([, count]) => count !== 1)) {
  console.error('停止：源码锚点数量不符合预期，没有修改任何文件。');
  for (const [name, count] of counts) console.error(`${name}: ${count}`);
  process.exit(1);
}

const helper = `function getHomepageSectionContent(\n  sectionId: string,\n  override?: HomepageSectionOverride,\n): string {\n  const savedHtml = override?.contentHtml;\n  // Empty overrides can be left behind by an earlier failed extraction.\n  // They must not mask the real section stored in home.json.\n  return typeof savedHtml === 'string' && savedHtml.trim().length > 0\n    ? savedHtml\n    : extractHomepageSection(sectionId);\n}\n\n`;

let updated = original.replace(helperAnchor, helper + helperAnchor);
updated = updated.replace(loadAnchor, `      const html = getHomepageSectionContent(selected.moduleId, savedModuleOverride);`);
updated = updated.replace(dirtyAnchor, `      : moduleHtml !== (selected.moduleId ? getHomepageSectionContent(selected.moduleId, savedModuleOverride) : '')`);

if (updated === original || !updated.includes('getHomepageSectionContent(selected.moduleId, savedModuleOverride)')) {
  console.error('停止：修复结果校验失败，没有写入文件。');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = `${target}.bak-thermal-editor-consolidated-${stamp}`;
const temp = `${target}.tmp-${process.pid}`;

try {
  fs.copyFileSync(target, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(temp, updated, 'utf8');
  fs.renameSync(temp, target);
} catch (error) {
  if (fs.existsSync(temp)) fs.unlinkSync(temp);
  console.error('修改失败。原文件未被覆盖；如已创建备份，备份文件仍保留。');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

console.log('修复完成：空的首页模块覆盖内容不再遮蔽 home.json 中的原始 HTML。');
console.log('修改文件：src/components/admin/page-editor.tsx');
console.log(`自动备份：${path.basename(backup)}`);
console.log('未修改首页 HTML、前台运行组件、数据库、商品数据或其他模块。');
