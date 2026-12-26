// 由 data/questions.json 生成 Supabase 建表 + RLS + 灌数据 SQL（幂等，可反复执行）
// 用法: node scripts/gen-supabase-sql.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'questions.json'), 'utf8'));
const outDir = path.join(root, 'supabase');
fs.mkdirSync(outDir, { recursive: true });

const q = v => {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
};

const lines = [];
lines.push('-- 分子生物学习题库 · Supabase 建表 / RLS / 灌数据脚本（幂等）');
lines.push('-- 来源：data/questions.json，由 scripts/gen-supabase-sql.mjs 生成，请勿手改');
lines.push(`-- 章节 ${data.chapters.length} 个，单选 ${data.choice.length} 道，主观题 ${data.subjective.length} 道`);
lines.push('');
lines.push('-- 1) 表结构');
lines.push(`create table if not exists public.chapters (
  id text primary key,
  title text not null,
  sort_order integer not null default 0
);

create table if not exists public.choice_questions (
  id text primary key,
  chapter_id text not null references public.chapters(id) on delete cascade,
  number integer not null,
  stem text not null,
  options jsonb not null,
  answer text not null check (answer in ('A', 'B', 'C', 'D', 'E')),
  sort_order integer not null default 0
);

create table if not exists public.subjective_questions (
  id text primary key,
  chapter_id text references public.chapters(id) on delete set null,
  type text not null check (type in ('名词解释', '问答题')),
  number integer not null,
  prompt text not null,
  answer text not null,
  sort_order integer not null default 0
);

create index if not exists choice_questions_chapter_idx on public.choice_questions (chapter_id);
create index if not exists choice_questions_sort_idx on public.choice_questions (sort_order);
create index if not exists subjective_questions_sort_idx on public.subjective_questions (sort_order);

-- 2) 行级安全：开启 RLS，仅允许匿名只读（禁止匿名写入 / 修改 / 删除）
alter table public.chapters enable row level security;
alter table public.choice_questions enable row level security;
alter table public.subjective_questions enable row level security;

drop policy if exists "public read chapters" on public.chapters;
drop policy if exists "public read choice_questions" on public.choice_questions;
drop policy if exists "public read subjective_questions" on public.subjective_questions;

create policy "public read chapters" on public.chapters
  for select to anon, authenticated using (true);
create policy "public read choice_questions" on public.choice_questions
  for select to anon, authenticated using (true);
create policy "public read subjective_questions" on public.subjective_questions
  for select to anon, authenticated using (true);

grant select on public.chapters, public.choice_questions, public.subjective_questions to anon, authenticated;
revoke insert, update, delete, truncate on public.chapters, public.choice_questions, public.subjective_questions from anon, authenticated;
`);
lines.push('-- 3) 灌数据（按主键 upsert，重复执行不会产生重复行）');
lines.push('begin;');
lines.push('');
for (const c of data.chapters) {
  lines.push(`insert into public.chapters (id, title, sort_order) values (${q(c.id)}, ${q(c.title)}, ${c.order}) on conflict (id) do update set title = excluded.title, sort_order = excluded.sort_order;`);
}
lines.push('');
data.choice.forEach((item, i) => {
  lines.push(`insert into public.choice_questions (id, chapter_id, number, stem, options, answer, sort_order) values (${q(item.id)}, ${q(item.chapterId)}, ${item.number}, ${q(item.stem)}, ${q(JSON.stringify(item.options))}::jsonb, ${q(item.answer)}, ${i + 1}) on conflict (id) do update set chapter_id = excluded.chapter_id, number = excluded.number, stem = excluded.stem, options = excluded.options, answer = excluded.answer, sort_order = excluded.sort_order;`);
});
lines.push('');
data.subjective.forEach((item, i) => {
  lines.push(`insert into public.subjective_questions (id, chapter_id, type, number, prompt, answer, sort_order) values (${q(item.id)}, null, ${q(item.type)}, ${item.number}, ${q(item.prompt)}, ${q(item.answer)}, ${i + 1}) on conflict (id) do update set type = excluded.type, number = excluded.number, prompt = excluded.prompt, answer = excluded.answer, sort_order = excluded.sort_order;`);
});
lines.push('');
lines.push('commit;');
lines.push('');
lines.push('-- 校验查询（执行后应分别返回 5 / 205 / 8 / 12）');
lines.push('-- select (select count(*) from public.chapters) as chapters,');
lines.push('--        (select count(*) from public.choice_questions) as choice_questions,');
lines.push(`--        (select count(*) from public.subjective_questions where type = '名词解释') as terms,`);
lines.push(`--        (select count(*) from public.subjective_questions where type = '问答题') as essays;`);
lines.push('');

const outPath = path.join(outDir, 'setup.sql');
fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
console.log('已生成', path.relative(root, outPath), `(${fs.statSync(outPath).size} 字节)`);