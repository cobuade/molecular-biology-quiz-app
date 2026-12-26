// 打包成单文件 HTML（所有 CSS / JS / 题库 / 图标内联），方便分享或临时预览
// 用法: node scripts/build-standalone.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'app');
const read = rel => fs.readFileSync(path.join(appDir, rel), 'utf8');

const css = read('css/style.css');
const configJs = read('config.js');
const bankJs = read('data/bank.js');
const appJs = read('js/app.js');
const icon192 = 'data:image/png;base64,' + fs.readFileSync(path.join(appDir, 'icons', 'icon-192.png')).toString('base64');

let html = read('index.html');
html = html.replace(/  <link rel="manifest"[^>]*>\n/, '');
html = html.replace('href="icons/icon-192.png"', `href="${icon192}"`);
html = html.replace('href="icons/icon-192.png"', `href="${icon192}"`);
html = html.replace('  <link rel="stylesheet" href="css/style.css">', `  <style>\n${css}\n  </style>`);
html = html.replace('  <script src="config.js"></script>\n  <script src="data/bank.js"></script>\n  <script src="js/app.js"></script>',
  `  <script>\n${configJs}\n  </script>\n  <script>\n${bankJs}\n  </script>\n  <script>\n${appJs}\n  </script>`);

// 单文件里没有 sw.js / manifest，禁用 Service Worker 注册
html = html.replace("if (!/^https?:$/.test(location.protocol)) return;", "return; // 单文件版不注册 Service Worker");

const manifest = {
  name: '分子生物学刷题',
  short_name: '分子刷题',
  start_url: '.',
  display: 'standalone',
  background_color: '#f3f0e6',
  theme_color: '#0f5c5a',
  icons: [{ src: icon192, sizes: '192x192', type: 'image/png' }]
};
html = html.replace('  <title>', `  <link rel="manifest" href='data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}'>\n  <title>`);

const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'molecular-quiz-standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log('已生成', path.relative(root, outPath), (fs.statSync(outPath).size / 1024).toFixed(1) + ' KB');
