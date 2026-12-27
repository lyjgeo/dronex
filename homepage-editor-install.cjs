
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = process.cwd();
const homepageFile = path.join(root, 'src/components/admin/homepage.tsx');
const componentFile = path.join(root, 'src/components/admin/homepage-content-editor.tsx');
const packageFile = path.join(root, 'package.json');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(root, 'backups', 'homepage-editor-' + stamp);

let homepageOriginal = null;
let componentOriginal = null;
let componentExisted = false;
let homepageChanged = false;
let componentChanged = false;

function fail(message) {
  throw new Error(message);
}

function run(command, args) {
  console.log('\n> ' + command + ' ' + args.join(' '));
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
    windowsHide: false
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(command + ' 执行失败，退出代码：' + result.status);
  }
}

function rollback() {
  console.log('\n开始恢复修改前文件……');

  if (homepageChanged && homepageOriginal !== null) {
    fs.writeFileSync(homepageFile, homepageOriginal, 'utf8');
    console.log('已恢复 homepage.tsx');
  }

  if (componentChanged) {
    if (componentExisted && componentOriginal !== null) {
      fs.writeFileSync(componentFile, componentOriginal, 'utf8');
      console.log('已恢复原有 homepage-content-editor.tsx');
    } else if (fs.existsSync(componentFile)) {
      fs.unlinkSync(componentFile);
      console.log('已移除本次新建的组件文件');
    }
  }
}

const componentSource = String.raw`'use client';

import { useEffect, useMemo, useState } from 'react';
import homeData from '../../../data/source/home.json';
import { useAdmin } from '../admin-provider';

type ModuleInfo = {
  id: string;
  label: string;
};

type FieldInfo = {
  id: string;
  targetId: string;
  kind: 'text' | 'href' | 'src' | 'alt';
  label: string;
  value: string;
  state: string;
};

const modules: ModuleInfo[] = [
  { id: 'sq-kit-picks', label: '商品套装精选' },
  { id: 'sq-compare', label: '无人机对比指南' },
  { id: 'shop-by-model', label: '按型号选购' },
  { id: 'featured-payloads', label: '精选载荷' },
  { id: 'find-accessories', label: '配件推荐' },
  { id: 'solutions', label: '行业解决方案' },
  { id: 'guides', label: 'Guides & Insights' },
  { id: 'meet-jack-li', label: 'Meet Victor Li' },
  { id: 'sq-trust', label: '购买信任说明' },
  { id: 'drone-finder', label: 'Drone Finder' },
];

function extractSection(id: string): string {
  if (typeof DOMParser === 'undefined') return '';

  const parsed = new DOMParser().parseFromString(
    (homeData as { contentHtml: string }).contentHtml,
    'text/html'
  );

  return parsed.getElementById(id)?.outerHTML ?? '';
}

function prepareHtml(html: string): string {
  if (typeof document === 'undefined' || !html) return html;

  const template = document.createElement('template');
  template.innerHTML = html;

  let sequence = 0;

  const used = new Set(
    Array.from(template.content.querySelectorAll('[data-dx-editor-item]'))
      .map((element) => element.getAttribute('data-dx-editor-item') || '')
  );

  const makeId = (prefix: string) => {
    let id = '';

    do {
      sequence += 1;
      id = prefix + '-' + sequence;
    } while (used.has(id));

    used.add(id);
    return id;
  };

  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT
  );

  const textNodes: Text[] = [];
  let current: Node | null;

  while ((current = walker.nextNode())) {
    const parent = current.parentElement;

    if (!parent || !(current.nodeValue || '').trim()) continue;

    if (
      parent.closest(
        'script,style,svg,noscript,template,[data-dx-editor-item]'
      )
    ) continue;

    textNodes.push(current as Text);
  }

  for (const node of textNodes) {
    const wrapper = document.createElement('span');
    wrapper.setAttribute('data-dx-editor-item', makeId('text'));
    wrapper.setAttribute('data-dx-editor-kind', 'text');
    wrapper.style.display = 'contents';

    node.parentNode?.insertBefore(wrapper, node);
    wrapper.appendChild(node);
  }

  template.content.querySelectorAll('a[href],img').forEach((element) => {
    if (!element.hasAttribute('data-dx-editor-item')) {
      element.setAttribute('data-dx-editor-item', makeId('element'));
    }
  });

  return template.innerHTML;
}

function getFields(html: string): FieldInfo[] {
  if (typeof document === 'undefined' || !html) return [];

  const template = document.createElement('template');
  template.innerHTML = html;

  const fields: FieldInfo[] = [];

  const elements = Array.from(
    template.content.querySelectorAll('[data-dx-editor-item]')
  );

  for (const element of elements) {
    const id = element.getAttribute('data-dx-editor-item') || '';
    const state = element.getAttribute('data-dx-editor-state') || '';
    const tag = element.tagName.toLowerCase();

    if (element.getAttribute('data-dx-editor-kind') === 'text') {
      fields.push({
        id: id + ':text',
        targetId: id,
        kind: 'text',
        label: (element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 55) || '文字内容',
        value: element.textContent || '',
        state
      });
    }

    if (tag === 'a') {
      fields.push({
        id: id + ':href',
        targetId: id,
        kind: 'href',
        label: '链接地址：' + ((element.textContent || '').trim().slice(0, 40) || '未命名链接'),
        value: element.getAttribute('href') || '',
        state
      });
    }

    if (tag === 'img') {
      fields.push({
        id: id + ':src',
        targetId: id,
        kind: 'src',
        label: '图片地址',
        value: element.getAttribute('src') || '',
        state
      });

      fields.push({
        id: id + ':alt',
        targetId: id,
        kind: 'alt',
        label: '图片替代文字',
        value: element.getAttribute('alt') || '',
        state
      });
    }
  }

  return fields;
}

function updateField(
  html: string,
  targetId: string,
  kind: FieldInfo['kind'],
  value: string
): string {
  const template = document.createElement('template');
  template.innerHTML = html;

  const element = Array.from(
    template.content.querySelectorAll('[data-dx-editor-item]')
  ).find((item) => item.getAttribute('data-dx-editor-item') === targetId);

  if (!element) return html;

  if (kind === 'text') {
    element.textContent = value;
  } else if (kind === 'href') {
    element.setAttribute('href', value);
  } else if (kind === 'src') {
    element.setAttribute('src', value);
  } else if (kind === 'alt') {
    element.setAttribute('alt', value);
  }

  return template.innerHTML;
}

function updateState(
  html: string,
  targetId: string,
  state: 'hidden' | 'deleted' | ''
): string {
  const template = document.createElement('template');
  template.innerHTML = html;

  const element = Array.from(
    template.content.querySelectorAll('[data-dx-editor-item]')
  ).find((item) => item.getAttribute('data-dx-editor-item') === targetId);

  if (!element) return html;

  if (state) {
    element.setAttribute('data-dx-editor-state', state);
  } else {
    element.removeAttribute('data-dx-editor-state');
  }

  return template.innerHTML;
}

function updateModuleState(
  html: string,
  state: 'hidden' | 'deleted' | ''
): string {
  const template = document.createElement('template');
  template.innerHTML = html;

  const root = template.content.firstElementChild;
  if (!root) return html;

  if (state) {
    root.setAttribute('data-dx-editor-state', state);
  } else {
    root.removeAttribute('data-dx-editor-state');
  }

  return template.innerHTML;
}

export function HomepageContentEditor() {
  const {
    state,
    isLoaded,
    updateHomepageSection,
    resetHomepageSection,
    saveStatus,
    storageError
  } = useAdmin();

  const [selectedId, setSelectedId] = useState(modules[0].id);
  const [html, setHtml] = useState('');
  const [initialHtml, setInitialHtml] = useState('');

  const savedOverride = state.homepageSectionOverrides[selectedId];

  useEffect(() => {
    if (!isLoaded) return;

    const original = savedOverride?.contentHtml ?? extractSection(selectedId);
    const prepared = prepareHtml(original);

    setHtml(prepared);
    setInitialHtml(prepared);
  }, [isLoaded, selectedId, savedOverride]);

  const fields = useMemo(() => getFields(html), [html]);

  const dirty = html !== initialHtml;

  const selectedModule = modules.find((item) => item.id === selectedId);

  const moduleState = (() => {
    if (typeof document === 'undefined' || !html) return '';

    const template = document.createElement('template');
    template.innerHTML = html;

    return template.content.firstElementChild?.getAttribute('data-dx-editor-state') || '';
  })();

  const save = () => {
    if (!html || !dirty) return;

    updateHomepageSection(selectedId, {
      contentHtml: html
    });

    setInitialHtml(html);
  };

  const reset = () => {
    if (!window.confirm('恢复此首页模块的原始内容？此操作不会影响其他模块。')) return;

    resetHomepageSection(selectedId);

    const original = prepareHtml(extractSection(selectedId));

    setHtml(original);
    setInitialHtml(original);
  };

  const changeItemState = (
    targetId: string,
    next: 'hidden' | 'deleted' | ''
  ) => {
    setHtml((current) => updateState(current, targetId, next));
  };

  if (!isLoaded) {
    return <div className="dx-admin-loading"><span /><p>正在读取首页模块配置……</p></div>;
  }

  return (
    <section className="dx-admin-card dx-admin-form-card" style={{ marginTop: 24 }}>
      <div className="dx-admin-card__header">
        <div>
          <h2>首页其他模块与内容管理</h2>
          <p>可独立编辑每个模块中的文字、链接和图片，也可以隐藏、软删除或恢复内容。</p>
        </div>
      </div>

      <div className="dx-admin-settings-fields">
        <label className="dx-admin-field">
          <span>选择首页模块</span>
          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {modules.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            className="dx-admin-button is-secondary"
            type="button"
            onClick={() => setHtml((current) => updateModuleState(current, 'hidden'))}
          >
            隐藏整个模块
          </button>

          <button
            className="dx-admin-button is-secondary"
            type="button"
            onClick={() => setHtml((current) => updateModuleState(current, 'deleted'))}
          >
            软删除整个模块
          </button>

          <button
            className="dx-admin-button is-secondary"
            type="button"
            onClick={() => setHtml((current) => updateModuleState(current, ''))}
          >
            恢复整个模块
          </button>
        </div>

        {moduleState && (
          <p role="status">
            当前模块状态：{moduleState === 'hidden' ? '已隐藏' : '已软删除'}
          </p>
        )}

        <div style={{ borderTop: '1px solid #ddd', paddingTop: 16 }}>
          <h3>模块内容逐项编辑</h3>
          <p>每项内容均可单独修改、隐藏、软删除和恢复。</p>
        </div>

        {fields.length === 0 ? (
          <p>该模块暂时没有识别到可编辑内容，请检查首页原始模块结构。</p>
        ) : (
          fields.map((field) => (
            <div
              key={field.id}
              className="dx-admin-card"
              style={{ padding: 14, marginBottom: 12 }}
            >
              <label className="dx-admin-field">
                <span>{field.label}</span>

                {field.kind === 'text' ? (
                  <textarea
                    value={field.value}
                    rows={Math.min(6, Math.max(2, field.value.split('\n').length))}
                    onChange={(event) => {
                      setHtml((current) =>
                        updateField(current, field.targetId, field.kind, event.target.value)
                      );
                    }}
                  />
                ) : (
                  <input
                    value={field.value}
                    onChange={(event) => {
                      setHtml((current) =>
                        updateField(current, field.targetId, field.kind, event.target.value)
                      );
                    }}
                  />
                )}
              </label>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                <button
                  className="dx-admin-button is-secondary"
                  type="button"
                  onClick={() => changeItemState(field.targetId, 'hidden')}
                >
                  隐藏
                </button>

                <button
                  className="dx-admin-button is-secondary"
                  type="button"
                  onClick={() => changeItemState(field.targetId, 'deleted')}
                >
                  软删除
                </button>

                <button
                  className="dx-admin-button is-secondary"
                  type="button"
                  onClick={() => changeItemState(field.targetId, '')}
                >
                  恢复
                </button>

                {field.state && (
                  <span className="dx-admin-save-status">
                    {field.state === 'hidden' ? '已隐藏' : '已软删除'}
                  </span>
                )}
              </div>
            </div>
          ))
        )}

        <div className="dx-admin-settings-actions">
          <button
            className="dx-admin-button"
            type="button"
            disabled={!dirty}
            onClick={save}
          >
            保存当前模块
          </button>

          <button
            className="dx-admin-button is-secondary"
            type="button"
            onClick={reset}
          >
            恢复模块原始内容
          </button>
        </div>

        {saveStatus === 'saved' && (
          <div className="dx-admin-save-status is-saved" role="status">
            内容已保存
          </div>
        )}

        {saveStatus === 'saving' && (
          <div className="dx-admin-save-status" role="status">
            正在保存……
          </div>
        )}

        {saveStatus === 'error' && storageError && (
          <div className="dx-admin__storage-error" role="alert">
            {storageError}
          </div>
        )}

        <p style={{ fontSize: 12, color: '#777' }}>
          Hero 主视觉仍由上方原有的 Hero 专用表单管理。
        </p>
      </div>
    </section>
  );
}
`;

try {
  console.log('========== DRONEX 首页装修功能整合 ==========');
  console.log('项目目录：' + root);

  if (!fs.existsSync(packageFile)) fail('当前目录没有 package.json。');
  if (!fs.existsSync(homepageFile)) fail('找不到 src/components/admin/homepage.tsx。');
  if (!fs.existsSync(path.join(root, 'data/source/home.json'))) {
    fail('找不到 data/source/home.json。');
  }

  const packageJson = JSON.parse(fs.readFileSync(packageFile, 'utf8'));

  if (!packageJson.scripts?.['ts-check']) fail('package.json 缺少 ts-check 脚本。');
  if (!packageJson.scripts?.['build:vinext']) fail('package.json 缺少 build:vinext 脚本。');

  homepageOriginal = fs.readFileSync(homepageFile, 'utf8');
  componentExisted = fs.existsSync(componentFile);

  if (componentExisted) {
    componentOriginal = fs.readFileSync(componentFile, 'utf8');
  }

  if (
    homepageOriginal.includes("from './homepage-content-editor'") ||
    homepageOriginal.includes('<HomepageContentEditor />')
  ) {
    fail('检测到首页装修组件可能已经接入。为避免重复插入，本次停止修改。');
  }

  const importMarker = "import { AdminPageHeader, LocalModeNotice } from './ui';";
  const jsxMarker = '      <LocalModeNotice />';

  if (homepageOriginal.split(importMarker).length !== 2) {
    fail('homepage.tsx 的 import 结构与预期不一致，未进行修改。');
  }

  if (homepageOriginal.split(jsxMarker).length !== 2) {
    fail('homepage.tsx 的 JSX 插入位置与预期不一致，未进行修改。');
  }

  fs.mkdirSync(backupDir, { recursive: true });

  fs.copyFileSync(
    homepageFile,
    path.join(backupDir, 'homepage.tsx.original')
  );

  if (componentExisted) {
    fs.copyFileSync(
      componentFile,
      path.join(backupDir, 'homepage-content-editor.tsx.original')
    );
  }

  console.log('备份目录：' + backupDir);

  let nextHomepage = homepageOriginal.replace(
    importMarker,
    importMarker + "\nimport { HomepageContentEditor } from './homepage-content-editor';"
  );

  nextHomepage = nextHomepage.replace(
    jsxMarker,
    jsxMarker + '\n      <HomepageContentEditor />'
  );

  fs.writeFileSync(componentFile, componentSource, 'utf8');
  componentChanged = true;

  fs.writeFileSync(homepageFile, nextHomepage, 'utf8');
  homepageChanged = true;

  console.log('\n源码修改完成，开始检查……');

  const writtenComponent = fs.readFileSync(componentFile, 'utf8');
  const writtenHomepage = fs.readFileSync(homepageFile, 'utf8');

  if (!writtenComponent.includes('export function HomepageContentEditor')) {
    fail('新组件文件内容校验失败。');
  }

  if (!writtenHomepage.includes('<HomepageContentEditor />')) {
    fail('首页组件挂载校验失败。');
  }

  run('pnpm.cmd', ['ts-check']);
  run('pnpm.cmd', ['build:vinext']);

  console.log('\n========== 修改与检查全部通过 ==========');
  console.log('首页 Hero 原有编辑器已保留。');
  console.log('首页其他模块编辑器已接入。');
  console.log('备份位置：' + backupDir);
  console.log('没有部署、提交或推送代码。');

} catch (error) {
  console.error('\n========== 执行失败 ==========');
  console.error(error.stack || error.message || error);

  try {
    rollback();
  } catch (rollbackError) {
    console.error('自动回滚失败，请保留备份目录：' + backupDir);
    console.error(rollbackError);
  }

  console.error('\n本次没有执行部署或 Git 提交。');
  process.exitCode = 1;
}
