// 把 static_site/report.html 打包成一个可双击打开的单文件 HTML（离线兜底用）。
// 用法：node static_site/build-single.mjs
// 产物：static_site/单文件版/数改指导智能体-演示.html
//
// 做法：按 report.html 真实的加载顺序，把全部 CSS、JS、SVG 图标与 WOFF2 字体
// 全部内联为单文件，6 家示例企业与判据数据用 window.__DATASETS 注入，
// 顶栏导航转为页内五节锚点跳转，避免 file:// 下点子页死链。
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const SITE = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(SITE, p), 'utf8');
const buf = (p) => readFileSync(join(SITE, p));
const posixDir = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const posixJoin = (dir, rel) => {
  const parts = (dir ? `${dir}/${rel}` : rel).split('/');
  const stack = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
};

const MIME = {
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

function dataURI(path) {
  const clean = path.split('?')[0].split('#')[0];
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return null;
  const mime = MIME[clean.slice(dot).toLowerCase()];
  if (!mime) return null;
  return `data:${mime};base64,${buf(clean).toString('base64')}`;
}

/* ------------------------------------------------------------ 1. 数据 */
const datasets = {};
for (const p of ['data/criteria.json', 'data/fixtures.json', 'data/policy-notes.json']) {
  datasets[p] = JSON.parse(read(p));
}
for (const f of readdirSync(join(SITE, 'data', 'samples'))) {
  if (!f.endsWith('.json')) continue;
  const body = JSON.parse(read(`data/samples/${f}`));
  datasets[`data/samples/${f}`] = body;
  datasets[`data/samples/${encodeURIComponent(f)}`] = body;
}

/* ------------------------------------------------------------ 2. 模板（report.html） */
let html = read('report.html').replace(/\r\n/g, '\n');
// 资源带 ?v=... 缓存版本号时先归一化，后续标签匹配与内联按无参路径处理
html = html.replace(/((?:href|src)="assets\/[^"?]+)\?v=[^"]*"/g, '$1"');

// 单文件离线版不包含其他子页，把顶栏导航改成报告五节页内直达，去掉死链
html = html.replace(
  /<a class="brand" href="index\.html"/g,
  '<a class="brand" href="#report-paper"'
);
html = html.replace(
  /<a class="report-back" href="index\.html"><span aria-hidden="true">←<\/span> 返回首页<\/a>/g,
  '<span class="report-back" aria-label="离线单文件版">离线单文件版 · 内置 6 家企业报告</span>'
);
html = html.replace(
  /<nav class="topnav" aria-label="页面导航">[\s\S]*?<\/nav>/,
  `<nav class="topnav" aria-label="报告章节导航">
      <a href="#sec-diagnosis">一 · 诊断</a>
      <a href="#sec-pathway">二 · 改造路径</a>
      <a href="#sec-ranking">三 · 投入产出</a>
      <a href="#sec-policy">四 · 政策依据</a>
      <a href="#sec-project-plan" class="is-current" aria-current="page">五 · 执行清单</a>
    </nav>`
);

const cssHrefs = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
const jsSrcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
if (!cssHrefs.length || !jsSrcs.includes('assets/engine.js') || !jsSrcs.includes('assets/app.js')) {
  console.error('report.html 的资源标签对不上（期望 <link rel="stylesheet"> 与 engine.js / app.js 的 script 标签）');
  process.exit(1);
}

/* ------------------------------------------------------------ 3. CSS 内联，字体与背景图转 base64 */
let cssBundle = '';
for (const href of cssHrefs) {
  let css = read(href).replace(/\r\n/g, '\n');
  css = css.replace(/url\((["']?)([^"')]+)\1\)/g, (whole, _quote, ref) => {
    if (/^(data:|https?:|#)/.test(ref)) return whole;
    let uri = null;
    try { uri = dataURI(posixJoin(posixDir(href), ref)); } catch { return whole; }
    return uri ? `url("${uri}")` : whole;
  });
  cssBundle += `\n/* ===== ${href} ===== */\n${css}\n`;
}

/* ------------------------------------------------------------ 4. 图片表（供单文件模式识别） */
const assetMap = {};
const addAsset = (p) => {
  if (p in assetMap) return;
  try {
    const uri = dataURI(p);
    if (uri) assetMap[p] = uri;
  } catch { /* 缺图时保留原路径 */ }
};
['assets/logo-mark-small.svg', 'assets/favicon.svg'].forEach(addAsset);

/* ------------------------------------------------------------ 5. JS 内联 */
function patch(name, from, to, code) {
  if (!code.includes(from)) {
    console.error(`${name} 未匹配到预期代码，检查是否被改过：\n${from}`);
    process.exit(1);
  }
  return code.split(from).join(to);
}

function loadScript(src) {
  let code = read(src).replace(/\r\n/g, '\n');
  if (src === 'assets/app.js') {
    // 优先读内联数据，避开 file:// 下的 fetch 同源限制
    code = patch('assets/app.js', `  async function fetchJSON(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(\`\${url} → HTTP \${response.status}\`);
    return response.json();
  }`, `  async function fetchJSON(url) {
    if (window.__DATASETS && Object.prototype.hasOwnProperty.call(window.__DATASETS, url)) {
      return JSON.parse(JSON.stringify(window.__DATASETS[url]));
    }
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(\`\${url} → HTTP \${response.status}\`);
    return response.json();
  }`, code);
  }
  return code;
}

/* ------------------------------------------------------------ 6. 组装 HTML */
const firstLink = `<link rel="stylesheet" href="${cssHrefs[0]}">`;
html = html.replace(firstLink, () => `<style>\n${cssBundle}\n</style>`);
for (const href of cssHrefs.slice(1)) {
  html = html.split(`<link rel="stylesheet" href="${href}">`).join('');
}

// 标签里写死的图片直接换 data URI（含 logo 等 assets/ 下的 svg）
html = html.replace(/(data-image|src)="(assets\/[^"]+)"/g, (whole, attr, ref) => {
  let uri = null;
  try { uri = dataURI(ref); } catch { return whole; }
  return uri ? `${attr}="${uri}"` : whole;
});

// favicon 走 <link rel="icon">，不内联会留下指向 assets/ 的死链
html = html.replace(/<link rel="icon"([^>]*?)href="(assets\/[^"]+)"/g, (whole, attrs, ref) => {
  let uri = null;
  try { uri = dataURI(ref); } catch { return whole; }
  return uri ? `<link rel="icon"${attrs}href="${uri}"` : whole;
});

// 脚本逐个就地替换，顺序不变；在 engine.js 之前注入数据表与资产表
for (const src of jsSrcs) {
  const tag = `<script src="${src}"></script>`;
  if (src.startsWith('http://') || src.startsWith('https://')) {
    html = html.split(tag).join('');
    continue;
  }
  const head = src === 'assets/engine.js'
    ? `<script>window.__ASSETS = ${JSON.stringify(assetMap)};</script>\n<script>window.__DATASETS = ${JSON.stringify(datasets)};</script>\n`
    : '';
  // 防止内联脚本中意外出现 </script> 闭合标签
  const safeCode = loadScript(src).replace(/<\/script>/gi, '<\\/script>');
  html = html.split(tag).join(`${head}<script>\n${safeCode}\n</script>`);
}

if (html.includes('<script src="assets/') || html.includes('href="assets/')) {
  console.error('仍有未内联的本地资源链接，请检查 report.html 的标签写法');
  process.exit(1);
}

/* ------------------------------------------------------------ 7. 输出 */
const outDir = join(SITE, '单文件版');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, '数改指导智能体-演示.html');
writeFileSync(out, html, 'utf8');
console.log('输出', out, Math.round(statSync(out).size / 1024 / 1024 * 10) / 10 + 'MB');
