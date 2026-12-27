
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const layoutPath = path.join(root, 'data/source/layout.json');
const editorPath = path.join(root, 'src/components/admin/page-editor.tsx');

const timestamp = Date.now();

const layoutOriginal = fs.readFileSync(layoutPath, 'utf8');
const editorOriginal = fs.readFileSync(editorPath, 'utf8');

let layoutUpdated = layoutOriginal;
let editorUpdated = editorOriginal;

// 1. 修复 Mission Finder 中被错误写成字面量的 \n
const layoutData = JSON.parse(layoutOriginal);
const oldHtml = layoutData.footerHtml;
const broken = '});\\nfinder.querySelector';
const corrected = '});\nfinder.querySelector';

if (oldHtml.split(broken).length !== 2) {
  throw new Error('Mission Finder 错误片段数量不是 1，停止修改。');
}

const newHtml = oldHtml.replace(broken, corrected);
const oldSerialized = JSON.stringify(oldHtml);
const newSerialized = JSON.stringify(newHtml);

if (layoutOriginal.split(oldSerialized).length !== 2) {
  throw new Error('无法唯一定位 footerHtml，停止修改。');
}

layoutUpdated = layoutOriginal.replace(oldSerialized, newSerialized);

// 再次验证脚本语法
const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
let match;
let scriptNumber = 0;

while ((match = scriptRegex.exec(newHtml)) !== null) {
  const tag = match[0].slice(0, match[0].indexOf('>') + 1);
  if (!/data-sq-inline-script/i.test(tag)) continue;

  scriptNumber++;
  new (require('vm').Script)(match[1], {
    filename: 'layout.json footerHtml script ' + scriptNumber
  });
}

// 2. 修复页面可视化编辑器的分组识别和板块状态管理
const helperStart = editorUpdated.indexOf(
  'function getAboutVisualGroupName('
);
const fieldsStart = editorUpdated.indexOf(
  'function getAboutVisualFields(',
  helperStart
);

if (helperStart < 0 || fieldsStart < 0) {
  throw new Error('无法定位页面板块管理函数，停止修改。');
}

const newHelpers = `function getAboutVisualGroupName(element: Element | null): string {
  if (!element) return "页面其他内容";

  if (element.closest("nav.sqsb")) return "DX Shield 保障卡片";

  const jack = element.closest("section#jack-li");
  if (jack) return "Meet Victor Li";

  const reviews = element.closest("section#ebay-reviews");
  if (reviews) return "eBay 买家评价";

  const section = element.closest("section");
  if (section) {
    const heading = section.querySelector("h2, h3");
    return heading?.textContent?.trim().slice(0, 70) || "页面内容区块";
  }

  const formatter = element.closest(".rte-formatter");
  if (formatter) {
    let current: Element | null = element;

    while (current && current !== formatter) {
      let previous = current.previousElementSibling;

      while (previous) {
        if (/^H[23]$/.test(previous.tagName)) {
          const heading = previous.textContent?.trim();
          if (heading) return heading.slice(0, 70);
        }
        previous = previous.previousElementSibling;
      }

      current = current.parentElement;
    }

    return "页面介绍";
  }

  if (element.tagName === "H1") return "页面主标题";

  return "页面其他内容";
}

function getAboutVisualGroupTargets(
  template: HTMLTemplateElement,
  group: string
): Element[] {
  const targets = new Set<Element>();

  const elements = Array.from(
    template.content.querySelectorAll("*")
  );

  for (const element of elements) {
    if (getAboutVisualGroupName(element) !== group) continue;

    const shield = element.closest("nav.sqsb");
    if (shield) {
      targets.add(shield);
      continue;
    }

    const section = element.closest("section");
    if (section) {
      targets.add(section);
      continue;
    }

    const formatter = element.closest(".rte-formatter");
    if (formatter) {
      let target = element;

      while (
        target.parentElement &&
        target.parentElement !== formatter
      ) {
        target = target.parentElement;
      }

      targets.add(target);
      continue;
    }

    const block = element.closest(
      "p,h1,h2,h3,h4,h5,li,ul,ol,table,blockquote,figure,article,div"
    );

    targets.add(block || element);
  }

  const result = Array.from(targets);

  return result.filter(
    (target) =>
      !result.some(
        (other) => other !== target && other.contains(target)
      )
  );
}

function getAboutVisualGroupState(
  html: string,
  group: string
): string {
  if (typeof document === "undefined") return "";

  const template = document.createElement("template");
  template.innerHTML = html;

  const targets = getAboutVisualGroupTargets(template, group);

  for (const target of targets) {
    const state = target.getAttribute("data-dx-editor-state");
    if (state === "deleted" || state === "hidden") return state;
  }

  return "";
}

function setAboutVisualGroupState(
  html: string,
  group: string,
  status: "hidden" | "deleted" | ""
): string {
  if (typeof document === "undefined") return html;

  const template = document.createElement("template");
  template.innerHTML = html;

  const targets = getAboutVisualGroupTargets(template, group);

  if (!targets.length) {
    throw new Error(
      "没有找到板块「" + group + "」，未修改内容。"
    );
  }

  for (const target of targets) {
    if (status) {
      target.setAttribute("data-dx-editor-state", status);
    } else {
      target.removeAttribute("data-dx-editor-state");
    }
  }

  return template.innerHTML;
}

`;

editorUpdated =
  editorUpdated.slice(0, helperStart) +
  newHelpers +
  editorUpdated.slice(fieldsStart);

// 让可视化字段编辑器与板块管理共用同一分组规则
const localGroupStart = editorUpdated.indexOf(
  '  const getGroup = (element: Element | null): string => {'
);

const localFieldsStart = editorUpdated.indexOf(
  '\n\n  const fields: AboutVisualField[] = [];',
  localGroupStart
);

if (localGroupStart < 0 || localFieldsStart < 0) {
  throw new Error('无法定位字段分组函数，停止修改。');
}

editorUpdated =
  editorUpdated.slice(0, localGroupStart) +
  '  const getGroup = (element: Element | null): string =>\n' +
  '    getAboutVisualGroupName(element);' +
  editorUpdated.slice(localFieldsStart);

// 写入前再次检查关键修改
if (editorUpdated.includes('const getGroup = (element: Element | null): string => {')) {
  throw new Error('旧分组函数仍然存在，停止修改。');
}

if (!editorUpdated.includes('getAboutVisualGroupTargets')) {
  throw new Error('板块管理函数写入检查失败。');
}

// 3. 自动备份，之后写入
const layoutBackup = layoutPath + '.bak-' + timestamp;
const editorBackup = editorPath + '.bak-' + timestamp;

fs.copyFileSync(layoutPath, layoutBackup);
fs.copyFileSync(editorPath, editorBackup);

try {
  fs.writeFileSync(layoutPath, layoutUpdated, 'utf8');
  fs.writeFileSync(editorPath, editorUpdated, 'utf8');
} catch (error) {
  fs.writeFileSync(layoutPath, layoutOriginal, 'utf8');
  fs.writeFileSync(editorPath, editorOriginal, 'utf8');
  throw error;
}

console.log('修复完成。');
console.log('');
console.log('1. Mission Finder 脚本错误已修复。');
console.log('2. footerHtml 内所有自定义脚本已通过语法检查。');
console.log('3. 板块管理与可视化编辑器现在共用分组规则。');
console.log('4. 隐藏、软删除和恢复均保留原始 HTML 内容。');
console.log('');
console.log('备份文件：');
console.log(layoutBackup);
console.log(editorBackup);
console.log('');
console.log('下一步请执行 pnpm ts-check。');
