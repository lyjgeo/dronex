const fs = require('fs');
const vm = require('vm');

const file = 'data/source/layout.json';
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

const regex = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
let match;
let tagNumber = 0;
let bad = 0;

while ((match = regex.exec(data.footerHtml)) !== null) {
  tagNumber++;

  const tag = match[0].slice(0, match[0].indexOf('>') + 1);

  if (!/data-sq-inline-script/i.test(tag)) continue;

  try {
    new vm.Script(match[1], {
      filename: file + ' script-tag-' + tagNumber
    });
    console.log('标签 #' + tagNumber + '：通过');
  } catch (error) {
    bad++;
    console.log('\n标签 #' + tagNumber + '：编译失败');
    console.log(error.stack);
    console.log('脚本内容：');
    console.log(match[1]);
  }
}

console.log('\n全部脚本检查完成，错误数量：' + bad);