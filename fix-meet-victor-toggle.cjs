'use strict';

const fs = require('node:fs');
const path = require('node:path');

const target = path.join(process.cwd(), 'src/components/admin/homepage.tsx');
if (!fs.existsSync(target)) {
  console.error('错误：当前目录下找不到 src/components/admin/homepage.tsx。请在 DRONEX 项目根目录运行本脚本。');
  process.exit(1);
}

let source = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
if (!source.includes('data-meet-victor-homepage-editor="true"') || !source.includes('const saveMeetVictor = () => {')) {
  console.error('错误：没有找到预期的 Meet Victor Li 首页编辑器代码。文件未修改。');
  process.exit(1);
}
if (source.includes('toggleMeetVictorHiddenImmediately')) {
  console.log('检测到修复标记，Meet Victor Li 隐藏/恢复开关已处理；未重复修改。');
  process.exit(0);
}

function replaceExactlyOnce(before, after, label) {
  const count = source.split(before).length - 1;
  if (count !== 1) throw new Error(`${label}：预期匹配 1 次，实际 ${count} 次。文件未写入。`);
  source = source.replace(before, after);
}

const saveFunctionEnd = `    setMeetVictorInitialHidden(meetVictorHidden);\n  };\n  const resetMeetVictor = () => {`;
const saveFunctionWithToggle = `    setMeetVictorInitialHidden(meetVictorHidden);\n  };\n  const toggleMeetVictorHiddenImmediately = (nextHidden: boolean) => {\n    const html = buildMeetVictorHomepageHtml(\n      meetVictorSourceHtml || homeData.contentHtml,\n      meetVictorForm,\n      nextHidden,\n    );\n    if (!html) {\n      window.alert('无法识别 Meet Victor Li 首页板块的原始结构，本次没有更改隐藏状态。');\n      return;\n    }\n    updateHomepageSection('meet-jack-li', { contentHtml: html });\n    setMeetVictorSourceHtml(html);\n    setMeetVictorInitialForm({ ...meetVictorForm });\n    setMeetVictorHidden(nextHidden);\n    setMeetVictorInitialHidden(nextHidden);\n  };\n  const resetMeetVictor = () => {`;
replaceExactlyOnce(saveFunctionEnd, saveFunctionWithToggle, '加入隐藏/恢复即时保存函数');

const oldControl = `            <label className="dx-admin-field" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>\n              <input type="checkbox" checked={meetVictorHidden} onChange={(event) => setMeetVictorHidden(event.target.checked)} />\n              <span>隐藏整个 Meet Victor Li 板块</span>\n            </label>`;
const newControl = `            <div className="dx-admin-field" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, cursor: 'default' }}>\n              <span>隐藏整个 Meet Victor Li 板块</span>\n              <button\n                type="button"\n                role="switch"\n                aria-checked={meetVictorHidden}\n                aria-label="隐藏整个 Meet Victor Li 板块"\n                onClick={() => toggleMeetVictorHiddenImmediately(!meetVictorHidden)}\n                style={{\n                  width: 54,\n                  minWidth: 54,\n                  height: 30,\n                  padding: 3,\n                  border: '1px solid var(--dx-admin-border, #cbd5e1)',\n                  borderRadius: 999,\n                  background: meetVictorHidden ? '#2563eb' : '#94a3b8',\n                  display: 'inline-flex',\n                  alignItems: 'center',\n                  justifyContent: meetVictorHidden ? 'flex-end' : 'flex-start',\n                  cursor: 'pointer',\n                  transition: 'background 160ms ease',\n                }}\n              >\n                <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff', display: 'block', boxShadow: '0 1px 3px rgba(0,0,0,.22)' }} />\n              </button>\n              <span role="status" aria-live="polite" style={{ minWidth: 150, fontSize: 13, color: 'var(--dx-admin-muted, #64748b)' }}>\n                {meetVictorHidden ? '已隐藏 · 自动保存' : '已显示 · 自动保存'}\n              </span>\n            </div>`;
replaceExactlyOnce(oldControl, newControl, '替换无法明确反馈的复选框为即时保存开关');

const backup = `${target}.bak-meet-victor-toggle-${new Date().toISOString().replace(/[:.]/g, '-')}`;
fs.copyFileSync(target, backup);
try {
  fs.writeFileSync(target, source, 'utf8');
} catch (error) {
  fs.copyFileSync(backup, target);
  throw error;
}

console.log('完成：Meet Victor Li 隐藏/恢复开关已改为可见状态的独立开关。');
console.log('点击开关会立即更新首页板块覆盖内容，不再要求额外点击“保存 Meet Victor Li 板块”。');
console.log('切换后会同步更新编辑器状态，并显示“已隐藏/已显示 · 自动保存”。');
console.log(`修改文件：${path.relative(process.cwd(), target)}`);
console.log(`原文件备份：${path.relative(process.cwd(), backup)}`);
console.log('未修改其他文件、数据库或前台样式。');
