// 由 data/questions.json 生成站点内置题库 app/data/bank.js
// 用法: node scripts/build-bank-js.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'data', 'questions.json');
const outPath = path.join(root, 'app', 'data', 'bank.js');
const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, '/* 由 data/questions.json 自动生成，请勿手改 */\nwindow.QUIZ_BANK = ' + JSON.stringify(data) + ';\n', 'utf8');
console.log('已生成', path.relative(root, outPath), '（单选', data.choice.length, '，主观题', data.subjective.length, '）');