
const fs = require("fs");
const path = require("path");

const root = process.cwd();
const editor = path.join(root, "src/components/admin/page-editor.tsx");
const renderer = path.join(root, "src/components/source-page.tsx");

function backup(file) {
  const target = file + ".bak-visibility-" + Date.now();
  fs.copyFileSync(file, target);
  return target;
}

function replaceOnce(source, before, after, label) {
  const count = source.split(before).length - 1;
  if (count !== 1) {
    throw new Error(label + "：匹配数量为 " + count + "，停止修改。");
  }
  return source.replace(before, after);
}

const originalEditor = fs.readFileSync(editor, "utf8");
const originalRenderer = fs.readFileSync(renderer, "utf8");

if (
  originalEditor.includes("setAboutVisualGroupState") ||
  originalRenderer.includes("data-dx-editor-state")
) {
  throw new Error("检测到可视化板块状态代码已存在，停止重复修改。");
}

const helperAnchor = "function getAboutVisualFields(html: string): AboutVisualField[] {";
if (!originalEditor.includes(helperAnchor)) {
  throw new Error("找不到页面可视化字段解析函数，文件未修改。");
}

const helper = String.raw`
function getAboutVisualGroupName(element: Element): string {
  if (element.matches("nav.sqsb")) return "DX Shield 保障卡片";
  if (element.matches("section#jack-li") || element.closest("section#jack-li")) {
    return "Meet Victor Li";
  }
  if (element.matches("section#ebay-reviews") || element.closest("section#ebay-reviews")) {
    return "eBay 买家评价";
  }
  const heading = element.querySelector(":scope > h2, :scope > h3, h2, h3");
  return heading?.textContent?.trim().slice(0, 70) || "页面内容区块";
}

function getAboutVisualGroupState(html: string, group: string): string {
  if (typeof document === "undefined") return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  const roots = template.content.querySelectorAll("nav.sqsb, section");
  for (const root of Array.from(roots)) {
    if (getAboutVisualGroupName(root) === group) {
      return root.getAttribute("data-dx-editor-state") || "";
    }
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
  const roots = template.content.querySelectorAll("nav.sqsb, section");
  let changed = false;

  for (const root of Array.from(roots)) {
    if (getAboutVisualGroupName(root) !== group) continue;
    if (status) {
      root.setAttribute("data-dx-editor-state", status);
    } else {
      root.removeAttribute("data-dx-editor-state");
    }
    changed = true;
  }

  if (!changed) {
    throw new Error("没有找到板块「" + group + "」，未修改内容。");
  }
  return template.innerHTML;
}
`;

let nextEditor = originalEditor.replace(
  helperAnchor,
  helper + "\n" + helperAnchor
);

const summaryAnchor =
  '                            </summary>\n' +
  '                            <div className="space-y-3 border-t p-4">';

const controls = String.raw`                            </summary>
                            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
                              {getAboutVisualGroupState(form.contentHtml, group) === "hidden" ? (
                                <span className="text-xs text-amber-700">已隐藏</span>
                              ) : getAboutVisualGroupState(form.contentHtml, group) === "deleted" ? (
                                <span className="text-xs text-red-700">已软删除</span>
                              ) : (
                                <span className="text-xs text-green-700">显示中</span>
                              )}
                              {getAboutVisualGroupState(form.contentHtml, group) ? (
                                <button
                                  type="button"
                                  className="rounded border px-3 py-1.5 text-xs"
                                  onClick={() => setForm((current) => ({
                                    ...current,
                                    contentHtml: setAboutVisualGroupState(current.contentHtml, group, "")
                                  }))}
                                >
                                  恢复显示
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="rounded border px-3 py-1.5 text-xs"
                                    onClick={() => setForm((current) => ({
                                      ...current,
                                      contentHtml: setAboutVisualGroupState(current.contentHtml, group, "hidden")
                                    }))}
                                  >
                                    隐藏板块
                                  </button>
                                  <button
                                    type="button"
                                    className="rounded border border-red-300 px-3 py-1.5 text-xs text-red-700"
                                    onClick={() => {
                                      if (!window.confirm("软删除「" + group + "」？原内容会保留，可以恢复。")) return;
                                      setForm((current) => ({
                                        ...current,
                                        contentHtml: setAboutVisualGroupState(current.contentHtml, group, "deleted")
                                      }));
                                    }}
                                  >
                                    删除板块
                                  </button>
                                </>
                              )}
                            </div>
                            <div className="space-y-3 border-t p-4">`;

nextEditor = replaceOnce(
  nextEditor,
  summaryAnchor,
  controls,
  "板块操作按钮插入"
);

let nextRenderer = originalRenderer;

const renderAnchor = `      <div
        className={\`sq-source-fragment \${className}\`}
        data-source-fragment
        dangerouslySetInnerHTML={{ __html: contentHtml }}
      />`;

const renderReplacement = `      <style>{\`
        .sq-source-fragment [data-dx-editor-state="hidden"],
        .sq-source-fragment [data-dx-editor-state="deleted"] {
          display: none !important;
        }
      \`}</style>
      <div
        className={\`sq-source-fragment \${className}\`}
        data-source-fragment
        dangerouslySetInnerHTML={{ __html: contentHtml }}
      />`;

nextRenderer = replaceOnce(
  nextRenderer,
  renderAnchor,
  renderReplacement,
  "前台渲染隐藏规则"
);

const backups = [];
const tempEditor = editor + ".visibility-tmp";
const tempRenderer = renderer + ".visibility-tmp";

try {
  backups.push(backup(editor));
  backups.push(backup(renderer));

  fs.writeFileSync(tempEditor, nextEditor, "utf8");
  fs.writeFileSync(tempRenderer, nextRenderer, "utf8");

  fs.renameSync(tempEditor, editor);
  fs.renameSync(tempRenderer, renderer);

  console.log("板块隐藏、软删除和恢复功能已写入。");
  console.log("前台渲染隐藏规则已写入。");
  console.log("备份文件：");
  for (const item of backups) console.log(item);
} catch (error) {
  if (fs.existsSync(tempEditor)) fs.unlinkSync(tempEditor);
  if (fs.existsSync(tempRenderer)) fs.unlinkSync(tempRenderer);
  for (const file of [editor, renderer]) {
    const backupFile = backups.find((item) => item.startsWith(file + ".bak-visibility-"));
    if (backupFile && fs.existsSync(backupFile)) {
      fs.copyFileSync(backupFile, file);
    }
  }
  throw error;
}
