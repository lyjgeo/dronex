
const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "src/components/admin/page-editor.tsx");
const original = fs.readFileSync(file, "utf8");
let updated = original;

function replaceExactly(source, oldText, newText, label) {
  const count = source.split(oldText).length - 1;
  if (count !== 1) {
    throw new Error(label + "：定位数量为 " + count + "，停止修改。");
  }
  return source.replace(oldText, newText);
}

// 1. 支持图片字段
updated = replaceExactly(
  updated,
  'kind: "text" | "href";',
  'kind: "text" | "href" | "src" | "alt";',
  "扩展字段类型"
);

// 2. 让文字节点和链接拥有稳定的单项标识
updated = replaceExactly(
  updated,
  'id: "text-" + getPath(node).join("-"),',
  'id: (parent.closest("a")?.getAttribute("data-dx-editor-item-id")) || (parent.closest("[data-dx-editor-item-id]")?.getAttribute("data-dx-editor-item-id")) || ("text-" + getPath(node).join("-")),',
  "文字字段标识"
);

// 3. 增加图片字段识别
const imageFieldCode = `
  template.content.querySelectorAll("img[src], img[alt]").forEach((img) => {
    const itemId = img.getAttribute("data-dx-editor-item-id") || "";
    if (img.hasAttribute("src")) {
      fields.push({
        id: "src-" + (itemId || getPath(img).join("-")),
        group: getGroup(img),
        label: "图片地址",
        kind: "src",
        path: getPath(img),
        value: img.getAttribute("src") || ""
      });
    }
    if (img.hasAttribute("alt")) {
      fields.push({
        id: "alt-" + (itemId || getPath(img).join("-")),
        group: getGroup(img),
        label: "图片替代文字",
        kind: "alt",
        path: getPath(img),
        value: img.getAttribute("alt") || ""
      });
    }
  });

`;

updated = replaceExactly(
  updated,
  "  return fields;\n}\n\nfunction buildAboutVisualHtml(",
  imageFieldCode + "  return fields;\n}\n\nfunction buildAboutVisualHtml(",
  "图片字段识别"
);

// 4. 让 HTML 构建器支持图片属性
updated = replaceExactly(
  updated,
  `    if (field.kind === "href" && current.nodeType === Node.ELEMENT_NODE) {
      (current as Element).setAttribute("href", field.value);
    } else if (field.kind === "text" && current.nodeType === Node.TEXT_NODE) {
      current.nodeValue = field.value;
    }`,
  `    if (current.nodeType === Node.ELEMENT_NODE) {
      const element = current as Element;
      if (field.kind === "href") element.setAttribute("href", field.value);
      if (field.kind === "src") element.setAttribute("src", field.value);
      if (field.kind === "alt") element.setAttribute("alt", field.value);
    } else if (field.kind === "text" && current.nodeType === Node.TEXT_NODE) {
      current.nodeValue = field.value;
    }`,
  "图片属性保存"
);

// 5. 添加逐条内容状态管理
const itemHelpers = `
function resolveAboutVisualFieldNode(
  html: string,
  field: AboutVisualField
): { template: HTMLTemplateElement; node: Node | null } {
  const template = document.createElement("template");
  template.innerHTML = html;

  let current: Node = template.content;

  for (const index of field.path) {
    const child = current.childNodes[index];
    if (!child) return { template, node: null };
    current = child;
  }

  return { template, node: current };
}

function getAboutVisualFieldTarget(
  node: Node,
  field: AboutVisualField
): Element | null {
  if (field.kind === "href" || field.kind === "src" || field.kind === "alt") {
    return node.nodeType === Node.ELEMENT_NODE ? node as Element : null;
  }

  if (node.nodeType !== Node.TEXT_NODE) return null;

  const parent = node.parentElement;
  if (!parent) return null;

  return parent.closest("a") ||
    parent.closest("[data-dx-editor-item-id]") ||
    parent;
}

function getAboutVisualFieldState(
  html: string,
  field: AboutVisualField
): string {
  if (typeof document === "undefined") return "";

  const { node } = resolveAboutVisualFieldNode(html, field);
  if (!node) return "";

  const target = getAboutVisualFieldTarget(node, field);
  const state = target?.getAttribute("data-dx-editor-state") || "";

  return state === "hidden" || state === "deleted" ? state : "";
}

function setAboutVisualFieldState(
  html: string,
  field: AboutVisualField,
  status: "hidden" | "deleted" | ""
): string {
  if (typeof document === "undefined") return html;

  const { template, node } = resolveAboutVisualFieldNode(html, field);

  if (!node) {
    throw new Error("无法定位这条内容，未修改。请刷新页面后重试。");
  }

  let target: Element | null = null;

  if (
    field.kind === "href" ||
    field.kind === "src" ||
    field.kind === "alt"
  ) {
    if (node.nodeType !== Node.ELEMENT_NODE) {
      throw new Error("无法定位链接或图片元素。");
    }
    target = node as Element;
  } else {
    if (node.nodeType !== Node.TEXT_NODE) {
      throw new Error("无法定位文字内容。");
    }

    const parent = node.parentElement;
    if (!parent) throw new Error("文字节点不存在父元素。");

    const link = parent.closest("a");

    if (link) {
      target = link;
      if (!link.hasAttribute("data-dx-editor-item-id")) {
        link.setAttribute("data-dx-editor-item-id", field.id);
      }
    } else {
      const wrapper = parent.closest("[data-dx-editor-item-id]");

      if (wrapper) {
        target = wrapper;
      } else {
        const span = document.createElement("span");
        span.setAttribute("data-dx-editor-item-id", field.id);
        node.parentNode?.insertBefore(span, node);
        span.appendChild(node);
        target = span;
      }
    }
  }

  if (!target) throw new Error("无法定位内容元素。");

  if (status) {
    target.setAttribute("data-dx-editor-state", status);
    target.setAttribute("hidden", "");
  } else {
    target.removeAttribute("data-dx-editor-state");
    target.removeAttribute("hidden");
  }

  return template.innerHTML;
}

`;

updated = replaceExactly(
  updated,
  "\n\n\nimport { useEffect",
  "\n\n" + itemHelpers + "\nimport { useEffect",
  "逐条内容状态管理函数"
);

// 6. 为图片字段和链接字段添加稳定标识
updated = replaceExactly(
  updated,
  'id: "href-" + getPath(anchor).join("-"),',
  'id: anchor.getAttribute("data-dx-editor-item-id") || ("href-" + getPath(anchor).join("-")),',
  "链接字段标识"
);

// 7. 删除普通页面的高级 HTML 编辑器
const htmlEditorStart = updated.indexOf(
  '                    <details className="rounded-lg border">'
);
const htmlEditorEndMarker = "                    </details>";
const htmlEditorEnd = updated.indexOf(
  htmlEditorEndMarker,
  htmlEditorStart
);

if (htmlEditorStart < 0 || htmlEditorEnd < 0) {
  throw new Error("无法定位普通页面高级 HTML 编辑器，停止修改。");
}

updated =
  updated.slice(0, htmlEditorStart) +
  updated.slice(htmlEditorEnd + htmlEditorEndMarker.length);

// 8. 替换逐条字段 UI，加入隐藏、删除和恢复
const oldFieldUi = `{aboutVisualFields.filter((field) => field.group === group).map((field) => (
                                <div key={field.id} className="space-y-1">
                                  <label className="block text-sm font-medium text-gray-700">
                                    {field.label}
                                  </label>
                                  {field.kind === "href" ? (
                                    <input
                                      type="text"
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  ) : field.value.length > 100 || field.value.includes("\\n") ? (
                                    <textarea
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      rows={Math.min(6, Math.max(2, field.value.split("\\n").length + 1))}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      className="w-full rounded-md border px-3 py-2 text-sm"
                                    />
                                  )}
                                </div>
                              ))}`;

const newFieldUi = `{aboutVisualFields.filter((field) => field.group === group).map((field) => {
                                const itemState = getAboutVisualFieldState(form.contentHtml, field);
                                return (
                                  <div key={field.id} className="space-y-2 rounded-lg border p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <label className="text-sm font-medium text-gray-700">
                                        {field.label}
                                      </label>
                                      <div className="flex flex-wrap items-center gap-2">
                                        {itemState === "hidden" && <span className="text-xs text-amber-700">已隐藏</span>}
                                        {itemState === "deleted" && <span className="text-xs text-red-700">已删除</span>}
                                        {!itemState && <span className="text-xs text-green-700">显示中</span>}
                                        {itemState ? (
                                          <button
                                            type="button"
                                            className="rounded border px-2 py-1 text-xs"
                                            onClick={() => setForm((current) => ({
                                              ...current,
                                              contentHtml: setAboutVisualFieldState(current.contentHtml, field, "")
                                            }))}
                                          >恢复</button>
                                        ) : (
                                          <>
                                            <button
                                              type="button"
                                              className="rounded border px-2 py-1 text-xs"
                                              onClick={() => setForm((current) => ({
                                                ...current,
                                                contentHtml: setAboutVisualFieldState(current.contentHtml, field, "hidden")
                                              }))}
                                            >隐藏</button>
                                            <button
                                              type="button"
                                              className="rounded border border-red-300 px-2 py-1 text-xs text-red-700"
                                              onClick={() => {
                                                if (!window.confirm("软删除这条内容？原内容会保留，可以恢复。")) return;
                                                setForm((current) => ({
                                                  ...current,
                                                  contentHtml: setAboutVisualFieldState(current.contentHtml, field, "deleted")
                                                }));
                                              }}
                                            >删除</button>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                    {field.kind === "text" && (field.value.length > 100 || field.value.includes("\\n")) ? (
                                      <textarea
                                        value={field.value}
                                        onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                        rows={Math.min(6, Math.max(2, field.value.split("\\n").length + 1))}
                                        className="w-full rounded-md border px-3 py-2 text-sm"
                                      />
                                    ) : (
                                      <input
                                        type="text"
                                        value={field.value}
                                        onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                        className="w-full rounded-md border px-3 py-2 text-sm"
                                      />
                                    )}
                                  </div>
                                );
                              })}`;

updated = replaceExactly(
  updated,
  oldFieldUi,
  newFieldUi,
  "逐条内容管理界面"
);

// 9. 更新空内容提示
updated = updated.replace(
  "当前页面暂未识别到可编辑文字或链接。可以使用下方高级 HTML 编辑。",
  "当前页面暂未识别到可编辑的文字、链接或图片。"
);

// 10. 检查关键代码
for (const token of [
  "setAboutVisualFieldState",
  "getAboutVisualFieldState",
  "data-dx-editor-item-id",
  "软删除这条内容",
  'kind: "src"',
  'kind: "alt"'
]) {
  if (!updated.includes(token)) {
    throw new Error("修改后检查失败：" + token);
  }
}

if (updated === original) {
  throw new Error("文件没有发生变化，停止写入。");
}

// 11. 备份并写入
const backup = file + ".bak-item-editor-" + Date.now();
fs.copyFileSync(file, backup);

try {
  fs.writeFileSync(file, updated, "utf8");
} catch (error) {
  fs.copyFileSync(backup, file);
  throw error;
}

console.log("逐条内容管理修改已写入。");
console.log("已增加：文字、链接、图片字段的独立编辑与状态管理。");
console.log("已保留：板块级隐藏、删除和恢复。");
console.log("普通页面的高级 HTML 编辑框已移除。");
console.log("备份文件：" + backup);
console.log("");
console.log("下一步执行：pnpm ts-check");
