const fs = require("fs");
const path = require("path");

const file = path.join(
  process.cwd(),
  "src/components/admin/page-editor.tsx"
);

const source = fs.readFileSync(file, "utf8");
const directive = "'use client';";

const count = source.split(directive).length - 1;

if (count !== 1) {
  throw new Error("检查失败：use client 指令数量不是 1，停止修改。");
}

const backup = file + ".bak-client-" + Date.now();

fs.copyFileSync(file, backup);

try {
  const updated =
    directive + "\n\n" +
    source.replace(directive, "").replace(/^\s+/, "");

  fs.writeFileSync(file, updated, "utf8");

  if (!fs.readFileSync(file, "utf8").startsWith(directive)) {
    throw new Error("修复验证失败。");
  }

  console.log("修复成功：use client 已移到文件第一行。");
  console.log("备份文件：" + backup);
} catch (error) {
  fs.copyFileSync(backup, file);
  throw error;
}