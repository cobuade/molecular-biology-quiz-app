// 从 PDF 中按页序提取题库文本（零第三方依赖）
// 用法: node scripts/extract-text.mjs <input.pdf> <output.txt>
import fs from 'node:fs';
import zlib from 'node:zlib';

const pdfPath = process.argv[2];
const outPath = process.argv[3];
if (!pdfPath || !outPath) {
  console.error('用法: node scripts/extract-text.mjs <input.pdf> <output.txt>');
  process.exit(1);
}

const buf = fs.readFileSync(pdfPath);
const raw = buf.toString('latin1');

// ---------- 1. 解析所有间接对象 ----------
const objects = new Map(); // num -> { dict: string, streamStart: number, streamEnd: number } | { dict }
{
  const re = /(\d+)\s+0\s+obj\b/g;
  let m;
  while ((m = re.exec(raw))) {
    const num = Number(m[1]);
    const bodyStart = re.lastIndex;
    const end = raw.indexOf('endobj', bodyStart);
    if (end < 0) break;
    const body = raw.slice(bodyStart, end);
    const sIdx = body.indexOf('stream');
    if (sIdx >= 0) {
      let dict = body.slice(0, sIdx);
      let start = bodyStart + sIdx + 6;
      if (raw[start] === '\r') start++;
      if (raw[start] === '\n') start++;
      let stop = bodyStart + body.lastIndexOf('endstream');
      // 优先用 /Length 精确取流长度（压缩数据末尾可能恰好是 \r/\n 字节，不能随意裁剪）
      const lenM = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(body.slice(0, sIdx));
      if (lenM) stop = start + Number(lenM[1]);
      else while (stop > start && (raw[stop - 1] === '\n' || raw[stop - 1] === '\r')) stop--;
      objects.set(num, { dict, streamStart: start, streamEnd: stop });
    } else {
      objects.set(num, { dict: body });
    }
    re.lastIndex = end + 6;
  }
}

function getStream(num) {
  const o = objects.get(num);
  if (!o || o.streamStart == null) return null;
  const data = buf.subarray(o.streamStart, o.streamEnd);
  if (/\/FlateDecode/.test(o.dict)) {
    try { return zlib.inflateSync(data).toString('latin1'); } catch { return null; }
  }
  return data.toString('latin1');
}

// ---------- 2. 解析 ToUnicode CMap ----------
const cmap = new Map();
for (const [num, o] of objects) {
  if (!/\/ToUnicode\s+\d+\s+0\s+R/.test(o.dict)) continue;
  const ref = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(o.dict)[1];
  const txt = getStream(Number(ref)) || '';
  for (const m of txt.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
    if (m[1].length === 4 && !/begin|end/.test(m[0])) {
      const code = parseInt(m[1], 16);
      const u = m[2];
      let str = '';
      for (let i = 0; i + 4 <= u.length; i += 4) str += String.fromCharCode(parseInt(u.slice(i, i + 4), 16));
      if (str) cmap.set(code, str);
    }
  }
  for (const blk of txt.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const a = parseInt(m[1], 16), b = parseInt(m[2], 16), c = parseInt(m[3], 16);
      for (let i = a; i <= b; i++) cmap.set(i, String.fromCharCode(c + (i - a)));
    }
  }
}

// ---------- 3. 按页序取内容流 ----------
const pageNums = [];
function resolveRef(dict, key) {
  const m = new RegExp('/' + key + '\\s+(\\d+)\\s+0\\s+R').exec(dict);
  return m ? Number(m[1]) : null;
}
function walk(nodeNum) {
  const o = objects.get(nodeNum);
  if (!o) return;
  if (/\/Type\s*\/Pages\b/.test(o.dict)) {
    const kidsM = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict);
    if (kidsM) {
      for (const k of kidsM[1].matchAll(/(\d+)\s+0\s+R/g)) walk(Number(k[1]));
    }
  } else if (/\/Type\s*\/Page\b/.test(o.dict)) {
    pageNums.push(nodeNum);
  }
}
let catalogNum = null;
for (const [num, o] of objects) if (/\/Type\s*\/Catalog\b/.test(o.dict)) { catalogNum = num; break; }
if (catalogNum == null) throw new Error('找不到 Catalog');
walk(resolveRef(objects.get(catalogNum).dict, 'Pages'));

function decodeHex(h) {
  let s = '';
  for (let i = 0; i + 4 <= h.length; i += 4) {
    const code = parseInt(h.slice(i, i + 4), 16);
    s += cmap.get(code) ?? '';
  }
  return s;
}

const allRuns = [];
// 一页内容流 -> 按 y/x 归并成行
function pageToLines(content) {
  const runs = [];
  allRuns.push(runs);
  const blocks = content.split('BT').slice(1);
  for (const blk of blocks) {
    const et = blk.indexOf('ET');
    const seg = et >= 0 ? blk.slice(0, et) : blk;
    const tm = /([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm/.exec(seg);
    let x = 0, y = 0;
    if (tm) { x = parseFloat(tm[5]); y = parseFloat(tm[6]); }
    const tf = /\/FT\d+\s+([\d.]+)\s+Tf/.exec(seg);
    const size = tf ? parseFloat(tf[1]) : 0;
    let text = '';
    for (const m of seg.matchAll(/<([0-9A-Fa-f]+)>/g)) text += decodeHex(m[1]);
    if (text) runs.push({ x, y, size, text });
  }
  runs.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
  const lines = [];
  for (const r of runs) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - r.y) <= 2) {
      last.parts.push(r);
    } else {
      lines.push({ y: r.y, parts: [r] });
    }
  }
  return lines.map(l => l.parts.sort((a, b) => a.x - b.x).map(p => p.text).join('').trim()).filter(Boolean);
}

const allPages = [];
for (const pn of pageNums) {
  const o = objects.get(pn);
  let c = o.dict;
  const cref = /\/Contents\s+(\d+)\s+0\s+R/.exec(c);
  let content = '';
  if (cref) {
    content = getStream(Number(cref[1])) || '';
  } else {
    const arr = /\/Contents\s*\[([^\]]*)\]/.exec(c);
    if (arr) for (const k of arr[1].matchAll(/(\d+)\s+0\s+R/g)) content += getStream(Number(k[1])) || '';
  }
  allPages.push(pageToLines(content));
}

const out = allPages.map((lines, i) => `=====PAGE ${i + 1}=====\n` + lines.join('\n')).join('\n');
fs.writeFileSync(outPath, out, 'utf8');
fs.writeFileSync(outPath.replace(/\.txt$/i, '-runs.json'), JSON.stringify(allRuns), 'utf8');
console.log(`页数: ${pageNums.length}, CMap 条目: ${cmap.size}, 输出: ${outPath}`);