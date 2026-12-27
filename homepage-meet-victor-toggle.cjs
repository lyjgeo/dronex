'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = process.cwd();
const target = path.join(root, 'src/components/admin/homepage.tsx');
const sourceData = path.join(root, 'data/source/home.json');
const relative = 'src/components/admin/homepage.tsx';

function stop(message) {
  console.error(`\n停止：${message}`);
  process.exit(1);
}
if (!fs.existsSync(target)) stop(`找不到 ${relative}，请确认当前目录是 D:\\Projects\\dronex。`);
if (!fs.existsSync(sourceData)) stop('找不到 data/source/home.json，未修改任何文件。');

let code = fs.readFileSync(target, 'utf8');
if (code.includes('DRONEX_MEET_VICTOR_VISIBILITY_CONTROL')) {
  console.log('首页装修中的 Meet Victor Li 隐藏开关已经安装，无需重复修改。');
  process.exit(0);
}

const replacements = [
  {
    before: "import { useEffect, useState } from 'react';",
    after: "import { useEffect, useState } from 'react';\nimport homeData from '../../../data/source/home.json';",
    label: '首页源内容导入',
  },
  {
    before: 'const { state, isLoaded, updateHomepage, resetHomepage, saveStatus, storageError } = useAdmin();',
    after: 'const { state, isLoaded, updateHomepage, resetHomepage, updateHomepageSection, saveStatus, storageError } = useAdmin();',
    label: '首页模块保存方法',
  },
  {
    before: '  if (!isLoaded) return <div className="dx-admin-loading">',
    after: `  if (!isLoaded) return <div className="dx-admin-loading">
  // DRONEX_MEET_VICTOR_VISIBILITY_CONTROL
  const meetVictorOverride = state.homepageSectionOverrides['meet-jack-li'];
  const meetVictorHtml = meetVictorOverride?.contentHtml ?? (homeData as { contentHtml: string }).contentHtml;
  const meetVictorHidden = /data-dx-editor-state=["']hidden["']/.test(meetVictorHtml);
  const toggleMeetVictorVisibility = () => {
    const parsed = new DOMParser().parseFromString(meetVictorHtml, 'text/html');
    const section = parsed.body.querySelector<HTMLElement>('#meet-jack-li');
    if (!section) {
      window.alert('没有找到首页 Meet Victor Li 内容，未作任何修改。');
      return;
    }
    if (meetVictorHidden) section.removeAttribute('data-dx-editor-state');
    else section.setAttribute('data-dx-editor-state', 'hidden');
    updateHomepageSection('meet-jack-li', { contentHtml: section.outerHTML });
  };`,
    label: '隐藏开关逻辑',
  },
  {
    before: '      <section className="dx-admin-card dx-admin-form-card">',
    after: `      <section className="dx-admin-card dx-admin-form-card" data-dx-meet-victor-control>
        <div className="dx-admin-card__header">
          <div>
            <h2>Meet Victor Li</h2>
            <p>控制首页整块个人介绍的显示状态，不会修改内容，也不会影响 About 页面。</p>
          </div>
        </div>
        <div className="dx-admin-settings-actions">
          <button className="dx-admin-button" type="button" onClick={toggleMeetVictorVisibility}>
            {meetVictorHidden ? '显示此内容' : '隐藏此内容'}
          </button>
          <span role="status">当前状态：{meetVictorHidden ? '已隐藏' : '显示中'}</span>
        </div>
      </section>

      <section className="dx-admin-card dx-admin-form-card">`,
    label: '后台开关界面',
  },
];

for (const item of replacements) {
  if (item.label === '隐藏开关逻辑') {
    const loadingLine = /^  if \(!isLoaded\) return <div className=\"dx-admin-loading\">.*;$/m;
    const matches = code.match(loadingLine) || [];
    if (matches.length !== 1) stop(`${item.label}定位失败（匹配 ${matches.length} 处，预期 1 处）。没有写入文件。`);
    code = code.replace(loadingLine, (line) => line + item.after.slice(item.before.length));
    continue;
  }
  const count = code.split(item.before).length - 1;
  if (count !== 1) stop(`${item.label}定位失败（匹配 ${count} 处，预期 1 处）。没有写入文件。`);
  code = code.replace(item.before, item.after);
}

const backup = `${target}.bak-meet-victor-${new Date().toISOString().replace(/[:.]/g, '-')}`;
fs.copyFileSync(target, backup);
try {
  fs.writeFileSync(target, code, 'utf8');
  console.log(`已备份：${path.relative(root, backup)}`);
  console.log('已增加 Meet Victor Li 整块隐藏/显示开关。');
  console.log('\n正在运行 pnpm.cmd ts-check ...');
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', 'pnpm.cmd ts-check'], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: false,
  });
  if (result.error || result.status !== 0) {
    fs.copyFileSync(backup, target);
    console.error('\n类型检查未通过，已自动恢复原始 homepage.tsx。');
    if (result.error) console.error(result.error.message);
    process.exit(result.status || 1);
  }
  console.log('\n完成：类型检查通过。');
  console.log('后台 /admin/homepage 中现在可以隐藏或重新显示整块 Meet Victor Li。');
} catch (error) {
  fs.copyFileSync(backup, target);
  console.error('\n执行失败，已自动恢复原始 homepage.tsx。');
  console.error(error.stack || error.message);
  process.exit(1);
}
