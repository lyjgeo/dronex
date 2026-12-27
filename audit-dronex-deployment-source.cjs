const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = process.cwd();
const expectedName = 'dronex-storefront';
const files = [
  'package.json',
  'cloudflare.config.ts',
  'vite.config.ts',
  'vite.config.js',
  'wrangler.toml',
  'wrangler.json',
  'wrangler.jsonc',
  '.github/workflows/deploy-dronex-storefront.yml',
  'src/app/api/admin/source/route.ts',
];
function run(args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch (e) { return `不可用：${(e.stderr || e.message || '').toString().trim().split(/\r?\n/)[0]}`; }
}
function safeRemote(value) {
  return value.replace(/(https?:\/\/)[^/@]+:[^/@]+@/gi, '$1[已隐藏凭据]@');
}
function redactLine(line) {
  if (/token|secret|password|private.?key|api.?key|credential/i.test(line)) {
    return line.replace(/([=:]\s*)(["']?)[^"'\s,}]+/g, '$1[已隐藏]');
  }
  return line;
}
console.log('========== DRONEX 部署源码只读审计 ==========');
console.log('项目目录：' + root);
console.log('package.json：' + (fs.existsSync(path.join(root, 'package.json')) ? '存在' : '缺失'));
if (fs.existsSync(path.join(root, 'package.json'))) {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    console.log('项目名称：' + (p.name || '(未设置)'));
    console.log('部署脚本：' + (p.scripts?.['deploy:vinext'] || '(未设置)'));
    console.log('Vinext 版本范围：' + (p.dependencies?.['@vinext/cloudflare'] || p.devDependencies?.['@vinext/cloudflare'] || '(未设置)'));
  } catch { console.log('package.json：无法解析'); }
}
console.log('\n--- Git 状态 ---');
console.log('Git 根目录：' + run(['rev-parse', '--show-toplevel']));
console.log('当前分支：' + run(['branch', '--show-current']));
console.log('远程仓库：\n' + safeRemote(run(['remote', '-v'])));
console.log('工作区状态：\n' + run(['status', '--short']));
console.log('\n--- 部署配置文件 ---');
for (const rel of files) {
  const full = path.join(root, rel);
  console.log(`${rel}: ${fs.existsSync(full) ? '存在' : '不存在'}`);
  if (!fs.existsSync(full)) continue;
  if (rel === 'package.json') continue;
  if (/\.(ts|toml|jsonc?|yml)$/.test(rel)) {
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    const selected = lines.filter(line => /name\s*:|accountId|compatibilityDate|compatibilityFlags|nodejs_compat|deploy|worker|secret|binding|main\s*=|entrypoint|\.\/src|\.\/dist/i.test(line));
    console.log(selected.slice(0, 70).map(redactLine).join('\n') || '(无匹配配置行)');
  }
}
console.log('\n--- 环境文件（只显示文件名和变量名，不显示值）---');
for (const rel of ['.env', '.env.local', '.env.production', '.env.production.local', '.dev.vars', '.dev.vars.production']) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  const keys = fs.readFileSync(full, 'utf8').split(/\r?\n/).map(line => line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1]).filter(Boolean);
  console.log(`${rel}: ${keys.join(', ') || '(没有可识别变量)'}`);
}
console.log('\n--- 关键源码文件 ---');
for (const rel of ['data/source/home.json', 'data/pages/index.json', 'data/policies/index.json', 'data/articles/index.json', 'data/products/index.json', 'data/collections/index.json']) {
  console.log(`${rel}: ${fs.existsSync(path.join(root, rel)) ? '存在' : '不存在'}`);
}
console.log('\n审计完成：此脚本只读取信息，没有修改文件、Git 或 Cloudflare 配置。');
