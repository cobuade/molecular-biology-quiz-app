// 将 PDF 提取出的 runs 按行合并（含上标/下标）并切分为结构化题库
// 用法: node scripts/parse-bank.mjs data/raw-text-runs.json data/questions.json
import fs from 'node:fs';

const runsPath = process.argv[2] || 'data/raw-text-runs.json';
const outPath = process.argv[3] || 'data/questions.json';

const pages = JSON.parse(fs.readFileSync(runsPath, 'utf8'));

const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ', 'i': 'ⁱ' };
function toSup(text) {
  let out = '';
  for (const ch of text) out += (SUP[ch] ?? ch);
  return out;
}

// ---------- 1. 组装带上下标的行 ----------
function pageLines(runs) {
  const sized = runs.map(r => ({ ...r, size: r.size || 209 }));
  const maxSize = Math.max(...sized.map(r => r.size));
  const isSmall = r => r.size < maxSize * 0.85;
  const baseRuns = sized.filter(r => !isSmall(r));
  const smallRuns = sized.filter(isSmall);

  // 基础行按 y 分组
  const groups = [];
  for (const r of baseRuns.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
    let g = groups.find(g => Math.abs(g.y - r.y) <= 1.6);
    if (!g) { g = { y: r.y, items: [] }; groups.push(g); }
    g.items.push({ x: r.x, text: r.text, order: 0 });
  }
  // 小字号 run（本卷全部是上标：10⁹、Mg²⁺、CD4⁺、³²P 等）：
  // 上标位于所属基线之上（y 更小），所以取“基线在它下方且距离 1.5~8pt”的最近一条基础行
  for (const s of smallRuns) {
    let best = null;
    for (const g of groups) {
      const gap = g.y - s.y;
      if (gap > 1.5 && gap < 8) {
        if (!best || gap < best.gap) best = { g, gap };
      }
    }
    if (!best) { groups.push({ y: s.y, items: [{ x: s.x, text: s.text, order: 1 }] }); continue; }
    best.g.items.push({ x: s.x, text: toSup(s.text), order: 1 });
  }
  return groups
    .sort((a, b) => a.y - b.y)
    .map(g => g.items.sort((a, b) => a.x - b.x || a.order - b.order).map(i => i.text).join('').trim())
    .filter(Boolean);
}

const lines = [];
for (const runs of pages) for (const l of pageLines(runs)) lines.push(l);

// 清洗行：去多余空格（保留中文与英文之间的原始内容，仅合并 PDF 强行换行产生的空白）
function clean(s) {
  return s.replace(/[\u00a0\u3000]/g, ' ').replace(/\s+/g, ' ').trim();
}
// 合并 PDF 折行：英文/数字相邻时加空格，中文直接相连
function joinLine(prev, next) {
  if (!prev) return next;
  if (!next) return prev;
  const a = prev[prev.length - 1], b = next[0];
  if (/[A-Za-z0-9\)\]%.,;:]/.test(a) && /[A-Za-z0-9\(\[/]/.test(b)) return prev + ' ' + next;
  return prev + next;
}

// ---------- 2. 切分结构 ----------
const chapters = [];   // { id, title, order }
const choice = [];
const subjective = [];
let curChapter = null;
let section = null;     // 'choice' | 'term' | 'essay'
let curQ = null;        // 当前选择题
let curS = null;        // 当前主观题
let field = null;       // 当前续写字段: stem | opt | answer
let lastNumber = 0;
const report = [];

function newChapter(title) {
  const id = 'c' + (chapters.length + 1);
  curChapter = { id, title: title.replace(/\s+/g, ' ').trim(), order: chapters.length + 1 };
  chapters.push(curChapter);
  lastNumber = 0;
}

for (let raw of lines) {
  let line = clean(raw);
  if (!line) continue;
  // 源 PDF 第 88 题同一行选项里夹了一个不可见杂散字符 U（“高15℃UE.相等”），去掉
  line = line.replace(/U(?=[A-E]\s*[\.、．])/g, '');

  // 章节标题（源 PDF 中“第四章 PCR技术 第五章 DNA序列测定技术”就排在同一行，按一个章节标题保留原文）
  if (/^第[一二三四五六七八九十]+章/.test(line)) {
    const t = line.replace(/(第[一二三四五六七八九十]+章)/g, ' $1 ').replace(/\s+/g, ' ').trim();
    newChapter(t);
    section = null; curQ = null; curS = null; field = null;
    continue;
  }

  // 大题类型
  const secM = /^([一二三])、\s*(单选题|名词解释|问答题)/.exec(line);
  if (secM) {
    section = secM[2] === '单选题' ? 'choice' : secM[2] === '名词解释' ? 'term' : 'essay';
    curQ = null; curS = null; field = null; lastNumber = 0;
    continue;
  }

  if (section === 'choice') {
    const ansM = /^答案[：:]\s*([A-E])/.exec(line);
    if (ansM) {
      if (!curQ) { report.push('答案行没有对应题目: ' + line); continue; }
      curQ.answer = ansM[1];
      field = 'answerDone';
      continue;
    }
    const qM = /^(\d{1,3})\s*[\.、．]\s*(.*)$/.exec(line);
    if (qM && !/^[A-E]/.test(line)) {
      const num = Number(qM[1]);
      if (num !== lastNumber + 1) report.push(`题号不连续: ${curChapter?.title} 上一题 ${lastNumber}, 当前 ${num}`);
      lastNumber = num;
      curQ = { chapterId: curChapter.id, chapterTitle: curChapter.title, number: num, stem: qM[2].trim(), options: [], answer: '' };
      choice.push(curQ);
      field = 'stem';
      continue;
    }
    const optM = /^([A-E])\s*[\.、．]\s*(.*)$/.exec(line);
    if (optM && curQ && curQ.answer === '') {
      let letter = optM[1];
      let text = optM[2].trim();
      // 有些题目的选项排在同一行（如 A.低5℃ B.低15℃ C.高5℃ D.高15℃ E.相等），按 B./C./D./E. 再拆开
      if (letter === 'A') {
        const parts = ('A.' + text).split(/(?=[B-E][\.、．])/);
        if (parts.length > 1) {
          for (const part of parts) {
            const pm = /^([A-E])[\.、．]\s*(.*)$/.exec(part.trim());
            if (!pm) continue;
            curQ.options.push({ letter: pm[1], text: pm[2].trim() });
          }
          field = 'opt:' + (curQ.options.length - 1);
          continue;
        }
      }
      curQ.options.push({ letter, text });
      field = 'opt:' + (curQ.options.length - 1);
      continue;
    }
    // 续行
    if (curQ) {
      if (field === 'stem') curQ.stem = joinLine(curQ.stem, line);
      else if (field && field.startsWith('opt:')) {
        const i = Number(field.slice(4));
        curQ.options[i].text = joinLine(curQ.options[i].text, line);
      } else report.push('未归属行(单选): ' + line);
    } else report.push('未归属行(单选,无题): ' + line);
    continue;
  }

  if (section === 'term' || section === 'essay') {
    const qM = /^(\d{1,2})\s*[\.、．]\s*(.*)$/.exec(line);
    if (qM) {
      const num = Number(qM[1]);
      if (num !== lastNumber + 1) report.push(`主观题号不连续: ${section} 上一题 ${lastNumber}, 当前 ${num}`);
      lastNumber = num;
      curS = { type: section === 'term' ? '名词解释' : '问答题', chapterId: curChapter?.id ?? null, number: num, prompt: '', answer: '', hasAnswer: false };
      subjective.push(curS);
      if (section === 'term') {
        // 名词解释: “术语：释义” 或 “术语:释义”
        let rest = qM[2].trim();
        const splitM = /^([^：:]{1,30})[：:]\s*([\s\S]+)$/.exec(rest);
        if (splitM) { curS.prompt = splitM[1].trim(); curS.answer = splitM[2].trim(); field = 'answer'; }
        else { curS.prompt = rest; field = 'prompt'; }
      } else {
        curS.prompt = qM[2].trim();
        field = 'prompt';
      }
      continue;
    }
    if (!curS) { report.push('未归属行(主观): ' + line); continue; }
    if (section === 'essay' && /^答案\s*[：:；;]/.test(line)) {
      const rest = line.replace(/^答案\s*[：:；;]\s*/, '');
      curS.answer = rest; curS.hasAnswer = true; field = 'answer';
      continue;
    }
    if (field === 'prompt') curS.prompt = joinLine(curS.prompt, line);
    else if (field === 'answer') curS.answer = joinLine(curS.answer, line);
    continue;
  }

  // 处于章节标题之后、题型标题之前的孤立行（一般不会有）
  if (/^一、|^二、|^三、/.test(line)) continue;
  report.push('未归属行(无section): ' + line);
}

// ---------- 3. 规范化与校验 ----------
const errors = [];
for (const q of choice) {
  if (!q.answer) errors.push(`缺答案: ${q.chapterTitle} 第${q.number}题`);
  if (q.options.length !== 5) errors.push(`选项数异常(${q.options.length}): ${q.chapterTitle} 第${q.number}题 ${q.stem.slice(0, 20)}`);
  const letters = q.options.map(o => o.letter).join('');
  if (letters !== 'ABCDE') errors.push(`选项字母异常(${letters}): ${q.chapterTitle} 第${q.number}题`);
  for (const o of q.options) if (!o.text) errors.push(`空选项: ${q.chapterTitle} 第${q.number}题 ${o.letter}`);
  if (!q.stem) errors.push(`空题干: ${q.chapterTitle} 第${q.number}题`);
}
for (const s of subjective) {
  if (s.type === '问答题' && (!s.hasAnswer || !s.answer)) errors.push(`问答题缺答案: 第${s.number}题`);
  if (s.type === '名词解释' && (!s.prompt || !s.answer)) {
    // 没有冒号的条目，尝试从释义中切
  }
}

// 生成最终结构
let qi = 0, si = 0;
const out = {
  meta: {
    title: '分子生物学习题库 · 生物制药 2026.12',
    source: '分子生物学习题库-生物制药2026.12.pdf',
    generatedAt: new Date().toISOString(),
    chapterCount: chapters.length,
    choiceCount: choice.length,
    termCount: subjective.filter(s => s.type === '名词解释').length,
    essayCount: subjective.filter(s => s.type === '问答题').length,
  },
  chapters: chapters.map(c => ({ id: c.id, title: c.title, order: c.order })),
  choice: choice.map(q => ({
    id: 'q' + (++qi),
    chapterId: q.chapterId,
    number: q.number,
    stem: q.stem,
    options: q.options.map(o => o.text),
    answer: q.answer,
  })),
  subjective: subjective.map(s => ({
    id: 's' + (++si),
    type: s.type,
    chapterId: s.chapterId,
    number: s.number,
    prompt: s.prompt,
    answer: s.answer,
  })),
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');

// 报告
const byChapter = chapters.map(c => {
  const qs = choice.filter(q => q.chapterId === c.id);
  return `${c.id} ${c.title}: 单选 ${qs.length} 题（${qs.length ? qs[0].number + '~' + qs[qs.length - 1].number : '-'}）`;
});
const rep = [
  `总页数: ${pages.length}`,
  `章节: ${chapters.length}`,
  ...byChapter,
  `单选题: ${out.meta.choiceCount}`,
  `名词解释: ${out.meta.termCount}`,
  `问答题: ${out.meta.essayCount}`,
  `校验错误: ${errors.length}`,
  ...errors.map(e => '  [ERR] ' + e),
  `解析提示: ${report.length}`,
  ...report.map(e => '  [WARN] ' + e),
].join('\n');
fs.writeFileSync(outPath.replace(/questions\.json$/i, 'parse-report.txt'), rep, 'utf8');
console.log(rep);