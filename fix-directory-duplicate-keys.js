
const fs = require('fs');
const path = require('path');

const file = path.join(
  __dirname,
  'src/components/admin/page-editor.tsx'
);

const original = fs.readFileSync(file, 'utf8');

const oldCode = `function flattenDirectory(
  nodes: DirectoryNode[],
  ancestors: string[] = [],
): Array<{ node: DirectoryNode; label: string }> {
  const result: Array<{ node: DirectoryNode; label: string }> = [];

  for (const node of nodes) {
    const label = [...ancestors, node.label].join(' / ');
    if (node.kind && node.path) result.push({ node, label });
    if (node.children?.length) {
      result.push(...flattenDirectory(node.children, [...ancestors, node.label]));
    }
  }

  return result;
}`;

const newCode = `function flattenDirectory(
  nodes: DirectoryNode[],
  ancestors: string[] = [],
  seenIds: Set<string> = new Set(),
): Array<{ node: DirectoryNode; label: string }> {
  const result: Array<{ node: DirectoryNode; label: string }> = [];

  for (const node of nodes) {
    const label = [...ancestors, node.label].join(' / ');

    // 同一个目录节点只显示一次，避免 React key 重复。
    if (node.kind && node.path && !seenIds.has(node.id)) {
      seenIds.add(node.id);
      result.push({ node, label });
    }

    if (node.children?.length) {
      result.push(
        ...flattenDirectory(
          node.children,
          [...ancestors, node.label],
          seenIds,
        ),
      );
    }
  }

  return result;
}`;

if (!original.includes(oldCode)) {
  console.error('修复中止：没有找到预期的 flattenDirectory 原始代码。');
  console.error('没有修改任何文件。');
  process.exit(1);
}

const backup = file + '.bak-unique-keys-' + Date.now();
const temporary = file + '.tmp';

fs.copyFileSync(file, backup);

try {
  const updated = original.replace(oldCode, newCode);

  if (updated === original || !updated.includes(newCode)) {
    throw new Error('代码替换验证失败');
  }

  fs.writeFileSync(temporary, updated, 'utf8');
  fs.renameSync(temporary, file);

  const verified = fs.readFileSync(file, 'utf8');

  if (!verified.includes(newCode)) {
    throw new Error('写入后的文件验证失败');
  }

  console.log('修复成功。');
  console.log('重复目录 ID 将在展开时自动去重。');
  console.log('原目录顺序和 URL 生成逻辑保持不变。');
  console.log('备份文件：' + backup);
} catch (error) {
  if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  fs.copyFileSync(backup, file);
  console.error('修复失败，已恢复原文件。');
  console.error(error.message);
  process.exit(1);
}
