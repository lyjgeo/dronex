const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = process.cwd();
const relative = 'src/components/admin/page-editor.tsx';
const file = path.join(root, relative);
const expectedProject = 'dronex-storefront';

function stop(message) {
  console.error(`停止：${message}`);
  process.exit(1);
}

if (!fs.existsSync(path.join(root, 'package.json'))) stop('当前目录没有 package.json。请在 D:\\Projects\\dronex 项目根目录运行。');
let pkg;
try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); }
catch { stop('package.json 无法解析。'); }
if (pkg.name !== expectedProject) stop(`项目标识不匹配：${pkg.name || '(空)'}。没有修改文件。`);
if (!fs.existsSync(file)) stop(`找不到目标文件：${relative}。没有修改文件。`);

const before = fs.readFileSync(file, 'utf8');
const oldText = '.then(() => clearLegacyHomepageSection(selected.moduleId))';
const newText = '.then(() => clearLegacyHomepageSection(selected.moduleId as string))';
const count = before.split(oldText).length - 1;
if (count !== 1) {
  if (before.includes(newText)) stop('目标修复似乎已经存在；文件未修改。请直接运行 pnpm.cmd ts-check 验证。');
  stop(`预期找到唯一错误代码片段，实际找到 ${count} 处。文件未修改。`);
}
if (!before.includes("if (selected.kind === 'home-module' && selected.moduleId)")) stop('缺少对应的 home-module 非空判断，无法确认类型断言安全。文件未修改。');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = path.join(root, '..', 'dronex-source-backups', `ts2345-fix-${stamp}`, relative);
fs.mkdirSync(path.dirname(backup), { recursive: true });
fs.copyFileSync(file, backup);

const after = before.replace(oldText, newText);
fs.writeFileSync(file, after, 'utf8');
console.log(`已修复：${relative}`);
console.log(`自动备份：${backup}`);
console.log('正在运行 pnpm.cmd ts-check ...');
const result = spawnSync('pnpm.cmd', ['ts-check'], { cwd: root, stdio: 'inherit', shell: true });
if (result.error) stop(`源码已修复，但无法启动 TypeScript 检查：${result.error.message}。备份位于 ${backup}`);
if (result.status !== 0) stop(`源码已修复，但 TypeScript 检查未通过（退出码 ${result.status}）。备份位于 ${backup}`);
console.log('TypeScript 检查通过。');
