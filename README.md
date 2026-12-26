# 分子生物学刷题（生物制药 2026.12 题库）

一个免登录、可离线使用的纯静态刷题 PWA。题库来自《分子生物学习题库-生物制药2026.12.pdf》，共 **205 道单选题 + 8 条名词解释 + 12 道问答题**，覆盖 5 个章节。

## 功能

- **章节练习**：按章逐题做，点选项立刻判对错并标出正确答案，自动记住上次位置，可重做本章。
- **随机测试**：从全部单选随机抽 10 / 20 / 50 / 全部，中途可跳题、可交卷，交卷后给分数、用时、逐题回顾；做错的题自动进错题本。
- **答题卡**：网格显示每题状态（未答 / 答对 / 答错 / 已选 / 当前），点击跳题。
- **错题本**：自动收录做错的单选；可点单题或全部重刷，答对后自动移出错题本，答错继续保留。
- **收藏**：单选题和背诵卡片都能收藏，收藏夹里可单独刷 / 单独背。
- **背诵卡片**：名词解释、问答题翻面记忆，自评“会了 / 再背背”，可按题型、掌握状态、收藏筛选，可打乱顺序。
- **学习统计**：已练单选（去重）、累计作答次数、累计正确率、错题数、各章掌握度、最近 7 天刷题量、主观题掌握进度。
- **PWA**：有 manifest 和 Service Worker，可“添加到主屏幕”全屏打开，断网也能用。
- **本地优先**：所有进度、错题、收藏、自评存在浏览器 `localStorage`（键 `mbq_state_v1`），不上传服务器；设置页可一键重置学习数据。

## 本地预览

```bash
node scripts/serve.mjs 4173
# 打开 http://127.0.0.1:4173/
```

> 直接双击 `app/index.html` 也能用（file:// 下同样读写 localStorage，只是没有 Service Worker 离线缓存）。

## 目录结构

```
molecular-biology-quiz-app/
├─ app/                         # 可直接部署的静态站点（发布目录）
│  ├─ index.html
│  ├─ config.js                 # 可选：填 Supabase URL / anon key
│  ├─ manifest.webmanifest
│  ├─ sw.js                     # Service Worker 离线缓存
│  ├─ css/style.css
│  ├─ js/app.js                 # 单页应用逻辑（原生 JS，无依赖）
│  ├─ data/bank.js              # 内置题库 window.QUIZ_BANK（由 JSON 生成）
│  └─ icons/                    # 图标 192 / 512
├─ data/
│  ├─ questions.json            # 结构化题库（唯一数据源）
│  ├─ raw-text.txt / raw-text-runs.json   # PDF 解码中间产物
│  └─ parse-report.txt          # 解析校验报告
├─ scripts/
│  ├─ extract-text.mjs          # 零依赖 PDF 文本提取（Identity-H + ToUnicode CMap）
│  ├─ parse-bank.mjs            # 原始文本 → questions.json
│  ├─ build-bank-js.mjs         # questions.json → app/data/bank.js
│  ├─ gen-supabase-sql.mjs      # questions.json → supabase/setup.sql
│  └─ serve.mjs                 # 本地静态服务器
├─ design/icons/               # 图标 PNG 的 base64 备份（Actions 部署时解码还原 app/icons/*.png）
├─ supabase/setup.sql           # 建表 + RLS 只读策略 + 灌数据（幂等）
└─ package.json
```

## 更新题库

拿到新版 PDF 后：

```bash
# 1. 提取文本（默认读 D:\下载\分子生物学习题库-生物制药2026.12.pdf）
node scripts/extract-text.mjs "新题库.pdf" data/raw-text.txt
# 2. 切题并校验（查看 data/parse-report.txt，确认校验错误为 0）
node scripts/parse-bank.mjs data/raw-text-runs.json data/questions.json
# 3. 生成前端内置题库
node scripts/build-bank-js.mjs
# 4. 如果用了 Supabase，重新生成 SQL 并在控制台执行
node scripts/gen-supabase-sql.mjs
```

## 使用 Supabase 云端题库（可选）

站点默认用内置题库，完全离线可用。想改成云端题库：

1. 在火山引擎 Supabase 创建 workspace（控制台要求完成火山引擎账号实名认证），进入 SQL Editor 执行 `supabase/setup.sql`。
2. 在控制台 Data API 设置里拿到 `URL` 和 `anon` key，填到 `app/config.js`：
   ```js
   window.QUIZ_CONFIG = {
     SUPABASE_URL: 'https://<project-ref>.supabase.co',
     SUPABASE_ANON_KEY: '<anon key>'
   };
   ```
3. 前端启动时会优先从 REST 拉取 `chapters / choice_questions / subjective_questions`，失败自动回退内置题库。表已开启 RLS，匿名只能读。

## 部署

静态站点目录是 `app/`，任意静态托管都能直接发布。仓库自带 GitHub Actions 工作流 `.github/workflows/pages.yml`：推送到 `main` 后自动把 `app/` 发布到 GitHub Pages（工作流会自动尝试开启 Pages，若账号权限受限，可在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**）。上线地址为 `https://<用户名>.github.io/<仓库名>/`。仓库里 `app/icons/*.png` 已提交为真实 PNG，`design/icons/*.b64` 只是备份解码来源。

## 添加到手机主屏幕

- iPhone Safari：打开链接 → 分享按钮 → “添加到主屏幕”。
- 安卓 Chrome / Edge：打开链接 → 右上角菜单 → “添加到主屏幕 / 安装应用”。

首次打开需联网加载一次，之后 Service Worker 会缓存页面与题库，断网也能刷题。

## 题库说明

- 原 PDF 无题目解析文字，App 只展示原题、选项与标准答案，不自行编写解析。
- 章节标题按 PDF 原样保留：第四章 PCR 技术与第五章 DNA 序列测定技术在 PDF 中印在同一行，因此合并为一个章节。
- PDF 中第 30 题与第 88 题（PCR 退火温度）为重复题目，已原样保留未去重。
- 主观题原卷未标章节，统一归为“主观题背诵”。