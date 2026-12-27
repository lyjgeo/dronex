
const fs = require('fs');
const path = require('path');

const file = path.join('src', 'components', 'admin', 'page-editor.tsx');
const source = fs.readFileSync(file, 'utf8');
let code = source;

function replaceOnce(oldText, newText, label) {
  const count = code.split(oldText).length - 1;
  if (count !== 1) {
    throw new Error(`${label}：定位失败，匹配次数 ${count}，停止修改。`);
  }
  code = code.replace(oldText, newText);
}

const typeAndHelpers = `
type MeetVictorForm = {
  eyebrow: string;
  title: string;
  intro1: string;
  intro2BeforeLink: string;
  linkText: string;
  linkHref: string;
  intro2AfterLink: string;
  buttonText: string;
  buttonHref: string;
};

const emptyMeetVictorForm: MeetVictorForm = {
  eyebrow: '',
  title: '',
  intro1: '',
  intro2BeforeLink: '',
  linkText: '',
  linkHref: '',
  intro2AfterLink: '',
  buttonText: '',
  buttonHref: '',
};

function parseMeetVictorForm(html: string): MeetVictorForm | null {
  const template = document.createElement('template');
  template.innerHTML = html;

  const section = template.content.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(
    section.querySelectorAll(':scope > p'),
  );
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');

  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) {
    return null;
  }

  const secondParagraph = paragraphs[1];
  let before = '';
  let after = '';
  let foundLink = false;

  for (const node of Array.from(secondParagraph.childNodes)) {
    if (node === link) {
      foundLink = true;
      continue;
    }
    if (foundLink) {
      after += node.textContent ?? '';
    } else {
      before += node.textContent ?? '';
    }
  }

  return {
    eyebrow: eyebrow.textContent ?? '',
    title: title.textContent ?? '',
    intro1: paragraphs[0].textContent ?? '',
    intro2BeforeLink: before,
    linkText: link.textContent ?? '',
    linkHref: link.getAttribute('href') ?? '',
    intro2AfterLink: after,
    buttonText: button.textContent ?? '',
    buttonHref: button.getAttribute('href') ?? '',
  };
}

function buildMeetVictorHtml(
  originalHtml: string,
  form: MeetVictorForm,
): string | null {
  const template = document.createElement('template');
  template.innerHTML = originalHtml;

  const section = template.content.querySelector('section#meet-jack-li');
  if (!section) return null;

  const eyebrow = section.querySelector('.sq-head .sq-eyebrow');
  const title = section.querySelector('.sq-head h2');
  const paragraphs = Array.from(
    section.querySelectorAll(':scope > p'),
  );
  const button = section.querySelector(':scope > a.sq-btn');
  const link = paragraphs[1]?.querySelector('a[href]');

  if (!eyebrow || !title || paragraphs.length < 2 || !button || !link) {
    return null;
  }

  eyebrow.textContent = form.eyebrow;
  title.textContent = form.title;
  paragraphs[0].textContent = form.intro1;

  const linkClone = link.cloneNode(false);
  linkClone.textContent = form.linkText;
  linkClone.setAttribute('href', form.linkHref);

  const secondParagraph = paragraphs[1];
  secondParagraph.replaceChildren(
    document.createTextNode(form.intro2BeforeLink),
    linkClone,
    document.createTextNode(form.intro2AfterLink),
  );

  button.textContent = form.buttonText;
  button.setAttribute('href', form.buttonHref);

  return section.outerHTML;
}
`;

replaceOnce(
  'function extractHomepageSection(sectionId: string): string {',
  typeAndHelpers + '\nfunction extractHomepageSection(sectionId: string): string {',
  '插入表单解析与重建函数',
);

replaceOnce(
  "  const [moduleHtml, setModuleHtml] = useState('');",
  "  const [moduleHtml, setModuleHtml] = useState('');\n" +
  "  const [moduleInitialHtml, setModuleInitialHtml] = useState('');\n" +
  "  const [meetVictorForm, setMeetVictorForm] = useState<MeetVictorForm>({ ...emptyMeetVictorForm });\n" +
  "  const [advancedModuleEdited, setAdvancedModuleEdited] = useState(false);",
  '增加表单状态',
);

replaceOnce(
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      setModuleHtml(savedModuleOverride?.contentHtml ?? extractHomepageSection(selected.moduleId));\n" +
  "      return;\n" +
  "    }",
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      const html = savedModuleOverride?.contentHtml ?? extractHomepageSection(selected.moduleId);\n" +
  "      setModuleHtml(html);\n" +
  "      setModuleInitialHtml(html);\n" +
  "      setAdvancedModuleEdited(false);\n" +
  "      if (selected.moduleId === 'meet-jack-li') {\n" +
  "        setMeetVictorForm(parseMeetVictorForm(html) ?? { ...emptyMeetVictorForm });\n" +
  "      }\n" +
  "      return;\n" +
  "    }",
  '修改模块加载逻辑',
);

replaceOnce(
  "  const dirty = selected?.kind === 'home-module'\n" +
  "    ? moduleHtml !== (savedModuleOverride?.contentHtml ?? (selected.moduleId ? extractHomepageSection(selected.moduleId) : ''))\n" +
  "    : Boolean(selectedPath && JSON.stringify(form) !== JSON.stringify(",
  "  const dirty = selected?.kind === 'home-module'\n" +
  "    ? selected.moduleId === 'meet-jack-li'\n" +
  "      ? advancedModuleEdited\n" +
  "        ? moduleHtml !== moduleInitialHtml\n" +
  "        : JSON.stringify(meetVictorForm) !== JSON.stringify(parseMeetVictorForm(moduleInitialHtml) ?? emptyMeetVictorForm)\n" +
  "      : moduleHtml !== (savedModuleOverride?.contentHtml ?? (selected.moduleId ? extractHomepageSection(selected.moduleId) : ''))\n" +
  "    : Boolean(selectedPath && JSON.stringify(form) !== JSON.stringify(",
  '修改未保存状态判断',
);

replaceOnce(
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      updateHomepageSection(selected.moduleId, { contentHtml: moduleHtml });\n" +
  "      return;\n" +
  "    }",
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      if (selected.moduleId === 'meet-jack-li' && !advancedModuleEdited) {\n" +
  "        const html = buildMeetVictorHtml(moduleInitialHtml || moduleHtml, meetVictorForm);\n" +
  "        if (!html) {\n" +
  "          window.alert('无法识别 Meet Victor Li 模块的原始结构，本次没有保存任何修改。');\n" +
  "          return;\n" +
  "        }\n" +
  "        updateHomepageSection(selected.moduleId, { contentHtml: html });\n" +
  "        setModuleHtml(html);\n" +
  "        setModuleInitialHtml(html);\n" +
  "        return;\n" +
  "      }\n" +
  "      updateHomepageSection(selected.moduleId, { contentHtml: moduleHtml });\n" +
  "      setModuleInitialHtml(moduleHtml);\n" +
  "      setAdvancedModuleEdited(false);\n" +
  "      return;\n" +
  "    }",
  '修改模块保存逻辑',
);

replaceOnce(
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      resetHomepageSection(selected.moduleId);\n" +
  "      setModuleHtml(extractHomepageSection(selected.moduleId));\n" +
  "      return;\n" +
  "    }",
  "    if (selected.kind === 'home-module' && selected.moduleId) {\n" +
  "      resetHomepageSection(selected.moduleId);\n" +
  "      const html = extractHomepageSection(selected.moduleId);\n" +
  "      setModuleHtml(html);\n" +
  "      setModuleInitialHtml(html);\n" +
  "      setAdvancedModuleEdited(false);\n" +
  "      if (selected.moduleId === 'meet-jack-li') {\n" +
  "        setMeetVictorForm(parseMeetVictorForm(html) ?? { ...emptyMeetVictorForm });\n" +
  "      }\n" +
  "      return;\n" +
  "    }",
  '修改模块恢复逻辑',
);

const oldModuleUi = `              <EditorField label="模块 HTML">
                <small>只编辑当前模块的 HTML。模块样式和交互脚本仍由首页原有结构提供；Hero 模块请使用专用编辑器。</small>
                <textarea
                  rows={26}
                  spellCheck={false}
                  value={moduleHtml}
                  onChange={(event) => setModuleHtml(event.target.value)}
                  style={{ minHeight: 480, fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre', overflowX: 'auto' }}
                />
                <small>{moduleHtml.length.toLocaleString('en-US')} 个字符</small>
              </EditorField>
              <div className="dx-admin-settings-actions">
                <button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存模块</button>
                <button className="dx-admin-button is-secondary" type="button" disabled={!savedModuleOverride} onClick={reset}>恢复模块原始内容</button>
              </div>`;

const newModuleUi = `              {selected.moduleId === 'meet-jack-li' ? (
                <>
                  <div className="dx-admin-settings-fields">
                    <EditorField label="眉题 / Eyebrow">
                      <input value={meetVictorForm.eyebrow} onChange={(event) => setMeetVictorForm((current) => ({ ...current, eyebrow: event.target.value }))} />
                    </EditorField>
                    <EditorField label="主标题">
                      <input value={meetVictorForm.title} onChange={(event) => setMeetVictorForm((current) => ({ ...current, title: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第一段介绍">
                      <textarea rows={4} value={meetVictorForm.intro1} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro1: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第二段介绍（DX Shield 链接前）">
                      <textarea rows={3} value={meetVictorForm.intro2BeforeLink} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro2BeforeLink: event.target.value }))} />
                    </EditorField>
                    <EditorField label="DX Shield 链接文字">
                      <input value={meetVictorForm.linkText} onChange={(event) => setMeetVictorForm((current) => ({ ...current, linkText: event.target.value }))} />
                    </EditorField>
                    <EditorField label="DX Shield 链接地址">
                      <input value={meetVictorForm.linkHref} onChange={(event) => setMeetVictorForm((current) => ({ ...current, linkHref: event.target.value }))} />
                    </EditorField>
                    <EditorField label="第二段介绍（DX Shield 链接后）">
                      <textarea rows={3} value={meetVictorForm.intro2AfterLink} onChange={(event) => setMeetVictorForm((current) => ({ ...current, intro2AfterLink: event.target.value }))} />
                    </EditorField>
                    <EditorField label="按钮文字">
                      <input value={meetVictorForm.buttonText} onChange={(event) => setMeetVictorForm((current) => ({ ...current, buttonText: event.target.value }))} />
                    </EditorField>
                    <EditorField label="按钮跳转地址">
                      <input value={meetVictorForm.buttonHref} onChange={(event) => setMeetVictorForm((current) => ({ ...current, buttonHref: event.target.value }))} />
                    </EditorField>
                  </div>
                  <details style={{ marginTop: 20 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>高级 HTML 编辑（可选）</summary>
                    <small>仅在需要直接调整 HTML 结构时使用。修改这里后，将以高级 HTML 内容保存。</small>
                    <textarea
                      rows={24}
                      spellCheck={false}
                      value={moduleHtml}
                      onChange={(event) => {
                        setModuleHtml(event.target.value);
                        setAdvancedModuleEdited(true);
                      }}
                      style={{ width: '100%', minHeight: 420, marginTop: 12, fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre', overflowX: 'auto' }}
                    />
                  </details>
                </>
              ) : (
                <EditorField label="模块 HTML">
                  <small>只编辑当前模块的 HTML。模块样式和交互脚本仍由首页原有结构提供；Hero 模块请使用专用编辑器。</small>
                  <textarea
                    rows={26}
                    spellCheck={false}
                    value={moduleHtml}
                    onChange={(event) => setModuleHtml(event.target.value)}
                    style={{ minHeight: 480, fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre', overflowX: 'auto' }}
                  />
                  <small>{moduleHtml.length.toLocaleString('en-US')} 个字符</small>
                </EditorField>
              )}
              <div className="dx-admin-settings-actions">
                <button className="dx-admin-button" type="button" disabled={!dirty} onClick={save}>保存模块</button>
                <button className="dx-admin-button is-secondary" type="button" disabled={!savedModuleOverride} onClick={reset}>恢复模块原始内容</button>
              </div>`;

replaceOnce(oldModuleUi, newModuleUi, '替换首页模块编辑界面');

if (code === source) {
  throw new Error('没有产生任何修改，停止写入。');
}

const backup = file + '.before-meet-victor-form-' + Date.now() + '.bak';
fs.copyFileSync(file, backup);

try {
  fs.writeFileSync(file, code, 'utf8');
  console.log('修改成功：Meet Victor Li 已改为结构化表单。');
  console.log('保留：原有下拉菜单、其他模块 HTML 编辑器、保存与恢复逻辑。');
  console.log('备份：' + backup);
} catch (error) {
  fs.copyFileSync(backup, file);
  throw error;
}
