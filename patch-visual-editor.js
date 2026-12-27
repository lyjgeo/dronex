const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "src/components/admin/page-editor.tsx");
const source = fs.readFileSync(file, "utf8");

const marker = "type AboutVisualField = {";
const stateAnchor = "  const [advancedModuleEdited, setAdvancedModuleEdited] = useState(false);";
const jsxAnchor = "                <EditorField label={selected.kind === 'collection' ? '分类介绍 HTML' : '正文 HTML'}>";

if (source.includes(marker)) {
  throw new Error("检测到可视化编辑代码已存在，为避免重复修改，已停止。");
}
if (!source.includes(stateAnchor)) {
  throw new Error("找不到 state 插入位置，文件未修改。");
}
const jsxStart = source.indexOf(jsxAnchor);
if (jsxStart < 0) {
  throw new Error("找不到正文 HTML 编辑区，文件未修改。");
}
const jsxEndMarker = "                </EditorField>";
const jsxEnd = source.indexOf(jsxEndMarker, jsxStart);
if (jsxEnd < 0) {
  throw new Error("找不到正文 HTML 编辑区结束位置，文件未修改。");
}
const jsxEndFull = jsxEnd + jsxEndMarker.length;

const helper = String.raw`
type AboutVisualField = {
  id: string;
  group: string;
  label: string;
  kind: "text" | "href";
  path: number[];
  value: string;
};

function getAboutVisualFields(html: string): AboutVisualField[] {
  if (typeof document === "undefined") return [];

  const template = document.createElement("template");
  template.innerHTML = html;

  const getPath = (node: Node): number[] => {
    const result: number[] = [];
    let current: Node | null = node;
    while (current && current !== template.content) {
      const parent: Node | null = current.parentNode;
      if (!parent) return [];
      result.unshift(Array.prototype.indexOf.call(parent.childNodes, current));
      current = parent;
    }
    return current === template.content ? result : [];
  };

  const getGroup = (element: Element | null): string => {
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
  };

  const fields: AboutVisualField[] = [];
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        const value = node.nodeValue || "";
        const parent = node.parentElement;
        if (!value.trim() || !parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest("script, style, svg, noscript, template")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  let node: Node | null;
  let textIndex = 0;
  while ((node = walker.nextNode())) {
    const value = node.nodeValue || "";
    const parent = node.parentElement;
    if (!parent) continue;
    const group = getGroup(parent);
    const label = value.trim().replace(/\s+/g, " ").slice(0, 64);
    fields.push({
      id: "text-" + getPath(node).join("-"),
      group,
      label: label || "文字内容 " + (++textIndex),
      kind: "text",
      path: getPath(node),
      value
    });
  }

  template.content.querySelectorAll("a[href]").forEach((anchor) => {
    const value = anchor.getAttribute("href") || "";
    const text = anchor.textContent?.trim().replace(/\s+/g, " ") || "";
    fields.push({
      id: "href-" + getPath(anchor).join("-"),
      group: getGroup(anchor),
      label: "链接地址：" + (text.slice(0, 48) || "未命名链接"),
      kind: "href",
      path: getPath(anchor),
      value
    });
  });

  return fields;
}

function buildAboutVisualHtml(
  html: string,
  fields: AboutVisualField[]
): string {
  if (typeof document === "undefined") return html;

  const template = document.createElement("template");
  template.innerHTML = html;

  for (const field of fields) {
    let current: Node = template.content;
    let valid = true;

    for (const index of field.path) {
      const child = current.childNodes[index];
      if (!child) {
        valid = false;
        break;
      }
      current = child;
    }

    if (!valid) continue;

    if (field.kind === "href" && current.nodeType === Node.ELEMENT_NODE) {
      (current as Element).setAttribute("href", field.value);
    } else if (field.kind === "text" && current.nodeType === Node.TEXT_NODE) {
      current.nodeValue = field.value;
    }
  }

  return template.innerHTML;
}
`;

const stateCode = String.raw`
  const [aboutVisualFields, setAboutVisualFields] = useState<AboutVisualField[]>([]);

  useEffect(() => {
    if (selected?.kind === "page") {
      setAboutVisualFields(getAboutVisualFields(form.contentHtml));
    } else {
      setAboutVisualFields([]);
    }
  }, [selected?.id, selected?.kind, form.contentHtml]);

  const updateAboutVisualField = (id: string, value: string) => {
    const next = aboutVisualFields.map((field) =>
      field.id === id ? { ...field, value } : field
    );
    setAboutVisualFields(next);
    setForm((current) => ({
      ...current,
      contentHtml: buildAboutVisualHtml(current.contentHtml, next)
    }));
  };
`;

const visualUi = String.raw`
                {selected.kind === "page" ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                      <div className="font-semibold">页面可视化编辑</div>
                      <div className="mt-1">
                        直接修改页面文字和链接地址，原有页面结构、样式和布局会保留。
                      </div>
                      <div className="mt-2 text-xs">
                        已识别 {aboutVisualFields.length} 个可编辑项目 · HTML {form.contentHtml.length.toLocaleString()} 个字符
                      </div>
                    </div>

                    {aboutVisualFields.length === 0 ? (
                      <div className="rounded-lg border p-4 text-sm text-gray-500">
                        当前页面暂未识别到可编辑文字或链接。可以使用下方高级 HTML 编辑。
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {Array.from(new Set(aboutVisualFields.map((field) => field.group))).map((group) => (
                          <details key={group} open className="rounded-lg border bg-white">
                            <summary className="cursor-pointer px-4 py-3 font-semibold">
                              {group}
                              <span className="ml-2 text-xs font-normal text-gray-500">
                                {aboutVisualFields.filter((field) => field.group === group).length} 项
                              </span>
                            </summary>
                            <div className="space-y-3 border-t p-4">
                              {aboutVisualFields.filter((field) => field.group === group).map((field) => (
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
                                  ) : field.value.length > 100 || field.value.includes("\n") ? (
                                    <textarea
                                      value={field.value}
                                      onChange={(event) => updateAboutVisualField(field.id, event.target.value)}
                                      rows={Math.min(6, Math.max(2, field.value.split("\n").length + 1))}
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
                              ))}
                            </div>
                          </details>
                        ))}
                      </div>
                    )}

                    <details className="rounded-lg border">
                      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                        高级 HTML 编辑（可选）
                      </summary>
                      <div className="p-3">
                        <textarea
                          value={form.contentHtml}
                          onChange={(event) => setForm((current) => ({
                            ...current,
                            contentHtml: event.target.value
                          }))}
                          rows={18}
                          spellCheck={false}
                          className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                          修改 HTML 后，可视化字段会自动重新识别。
                        </p>
                      </div>
                    </details>
                  </div>
                ) : (
                  <EditorField label={selected.kind === "collection" ? "分类介绍 HTML" : "正文 HTML"}>
                    <textarea
                      value={form.contentHtml}
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        contentHtml: event.target.value
                      }))}
                      rows={18}
                      spellCheck={false}
                      className="w-full rounded-md border px-3 py-2 font-mono text-xs"
                    />
                  </EditorField>
                )}
`;

const updated = source
  .replace(stateAnchor, stateAnchor + "\n" + stateCode)
  .replace(jsxAnchor + source.slice(jsxStart + jsxAnchor.length, jsxEndFull), visualUi);

const finalSource = helper + "\n" + updated;
const backup = file + ".bak-visual-" + Date.now();
const temp = file + ".visual-tmp";

fs.copyFileSync(file, backup);

try {
  fs.writeFileSync(temp, finalSource, "utf8");
  fs.renameSync(temp, file);
  console.log("\n修改成功。");
  console.log("备份文件：" + backup);
  console.log("原文件字符数：" + source.length);
  console.log("新文件字符数：" + finalSource.length);
  console.log("已为所有普通页面加入文字与链接可视化编辑，并保留高级 HTML 编辑。");
} catch (error) {
  try {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
    fs.copyFileSync(backup, file);
  } catch {}
  throw error;
}