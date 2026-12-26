/* 分子生物学刷题 · 单页应用逻辑（原生 JS，无依赖） */
(function () {
  'use strict';

  // ==================== 数据 ====================
  let BANK = window.QUIZ_BANK || { meta: {}, chapters: [], choice: [], subjective: [] };
  const CFG = window.QUIZ_CONFIG || {};
  const app = document.getElementById('app');

  let CH = {}, QBY = {}, SBY = {}, CH_Q = {};
  function initMaps() {
    CH = {}; QBY = {}; SBY = {}; CH_Q = {};
    BANK.chapters.forEach(c => { CH[c.id] = c; CH_Q[c.id] = []; });
    BANK.choice.forEach(q => { QBY[q.id] = q; (CH_Q[q.chapterId] || (CH_Q[q.chapterId] = [])).push(q); });
    BANK.subjective.forEach(s => { SBY[s.id] = s; });
  }

  const KEY = 'mbq_state_v1';
  const EXAM_KEY = 'mbq_exam_v1';

  function defaultState() {
    return { choiceProgress: {}, chapterDone: {}, chapterPos: {}, wrong: {}, favChoice: {}, favSubj: {}, subjProgress: {}, daily: {}, lastExam: null };
  }
  let state = defaultState();
  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      return Object.assign(defaultState(), s || {});
    } catch (e) { return defaultState(); }
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 隐私模式忽略 */ }
  }

  // ==================== 工具 ====================
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const pad2 = n => (n < 10 ? '0' : '') + n;
  function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayKey() { return dateKey(new Date()); }
  function fmtTime(sec) { sec = Math.max(0, sec | 0); return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60); }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function optIdx(letter) { return LETTERS.indexOf(letter); }
  function optLetterText(q, letter) {
    const i = optIdx(letter);
    return i >= 0 && q.options[i] != null ? letter + '. ' + q.options[i] : letter;
  }

  function recordDaily(ok) {
    const k = todayKey();
    const d = state.daily[k] || (state.daily[k] = { a: 0, c: 0 });
    d.a++; if (ok) d.c++;
  }

  function recordChoice(q, chosen, mode) {
    const ok = chosen === q.answer;
    const rec = state.choiceProgress[q.id] || (state.choiceProgress[q.id] = { attempts: 0, correct: 0, lastCorrect: false });
    rec.attempts++; if (ok) rec.correct++; rec.lastCorrect = ok; rec.lastAt = Date.now();
    recordDaily(ok);
    if (mode === 'wrong') { if (ok) delete state.wrong[q.id]; else state.wrong[q.id] = true; }
    else if (mode !== 'fav' && mode !== 'exam') { if (ok) { /* 保留历史错题标记 */ } else state.wrong[q.id] = true; }
    else if (mode === 'exam') { if (!ok) state.wrong[q.id] = true; }
    return ok;
  }

  function totals() {
    let done = 0, ok = 0, attempts = 0, correct = 0;
    BANK.choice.forEach(q => {
      const p = state.choiceProgress[q.id];
      if (p) { done++; attempts += p.attempts; correct += p.correct; if (p.lastCorrect) ok++; }
    });
    return { done, ok, attempts, correct, accuracy: attempts ? Math.round(correct / attempts * 100) : 0 };
  }
  function chapterStats(cid) {
    const qs = CH_Q[cid] || [];
    let done = 0, ok = 0, attempts = 0, correct = 0;
    qs.forEach(q => {
      const p = state.choiceProgress[q.id];
      if (p) { done++; attempts += p.attempts; correct += p.correct; if (p.lastCorrect) ok++; }
    });
    return { total: qs.length, done, ok, attempts, correct, accuracy: attempts ? Math.round(correct / attempts * 100) : 0 };
  }
  function knownSubj(type) {
    return BANK.subjective.filter(s => (!type || s.type === type) && state.subjProgress[s.id] === 'known').length;
  }

  let toastTimer = null;
  function toast(text) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
  }

  function topbar(title, rightHtml) {
    return `<header class="topbar">
      <button class="iconbtn" data-action="back" aria-label="返回">‹</button>
      <div class="tb-title">${esc(title)}</div>
      ${rightHtml || ''}
    </header>`;
  }

  function showConfirm(title, text, onOk, okLabel, cancelLabel) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-mask';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="btn-row">
        <button class="btn ghost" data-mc="cancel">${esc(cancelLabel || '取消')}</button>
        <button class="btn primary" data-mc="ok">${esc(okLabel || '确定')}</button>
      </div>
    </div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => {
      if (e.target === wrap) { wrap.remove(); return; }
      const b = e.target.closest('[data-mc]');
      if (!b) return;
      const c = b.dataset.mc; wrap.remove();
      if (c === 'ok') onOk();
    });
  }

  // ==================== 首页 ====================
  function renderHome() {
    const t = totals();
    const today = state.daily[todayKey()] || { a: 0, c: 0 };
    const wrongCount = Object.keys(state.wrong).length;
    const favCount = Object.keys(state.favChoice).length + Object.keys(state.favSubj).length;
    const subjTotal = BANK.subjective.length;
    const knownCount = knownSubj();
    const totalChoice = BANK.choice.length;
    const pct = totalChoice ? Math.round(t.done / totalChoice * 100) : 0;

    const chapterCards = BANK.chapters.map(c => {
      const s = chapterStats(c.id);
      const p = s.total ? Math.round(s.done / s.total * 100) : 0;
      const meta = s.done
        ? `${s.done}/${s.total} 题 · 正确率 ${s.accuracy}%`
        : `${s.total} 题 · 点击开始`;
      return `<a class="chapter-card" href="#/practice/${c.id}">
        <div class="cc-main">
          <div class="cc-title">${esc(c.title)}</div>
          <div class="cc-meta">${meta}</div>
          <div class="bar"><i style="width:${p}%"></i></div>
        </div>
        <div class="cc-arrow">›</div>
      </a>`;
    }).join('');

    app.innerHTML = `<div class="home">
      <section class="hero">
        <div class="hero-badge">生物制药 · 2026.12 题库</div>
        <h1>分子生物学刷题</h1>
        <p class="hero-sub">${totalChoice} 道单选 · ${BANK.meta.termCount || 8} 条名词解释 · ${BANK.meta.essayCount || 12} 道问答题</p>
        <div class="hero-stats">
          <div><b>${t.done}</b><span>已练单选</span></div>
          <div><b>${t.accuracy}%</b><span>累计正确率</span></div>
          <div><b>${today.a}</b><span>今日刷题</span></div>
        </div>
        <div class="hero-progress"><i style="width:${pct}%"></i></div>
      </section>

      <section class="quick-grid">
        <a class="quick" href="#/exam">
          <span class="qi">🎯</span><b>随机测试</b><small>抽题模考 · 自动判分</small>
        </a>
        <a class="quick" href="#/wrong">
          <span class="qi">📕</span><b>错题本</b><small>${wrongCount ? wrongCount + ' 道待攻克' : '暂无错题'}</small>
        </a>
        <a class="quick" href="#/favorites">
          <span class="qi">⭐</span><b>我的收藏</b><small>${favCount ? favCount + ' 项已收藏' : '收藏常错的题'}</small>
        </a>
        <a class="quick" href="#/cards">
          <span class="qi">🃏</span><b>背诵卡片</b><small>${knownCount}/${subjTotal} 已掌握</small>
        </a>
      </section>

      <section class="section">
        <div class="sec-head"><h2>章节练习</h2><a class="link" href="#/stats">学习统计 ›</a></div>
        ${chapterCards || '<div class="empty"><p>题库为空</p></div>'}
      </section>
      <p class="footer-note">题库来源：《分子生物学习题库-生物制药2026.12》</p>
    </div>`;
  }

  // ==================== 练习（章节 / 错题 / 收藏） ====================
  let practice = null;
  let sheetOpen = false;

  function practiceMap() {
    if (!practice) return {};
    return practice.mode === 'chapter' ? (state.chapterDone[practice.chapterId] || {}) : practice.answers;
  }

  function renderPracticeView(cid, startStr) {
    const qs = CH_Q[cid] || [];
    if (!qs.length) {
      app.innerHTML = topbar('章节练习') + `<div class="page"><div class="empty"><div class="em-ico">📭</div><h3>本章暂无题目</h3></div></div>`;
      return;
    }
    if (!practice || practice.mode !== 'chapter' || practice.chapterId !== cid) {
      let idx = startStr != null ? parseInt(startStr, 10) : (state.chapterPos[cid] || 0);
      if (isNaN(idx)) idx = state.chapterPos[cid] || 0;
      idx = Math.max(0, Math.min(idx, qs.length - 1));
      practice = { mode: 'chapter', chapterId: cid, ids: qs.map(q => q.id), idx, answers: null, done: false };
    } else if (startStr != null) {
      const i = parseInt(startStr, 10);
      if (!isNaN(i)) practice.idx = Math.max(0, Math.min(i, qs.length - 1));
    }
    drawPractice();
  }

  function renderWrongRun(startStr) {
    if (!practice || practice.mode !== 'wrong') {
      const ids = BANK.choice.filter(q => state.wrong[q.id]).map(q => q.id);
      if (!ids.length) { location.hash = '#/wrong'; return; }
      let idx = startStr != null ? parseInt(startStr, 10) : 0;
      if (isNaN(idx)) idx = 0;
      idx = Math.max(0, Math.min(idx, ids.length - 1));
      practice = { mode: 'wrong', ids, idx, answers: {}, done: false };
    } else if (startStr != null) {
      const i = parseInt(startStr, 10);
      if (!isNaN(i)) practice.idx = Math.max(0, Math.min(i, practice.ids.length - 1));
    }
    drawPractice();
  }

  function renderFavRun(startStr) {
    if (!practice || practice.mode !== 'fav') {
      const ids = BANK.choice.filter(q => state.favChoice[q.id]).map(q => q.id);
      if (!ids.length) { location.hash = '#/favorites'; return; }
      let idx = startStr != null ? parseInt(startStr, 10) : 0;
      if (isNaN(idx)) idx = 0;
      idx = Math.max(0, Math.min(idx, ids.length - 1));
      practice = { mode: 'fav', ids, idx, answers: {}, done: false };
    } else if (startStr != null) {
      const i = parseInt(startStr, 10);
      if (!isNaN(i)) practice.idx = Math.max(0, Math.min(i, practice.ids.length - 1));
    }
    drawPractice();
  }

  function modeTitle() {
    if (practice.mode === 'chapter') return CH[practice.chapterId] ? CH[practice.chapterId].title : '章节练习';
    if (practice.mode === 'wrong') return '错题重练';
    return '收藏题练习';
  }

  function drawPractice() {
    if (!practice) { location.hash = '#/'; return; }
    if (practice.done) return drawPracticeDone();
    if (practice.idx >= practice.ids.length) practice.idx = practice.ids.length - 1;
    const p = practice, n = p.ids.length, q = QBY[p.ids[p.idx]];
    if (!q) { location.hash = '#/'; return; }
    const map = practiceMap();
    const chosen = map[q.id] || null;
    const locked = !!chosen;
    const correct = locked && chosen === q.answer;
    const isFav = !!state.favChoice[q.id];
    const progress = Math.round((p.idx) / n * 100);

    const optsHtml = q.options.map((text, i) => {
      const L = LETTERS[i];
      let cls = 'opt';
      if (locked) {
        if (L === q.answer) cls += ' right';
        else if (L === chosen) cls += ' wrong';
        else cls += ' dim';
      }
      return `<button class="${cls}" data-action="opt" data-opt="${L}" ${locked ? 'disabled' : ''}>
        <span class="ol">${L}</span><span class="ot">${esc(text)}</span>
      </button>`;
    }).join('');

    let feedback = '';
    if (locked) {
      if (correct) {
        feedback = `<div class="feedback ok"><b>回答正确 ✓</b>　正确答案：<b>${q.answer}</b>${p.mode === 'wrong' ? '<div class="fb-tip">已从错题本移出</div>' : ''}</div>`;
      } else {
        feedback = `<div class="feedback bad"><b>回答错误</b>　你选了 ${chosen}　正确答案：<b>${q.answer}</b><div class="fb-tip">${esc(optLetterText(q, q.answer))}</div></div>`;
      }
    }

    let banner = '';
    if (p.mode === 'wrong') banner = `<div class="banner">错题重练：答对后自动移出错题本，答错继续保留。</div>`;

    let sheet = '';
    if (sheetOpen) {
      const cells = p.ids.map((id, i) => {
        const ans = map[id];
        const qq = QBY[id]; if (!qq) return '';
        let cls = 'card-cell';
        if (ans) cls += ans === qq.answer ? ' ok' : ' bad';
        if (i === p.idx) cls += ' cur';
        return `<button class="${cls}" data-action="sheet-jump" data-idx="${i}">${i + 1}</button>`;
      }).join('');
      sheet = `<div class="sheet-mask" data-action="sheet-mask">
        <div class="sheet">
          <div class="sheet-head"><h3>答题卡</h3><button class="iconbtn" data-action="sheet-close" aria-label="关闭">×</button></div>
          <div class="sheet-legend"><span><i class="lg-todo"></i>未答</span><span><i class="lg-ok"></i>答对</span><span><i class="lg-bad"></i>答错</span><span><i class="lg-cur"></i>当前</span></div>
          <div class="card-grid">${cells}</div>
        </div>
      </div>`;
    }

    const isLast = p.idx === n - 1;
    app.innerHTML = `${topbar(modeTitle(), p.mode === 'chapter' ? `<span class="tb-ghost" data-action="practice-restart">重做本章</span>` : '')}
      <div class="page">
        ${banner}
        <div class="qhead">
          <div class="qh-sub"><span>第 ${p.idx + 1} / ${n} 题</span><span>${locked ? '已作答' : '请选择答案'}</span></div>
          <div class="bar"><i style="width:${progress}%"></i></div>
        </div>
        <div class="question">
          <div class="q-top">
            <span class="q-no">原题第 ${q.number} 题</span>
            <button class="fav-btn ${isFav ? 'on' : ''}" data-action="toggle-choice-fav" data-id="${q.id}">${isFav ? '★ 已收藏' : '☆ 收藏'}</button>
          </div>
          <div class="q-stem">${esc(q.stem)}</div>
          <div class="opts">${optsHtml}</div>
          ${feedback}
          <div class="q-actions">
            <div class="btn-row">
              <button class="btn" data-action="practice-sheet">答题卡</button>
              <button class="btn" data-action="practice-prev" ${p.idx === 0 ? 'disabled' : ''}>上一题</button>
              <button class="btn ${locked ? 'primary' : ''}" data-action="practice-next">${isLast ? '完成' : '下一题'}</button>
            </div>
          </div>
        </div>
      </div>${sheet}`;
  }

  function drawPracticeDone() {
    const p = practice;
    let title = '练习完成', body = '';
    if (p.mode === 'chapter') {
      const s = chapterStats(p.chapterId);
      title = '本章练习完成';
      body = `<div class="result-hero">
          <div class="score-big">${s.accuracy}<small>%</small></div>
          <div class="score-sub">${esc(CH[p.chapterId].title)}</div>
          <div class="score-meta"><span>已练 ${s.done}/${s.total} 题</span><span>当前掌握 ${s.ok} 题</span></div>
        </div>
        <div class="btn-row" style="margin-bottom:10px">
          <button class="btn" data-action="practice-restart">再练一遍</button>
          <a class="btn primary" href="#/">返回首页</a>
        </div>
        <a class="btn big" href="#/stats">查看学习统计</a>`;
    } else if (p.mode === 'wrong') {
      const remain = Object.keys(state.wrong).length;
      title = '错题重练完成';
      body = `<div class="empty" style="padding-top:16px">
          <div class="em-ico">${remain ? '📕' : '🎉'}</div>
          <h3>${remain ? '还有 ' + remain + ' 道错题待攻克' : '错题已经全部消灭'}</h3>
          <p>${remain ? '答错的题会继续留在错题本里' : '答对的错题都已移出错题本'}</p>
        </div>
        <div class="btn-row">
          <a class="btn" href="#/wrong">返回错题本</a>
          <a class="btn primary" href="#/">返回首页</a>
        </div>`;
    } else {
      title = '收藏题练习完成';
      body = `<div class="empty" style="padding-top:16px">
          <div class="em-ico">⭐</div>
          <h3>收藏题已经练完一遍</h3>
          <p>可以再刷一遍巩固，或回收藏夹看看其他题</p>
        </div>
        <div class="btn-row">
          <a class="btn" href="#/favorites">返回收藏夹</a>
          <a class="btn primary" href="#/">返回首页</a>
        </div>`;
    }
    app.innerHTML = `${topbar(title)}<div class="page">${body}</div>`;
  }

  // ==================== 随机测试 ====================
  let exam = null;
  let examCount = 20;
  let examSheetOpen = false;
  let examTimer = null;
  let lastExamFilterWrong = false;

  function stopTimer() { if (examTimer) { clearInterval(examTimer); examTimer = null; } }
  function loadExam() { try { return JSON.parse(localStorage.getItem(EXAM_KEY) || 'null'); } catch (e) { return null; } }
  function saveExam() { try { localStorage.setItem(EXAM_KEY, JSON.stringify(exam)); } catch (e) { /* ignore */ } }
  function clearExam() { try { localStorage.removeItem(EXAM_KEY); } catch (e) { /* ignore */ } }

  function renderExamSetup() {
    const t = totals();
    const counts = [10, 20, 50, 0];
    const chips = counts.map(n => `<button class="chip ${examCount === n ? 'on' : ''}" data-action="exam-count" data-n="${n}">${n === 0 ? '全部 ' + BANK.choice.length : n + ' 题'}</button>`).join('');
    app.innerHTML = `${topbar('随机测试')}
      <div class="page">
        <div class="panel">
          <h2 style="font-size:19px;margin-bottom:6px">随机抽题测试</h2>
          <p style="color:var(--ink-soft);font-size:14px;margin-bottom:14px">从全部 ${BANK.choice.length} 道单选题里随机抽题，作答过程中不显示对错，交卷后统一判分并给出逐题回顾，做错的题自动进错题本。</p>
          <div style="font-size:13.5px;font-weight:700;margin-bottom:8px">选择题量</div>
          <div class="chip-row" style="margin-bottom:16px">${chips}</div>
          <button class="btn primary big" data-action="exam-start">开始测试</button>
        </div>
        <div class="panel" style="font-size:13.5px;color:var(--ink-soft);line-height:1.75">
          <b style="color:var(--ink)">小提示</b><br>
          · 测试中途可以点“答题卡”任意跳题，中途退出会自动保存本次作答，下次进来可继续。<br>
          · 已练 ${t.done}/${BANK.choice.length} 题，累计正确率 ${t.accuracy}%。
        </div>
      </div>`;
  }

  function renderExamRun() {
    if (!exam) exam = loadExam();
    if (!exam || !exam.ids || !exam.ids.length) { location.hash = '#/exam'; return; }
    drawExamRun();
  }

  function drawExamRun() {
    if (!exam) return;
    const n = exam.ids.length;
    if (exam.idx >= n) exam.idx = n - 1;
    const q = QBY[exam.ids[exam.idx]];
    const answeredCount = exam.ids.filter(id => exam.answers[id]).length;
    const cur = exam.answers[q.id] || null;
    const optsHtml = q.options.map((text, i) => {
      const L = LETTERS[i];
      return `<button class="opt ${cur === L ? 'sel' : ''}" data-action="exam-opt" data-opt="${L}">
        <span class="ol">${L}</span><span class="ot">${esc(text)}</span>
      </button>`;
    }).join('');

    let sheet = '';
    if (examSheetOpen) {
      const cells = exam.ids.map((id, i) => {
        const qq = QBY[id]; if (!qq) return '';
        let cls = 'card-cell';
        if (exam.answers[id]) cls += ' done';
        if (i === exam.idx) cls += ' cur';
        return `<button class="${cls}" data-action="exam-jump" data-idx="${i}">${i + 1}</button>`;
      }).join('');
      sheet = `<div class="sheet-mask" data-action="exam-sheet-mask">
        <div class="sheet">
          <div class="sheet-head"><h3>答题卡（已答 ${answeredCount}/${n}）</h3><button class="iconbtn" data-action="exam-sheet-close" aria-label="关闭">×</button></div>
          <div class="sheet-legend"><span><i class="lg-todo"></i>未答</span><span><i class="lg-ok"></i>已答</span><span><i class="lg-cur"></i>当前</span></div>
          <div class="card-grid">${cells}</div>
        </div>
      </div>`;
    }

    app.innerHTML = `${topbar('随机测试', `<button class="tb-link" data-action="exam-submit">交卷</button>`)}
      <div class="page">
        <div class="qhead">
          <div class="qh-sub"><span>第 ${exam.idx + 1} / ${n} 题 · 已答 ${answeredCount}</span><span class="cell-timer" id="examTimer">00:00</span></div>
          <div class="bar"><i style="width:${Math.round((exam.idx + 1) / n * 100)}%"></i></div>
        </div>
        <div class="question">
          <div class="q-top"><span class="q-no">原题第 ${q.number} 题</span><span style="font-size:12px;color:var(--ink-soft)">测试模式不显示对错</span></div>
          <div class="q-stem">${esc(q.stem)}</div>
          <div class="opts">${optsHtml}</div>
          <div class="q-actions">
            <div class="btn-row">
              <button class="btn" data-action="exam-sheet">答题卡</button>
              <button class="btn" data-action="exam-prev" ${exam.idx === 0 ? 'disabled' : ''}>上一题</button>
              <button class="btn primary" data-action="exam-next" ${exam.idx === n - 1 ? 'disabled' : ''}>下一题</button>
            </div>
            <div class="btn-row" style="margin-top:10px">
              <button class="btn gold" data-action="exam-submit">交卷并查看成绩</button>
            </div>
          </div>
        </div>
      </div>${sheet}`;

    stopTimer();
    const tick = () => {
      const el = document.getElementById('examTimer');
      if (el && exam) el.textContent = fmtTime(Math.floor((Date.now() - exam.startedAt) / 1000));
    };
    tick();
    examTimer = setInterval(tick, 1000);
  }

  function startExam() {
    const pool = shuffle(BANK.choice.map(q => q.id));
    const n = examCount === 0 ? pool.length : Math.min(examCount, pool.length);
    exam = { ids: pool.slice(0, n), answers: {}, idx: 0, startedAt: Date.now() };
    saveExam();
    location.hash = '#/exam-run';
  }

  function finishExam() {
    if (!exam) return;
    const total = exam.ids.length;
    let score = 0;
    exam.ids.forEach(id => {
      const q = QBY[id]; if (!q) return;
      const ans = exam.answers[id];
      if (!ans) return; // 未作答不计入刷题记录
      const ok = recordChoice(q, ans, 'exam');
      if (ok) score++;
    });
    const elapsed = Math.max(0, Math.round((Date.now() - exam.startedAt) / 1000));
    state.lastExam = { ids: exam.ids.slice(), answers: Object.assign({}, exam.answers), score, total, elapsed, finishedAt: Date.now() };
    persist();
    exam = null; clearExam();
    lastExamFilterWrong = false;
    location.hash = '#/exam-result';
  }

  function renderExamResult() {
    const r = state.lastExam;
    if (!r) { location.hash = '#/exam'; return; }
    const pct = r.total ? Math.round(r.score / r.total * 100) : 0;
    const wrongIds = r.ids.filter(id => { const q = QBY[id]; return q && r.answers[id] !== q.answer; });
    const answeredCount = r.ids.filter(id => r.answers[id]).length;
    const listIds = lastExamFilterWrong ? wrongIds : r.ids;

    const items = listIds.map(id => {
      const q = QBY[id]; if (!q) return '';
      const ua = r.answers[id] || null;
      const ok = ua === q.answer;
      const yourText = ua ? optLetterText(q, ua) : '未作答';
      return `<div class="review-item">
        <div class="rv-top"><span class="rv-tag ${ok ? 'ok' : 'bad'}">${ok ? '答对' : '答错'}</span><span>原题第 ${q.number} 题</span></div>
        <div class="rv-stem">${esc(q.stem)}</div>
        <div class="rv-ans">你的答案：<b class="${ok ? 'ok' : 'bad'}">${esc(yourText)}</b><br>正确答案：<b class="ok">${esc(optLetterText(q, q.answer))}</b></div>
      </div>`;
    }).join('');

    app.innerHTML = `${topbar('测试成绩')}
      <div class="page">
        <div class="result-hero">
          <div class="score-big">${pct}<small>分</small></div>
          <div class="score-sub">答对 ${r.score} / ${r.total} 题${answeredCount < r.total ? '（未作答 ' + (r.total - answeredCount) + ' 题）' : ''}</div>
          <div class="score-meta"><span>用时 ${fmtTime(r.elapsed)}</span><span>答错 ${r.total - r.score} 道</span></div>
        </div>
        <div class="btn-row" style="margin-bottom:10px">
          <a class="btn" href="#/exam">再测一次</a>
          <a class="btn primary" href="#/wrong">去错题本</a>
        </div>
        <div class="sec-head" style="margin-top:16px">
          <h2>逐题回顾</h2>
          <button class="chip ${lastExamFilterWrong ? 'on' : ''}" data-action="result-filter">${lastExamFilterWrong ? '只看错题 ✓' : '只看错题'}</button>
        </div>
        ${items || '<div class="empty"><div class="em-ico">🎉</div><h3>没有错题</h3><p>这次全部答对，太棒了！</p></div>'}
        <a class="btn big" href="#/" style="margin-top:6px">返回首页</a>
      </div>`;
  }

  // ==================== 错题本 ====================
  function renderWrong() {
    const list = BANK.choice.filter(q => state.wrong[q.id]);
    if (!list.length) {
      app.innerHTML = `${topbar('错题本')}
        <div class="page"><div class="empty">
          <div class="em-ico">📗</div><h3>还没有错题</h3>
          <p>做章节练习或随机测试时，答错的题会自动收录到这里</p>
        </div>
        <div class="btn-row"><a class="btn" href="#/exam">做套随机测试</a><a class="btn primary" href="#/">返回首页</a></div></div>`;
      return;
    }
    const items = list.map((q, i) => `<a class="list-item" href="#/wrong-run/${i}">
      <div class="li-main">
        <div class="li-stem">${esc(q.stem)}</div>
        <div class="li-meta">${esc(CH[q.chapterId] ? CH[q.chapterId].title : '')} · 原题第 ${q.number} 题</div>
      </div>
      <div class="li-go">›</div>
    </a>`).join('');
    app.innerHTML = `${topbar('错题本')}
      <div class="page">
        <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div><div style="font-size:26px;font-weight:800;color:var(--bad);line-height:1.2">${list.length}</div><div style="font-size:13px;color:var(--ink-soft)">道错题待攻克</div></div>
          <a class="btn primary" href="#/wrong-run">全部重刷</a>
        </div>
        <div class="banner">重刷时答对的题会自动移出错题本，答错的继续保留。</div>
        ${items}
      </div>`;
  }

  // ==================== 收藏 ====================
  let favTab = 'choice';
  function renderFavorites() {
    const choiceIds = BANK.choice.filter(q => state.favChoice[q.id]);
    const subjList = BANK.subjective.filter(s => state.favSubj[s.id]);
    const tabs = `<div class="tabs">
      <button class="${favTab === 'choice' ? 'on' : ''}" data-action="fav-tab" data-tab="choice">单选收藏（${choiceIds.length}）</button>
      <button class="${favTab === 'subj' ? 'on' : ''}" data-action="fav-tab" data-tab="subj">背诵收藏（${subjList.length}）</button>
    </div>`;
    let body = '';
    if (favTab === 'choice') {
      if (!choiceIds.length) {
        body = `<div class="empty"><div class="em-ico">⭐</div><h3>还没有收藏单选题</h3><p>刷题时点右上角“☆ 收藏”，常错的题就会出现在这里</p></div>`;
      } else {
        body = `<div style="margin-bottom:12px"><a class="btn primary big" href="#/fav-run">开始刷收藏题（${choiceIds.length}）</a></div>` +
          choiceIds.map((q, i) => `<div class="list-item">
            <div class="li-main" data-action="fav-open" data-idx="${i}" role="button" style="cursor:pointer">
              <div class="li-stem">${esc(q.stem)}</div>
              <div class="li-meta">${esc(CH[q.chapterId] ? CH[q.chapterId].title : '')} · 原题第 ${q.number} 题</div>
            </div>
            <button class="fav-btn on" data-action="toggle-choice-fav" data-id="${q.id}">★</button>
          </div>`).join('');
      }
    } else {
      if (!subjList.length) {
        body = `<div class="empty"><div class="em-ico">🔖</div><h3>还没有收藏背诵卡</h3><p>在“背诵卡片”里点卡片右上角的星星收藏</p></div>`;
      } else {
        body = `<div style="margin-bottom:12px"><button class="btn primary big" data-action="cards-favonly">只背收藏的卡片</button></div>` +
          subjList.map(s => `<div class="list-item">
            <div class="li-main">
              <div style="font-size:12.5px;color:var(--ink-soft);margin-bottom:2px">${esc(s.type)}</div>
              <div class="li-stem" style="-webkit-line-clamp:1;font-weight:600">${esc(s.prompt)}</div>
            </div>
            <button class="fav-btn on" data-action="toggle-subj-fav" data-id="${s.id}">★</button>
          </div>`).join('');
      }
    }
    app.innerHTML = `${topbar('我的收藏')}<div class="page">${tabs}${body}</div>`;
  }

  // ==================== 背诵卡片 ====================
  const cardState = { type: '全部', status: '全部', favOnly: false, idx: 0, revealed: false, order: null };

  function cardList() {
    let list = BANK.subjective.slice();
    if (cardState.type !== '全部') list = list.filter(s => s.type === cardState.type);
    if (cardState.status === '未掌握') list = list.filter(s => state.subjProgress[s.id] !== 'known');
    if (cardState.status === '已掌握') list = list.filter(s => state.subjProgress[s.id] === 'known');
    if (cardState.favOnly) list = list.filter(s => state.favSubj[s.id]);
    if (cardState.order) {
      const pos = new Map(cardState.order.map((id, i) => [id, i]));
      list.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
    }
    return list;
  }

  function renderCards() {
    const list = cardList();
    const knownAll = knownSubj();
    const totalAll = BANK.subjective.length;
    const typeChips = ['全部', '名词解释', '问答题'].map(t => `<button class="chip ${cardState.type === t ? 'on' : ''}" data-action="card-type" data-v="${t}">${t}</button>`).join('');
    const statusChips = ['全部', '未掌握', '已掌握'].map(t => `<button class="chip ${cardState.status === t ? 'on' : ''}" data-action="card-status" data-v="${t}">${t}</button>`).join('');

    let body = '';
    if (!list.length) {
      body = `<div class="empty"><div class="em-ico">🃏</div><h3>没有符合条件的卡片</h3><p>换个筛选条件试试吧</p></div>`;
    } else {
      if (cardState.idx >= list.length) cardState.idx = list.length - 1;
      if (cardState.idx < 0) cardState.idx = 0;
      const s = list[cardState.idx];
      const st = state.subjProgress[s.id] || null;
      const isFav = !!state.favSubj[s.id];
      const answerBlock = cardState.revealed
        ? `<div class="fc-a"><div class="label">参考答案</div>${esc(s.answer)}</div>
           <div class="fc-foot">
             <div class="self-eval">
               <button class="btn known" data-action="card-eval" data-eval="known">✓ 会了</button>
               <button class="btn review" data-action="card-eval" data-eval="review">↻ 再背背</button>
             </div>
           </div>
           ${st ? `<span class="state-pill ${st}">已标记：${st === 'known' ? '会了' : '再背背'}</span>` : ''}`
        : `<div class="fc-spacer"></div>
           <div class="fc-foot"><button class="btn primary big" data-action="card-reveal">查看参考答案</button></div>`;
      body = `<div class="flash-card">
          <div class="fc-top">
            <span class="badge">${esc(s.type)} · ${s.number}</span>
            <button class="fav-btn ${isFav ? 'on' : ''}" data-action="toggle-subj-fav" data-id="${s.id}">${isFav ? '★ 已收藏' : '☆ 收藏'}</button>
          </div>
          <div class="fc-q">${esc(s.prompt)}</div>
          ${answerBlock}
        </div>
        <div class="qhead" style="margin-top:12px">
          <div class="qh-sub"><span>第 ${cardState.idx + 1} / ${list.length} 张</span><span>${st ? (st === 'known' ? '已掌握 ✓' : '需再背背') : '未标记'}</span></div>
        </div>
        <div class="btn-row" style="margin-top:10px">
          <button class="btn" data-action="card-prev" ${cardState.idx === 0 ? 'disabled' : ''}>上一张</button>
          <button class="btn" data-action="card-next" ${cardState.idx >= list.length - 1 ? 'disabled' : ''}>下一张</button>
        </div>`;
    }

    app.innerHTML = `${topbar('背诵卡片', `<button class="tb-ghost" data-action="card-shuffle">🔀 打乱</button>`)}
      <div class="page">
        <div class="panel" style="padding:13px 14px">
          <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--ink-soft);margin-bottom:8px"><span>主观题掌握进度</span><span><b style="color:var(--primary)">${knownAll}</b> / ${totalAll}</span></div>
          <div class="bar"><i style="width:${totalAll ? Math.round(knownAll / totalAll * 100) : 0}%"></i></div>
        </div>
        <div style="font-size:12.5px;color:var(--ink-soft);margin:0 2px 6px;font-weight:600">题型</div>
        <div class="chip-row" style="margin-bottom:10px">${typeChips}</div>
        <div style="font-size:12.5px;color:var(--ink-soft);margin:0 2px 6px;font-weight:600">掌握状态</div>
        <div class="chip-row" style="margin-bottom:14px">${statusChips}<button class="chip ${cardState.favOnly ? 'on' : ''}" data-action="card-favonly">${cardState.favOnly ? '★ 只看收藏 ✓' : '☆ 只看收藏'}</button></div>
        ${body}
      </div>`;
  }

  // ==================== 学习统计 ====================
  function renderStats() {
    const t = totals();
    const wrongCount = Object.keys(state.wrong).length;
    const weekday = ['日', '一', '二', '三', '四', '五', '六'];
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = dateKey(d);
      days.push({ key, label: i === 0 ? '今天' : '周' + weekday[d.getDay()], count: (state.daily[key] && state.daily[key].a) || 0, today: i === 0 });
    }
    const maxC = Math.max(1, ...days.map(d => d.count));
    const weekBars = days.map(d => `<div class="wc-col ${d.today ? 'today' : ''}">
        <div class="wc-num">${d.count}</div>
        <div class="wc-bar" style="height:${d.count ? Math.max(8, Math.round(d.count / maxC * 100)) : 4}%"></div>
        <div class="wc-day">${d.label}</div>
      </div>`).join('');

    const chapterRows = BANK.chapters.map(c => {
      const s = chapterStats(c.id);
      const p = s.total ? Math.round(s.done / s.total * 100) : 0;
      return `<div class="chapter-stat">
        <div class="cs-head"><span class="cs-name">${esc(c.title)}</span><span class="cs-val">已练 ${s.done}/${s.total} · 正确率 ${s.done ? s.accuracy + '%' : '—'}</span></div>
        <div class="bar"><i style="width:${p}%"></i></div>
      </div>`;
    }).join('');

    const termKnown = knownSubj('名词解释'), termTotal = BANK.subjective.filter(s => s.type === '名词解释').length;
    const essayKnown = knownSubj('问答题'), essayTotal = BANK.subjective.filter(s => s.type === '问答题').length;

    app.innerHTML = `${topbar('学习统计')}
      <div class="page">
        <div class="stat-grid">
          <div class="stat-box"><span>已练单选（去重）</span><b>${t.done}<small>/${BANK.choice.length}</small></b></div>
          <div class="stat-box"><span>累计作答次数</span><b>${t.attempts}<small> 次</small></b></div>
          <div class="stat-box"><span>累计正确率</span><b>${t.accuracy}<small>%</small></b></div>
          <div class="stat-box"><span>错题本</span><b>${wrongCount}<small> 题</small></b></div>
        </div>

        <div class="panel">
          <div class="sec-head"><h2>各章节掌握度</h2></div>
          ${chapterRows}
        </div>

        <div class="panel">
          <div class="sec-head"><h2>最近 7 天刷题量</h2><span style="font-size:12.5px;color:var(--ink-soft)">单位：题</span></div>
          <div class="week-chart">${weekBars}</div>
        </div>

        <div class="panel">
          <div class="sec-head"><h2>主观题背诵</h2></div>
          <div class="chapter-stat">
            <div class="cs-head"><span class="cs-name">名词解释</span><span class="cs-val">已掌握 ${termKnown}/${termTotal}</span></div>
            <div class="bar"><i style="width:${termTotal ? Math.round(termKnown / termTotal * 100) : 0}%"></i></div>
          </div>
          <div class="chapter-stat">
            <div class="cs-head"><span class="cs-name">问答题</span><span class="cs-val">已掌握 ${essayKnown}/${essayTotal}</span></div>
            <div class="bar"><i style="width:${essayTotal ? Math.round(essayKnown / essayTotal * 100) : 0}%"></i></div>
          </div>
        </div>

        <button class="btn danger big" data-action="reset-data" style="margin-bottom:10px">重置学习数据</button>
        <p class="footer-note">数据仅保存在当前浏览器（localStorage），不上传服务器；清除浏览器数据会一并清空。</p>
      </div>`;
  }

  // ==================== 路由 ====================
  function parseHash() {
    return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  }
  function route(o) {
    o = o || {};
    stopTimer();
    const seg = parseHash();
    const y = window.scrollY;
    if (o.nav) {
      sheetOpen = false; examSheetOpen = false;
      if (seg[0] !== 'practice') practice = null;
      if (seg[0] !== 'exam-run') exam = null;
      if (seg[0] !== 'cards') cardState.revealed = false;
    }
    switch (seg[0]) {
      case undefined: case '': renderHome(); break;
      case 'practice': renderPracticeView(seg[1], seg[2]); break;
      case 'wrong-run': renderWrongRun(seg[1]); break;
      case 'fav-run': renderFavRun(seg[1]); break;
      case 'exam': renderExamSetup(); break;
      case 'exam-run': renderExamRun(); break;
      case 'exam-result': renderExamResult(); break;
      case 'wrong': renderWrong(); break;
      case 'favorites': renderFavorites(); break;
      case 'cards': renderCards(); break;
      case 'stats': renderStats(); break;
      default: location.hash = '#/'; return;
    }
    if (o.keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  }
  function refresh() { route({ keepScroll: true }); }

  function resetData() {
    state = defaultState();
    persist();
    clearExam(); exam = null; practice = null;
    cardState.type = '全部'; cardState.status = '全部'; cardState.favOnly = false; cardState.idx = 0; cardState.revealed = false; cardState.order = null;
    toast('学习数据已重置');
    location.hash = '#/';
    refresh();
  }

  // ==================== 事件委托 ====================
  document.addEventListener('click', function (e) {
    // 点击遮罩关闭答题卡
    const mask = e.target.closest('.sheet-mask');
    const actEl = e.target.closest('[data-action]');

    if (mask && e.target === mask) {
      if (mask.dataset.action === 'sheet-mask') { sheetOpen = false; refresh(); }
      if (mask.dataset.action === 'exam-sheet-mask') { examSheetOpen = false; refresh(); }
      return;
    }
    if (!actEl) return;
    const a = actEl.dataset.action;

    switch (a) {
      case 'back':
        if (history.length > 1) history.back(); else location.hash = '#/';
        break;

      // ---- 收藏 ----
      case 'toggle-choice-fav': {
        const id = actEl.dataset.id;
        if (state.favChoice[id]) delete state.favChoice[id]; else state.favChoice[id] = true;
        persist(); refresh();
        break;
      }
      case 'toggle-subj-fav': {
        const id = actEl.dataset.id;
        if (state.favSubj[id]) delete state.favSubj[id]; else state.favSubj[id] = true;
        persist(); refresh();
        break;
      }

      // ---- 练习 ----
      case 'opt': {
        if (!practice || practice.done) break;
        const q = QBY[practice.ids[practice.idx]]; if (!q) break;
        const map = practiceMap();
        if (map[q.id]) break;
        const letter = actEl.dataset.opt;
        if (practice.mode === 'chapter') {
          const m = state.chapterDone[practice.chapterId] || (state.chapterDone[practice.chapterId] = {});
          m[q.id] = letter;
        } else {
          practice.answers[q.id] = letter;
        }
        recordChoice(q, letter, practice.mode);
        persist(); refresh();
        break;
      }
      case 'practice-prev':
        if (practice && practice.idx > 0) { practice.idx--; if (practice.mode === 'chapter') { state.chapterPos[practice.chapterId] = practice.idx; persist(); } refresh(); }
        break;
      case 'practice-next':
        if (!practice) break;
        if (practice.idx < practice.ids.length - 1) {
          practice.idx++;
          if (practice.mode === 'chapter') { state.chapterPos[practice.chapterId] = practice.idx; persist(); }
          refresh();
        } else { practice.done = true; refresh(); }
        break;
      case 'practice-sheet': sheetOpen = true; refresh(); break;
      case 'sheet-close': sheetOpen = false; refresh(); break;
      case 'sheet-jump': {
        if (!practice) break;
        const i = parseInt(actEl.dataset.idx, 10);
        if (!isNaN(i)) { practice.idx = Math.max(0, Math.min(i, practice.ids.length - 1)); if (practice.mode === 'chapter') { state.chapterPos[practice.chapterId] = practice.idx; persist(); } }
        sheetOpen = false; refresh();
        break;
      }
      case 'practice-restart':
        if (practice && practice.mode === 'chapter') {
          showConfirm('重做本章？', '将清空本章的作答记录并从头开始（学习统计会保留）。', () => {
            const cid = practice.chapterId;
            delete state.chapterDone[cid]; state.chapterPos[cid] = 0; persist();
            practice = null; location.hash = '#/practice/' + cid;
            if (parseHash()[0] === 'practice') { renderPracticeView(cid); }
          }, '重新开始');
        }
        break;

      // ---- 随机测试 ----
      case 'exam-count': examCount = parseInt(actEl.dataset.n, 10) || 0; refresh(); break;
      case 'exam-start': startExam(); break;
      case 'exam-opt': {
        if (!exam) break;
        const q = QBY[exam.ids[exam.idx]]; if (!q) break;
        const letter = actEl.dataset.opt;
        if (exam.answers[q.id] === letter) delete exam.answers[q.id]; else exam.answers[q.id] = letter;
        saveExam(); refresh();
        break;
      }
      case 'exam-prev': if (exam && exam.idx > 0) { exam.idx--; saveExam(); refresh(); } break;
      case 'exam-next': if (exam && exam.idx < exam.ids.length - 1) { exam.idx++; saveExam(); refresh(); } break;
      case 'exam-sheet': examSheetOpen = true; refresh(); break;
      case 'exam-sheet-close': examSheetOpen = false; refresh(); break;
      case 'exam-jump': {
        if (!exam) break;
        const i = parseInt(actEl.dataset.idx, 10);
        if (!isNaN(i)) exam.idx = Math.max(0, Math.min(i, exam.ids.length - 1));
        examSheetOpen = false; saveExam(); refresh();
        break;
      }
      case 'exam-submit': {
        if (!exam) break;
        const un = exam.ids.filter(id => !exam.answers[id]).length;
        const msg = un > 0 ? `还有 ${un} 道题未作答，未作答按答错计分，确定交卷吗？` : '全部题目都已作答，确定交卷并查看成绩吗？';
        showConfirm('确认交卷', msg, () => finishExam(), '交卷', '继续作答');
        break;
      }
      case 'result-filter': lastExamFilterWrong = !lastExamFilterWrong; refresh(); break;

      // ---- 收藏页 ----
      case 'fav-tab': favTab = actEl.dataset.tab; refresh(); break;
      case 'fav-open': {
        const ids = BANK.choice.filter(q => state.favChoice[q.id]).map(q => q.id);
        const i = parseInt(actEl.dataset.idx, 10) || 0;
        practice = { mode: 'fav', ids, idx: Math.max(0, Math.min(i, ids.length - 1)), answers: {}, done: false };
        location.hash = '#/fav-run/' + i;
        break;
      }
      case 'cards-favonly': {
        cardState.type = '全部'; cardState.status = '全部'; cardState.favOnly = true; cardState.order = null; cardState.idx = 0; cardState.revealed = false;
        location.hash = '#/cards';
        break;
      }

      // ---- 背诵卡片 ----
      case 'card-type': cardState.type = actEl.dataset.v; cardState.idx = 0; cardState.revealed = false; refresh(); break;
      case 'card-status': cardState.status = actEl.dataset.v; cardState.idx = 0; cardState.revealed = false; refresh(); break;
      case 'card-favonly': cardState.favOnly = !cardState.favOnly; cardState.idx = 0; cardState.revealed = false; refresh(); break;
      case 'card-reveal': cardState.revealed = true; refresh(); break;
      case 'card-prev': if (cardState.idx > 0) { cardState.idx--; cardState.revealed = false; refresh(); } break;
      case 'card-next': { const l = cardList(); if (cardState.idx < l.length - 1) { cardState.idx++; cardState.revealed = false; refresh(); } break; }
      case 'card-shuffle': {
        const ids = shuffle(cardList().map(s => s.id));
        cardState.order = ids; cardState.idx = 0; cardState.revealed = false;
        toast('已打乱卡片顺序'); refresh();
        break;
      }
      case 'card-eval': {
        const list = cardList(); const s = list[cardState.idx]; if (!s) break;
        state.subjProgress[s.id] = actEl.dataset.eval; persist();
        const newList = cardList();
        if (newList.length) {
          const sameIdx = newList.findIndex(x => x.id === s.id);
          // 标记后自动跳到下一张；若当前卡片被筛掉，则停在原位置的下一条
          if (actEl.dataset.eval === 'known' && cardState.status === '未掌握') {
            cardState.idx = Math.min(cardState.idx, newList.length - 1);
          } else if (sameIdx >= 0 && sameIdx < newList.length - 1) {
            cardState.idx = sameIdx + 1;
          } else if (sameIdx >= 0) {
            cardState.idx = sameIdx;
          }
        }
        cardState.revealed = false; refresh();
        break;
      }

      // ---- 统计 ----
      case 'reset-data':
        showConfirm('重置学习数据？', '将清空刷题进度、错题本、收藏、背诵标记和统计记录，且无法恢复。题库本身不受影响。', resetData, '确认重置');
        break;
      default: break;
    }
  });

  // ==================== 启动 ====================
  async function tryLoadRemote() {
    if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY) return;
    try {
      const base = CFG.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/';
      const headers = { apikey: CFG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_ANON_KEY };
      const get = async path => { const r = await fetch(base + path, { headers }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
      const [chs, cq, sq] = await Promise.all([
        get('chapters?select=*&order=sort_order.asc'),
        get('choice_questions?select=*&order=sort_order.asc'),
        get('subjective_questions?select=*&order=sort_order.asc')
      ]);
      if (!Array.isArray(chs) || !chs.length || !Array.isArray(cq) || !cq.length) throw new Error('远端数据为空');
      BANK = {
        meta: { title: '分子生物学习题库 · 生物制药 2026.12', chapterCount: chs.length, choiceCount: cq.length },
        chapters: chs.map(c => ({ id: String(c.id), title: c.title, order: c.sort_order })),
        choice: cq.map(q => ({ id: String(q.id), chapterId: String(q.chapter_id), number: q.number, stem: q.stem, options: q.options, answer: q.answer })),
        subjective: (Array.isArray(sq) ? sq : []).map(s => ({ id: String(s.id), type: s.type, chapterId: s.chapter_id != null ? String(s.chapter_id) : null, number: s.number, prompt: s.prompt, answer: s.answer }))
      };
    } catch (err) {
      console.warn('Supabase 题库加载失败，改用内置题库：', err);
    }
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service Worker 注册失败：', err));
    });
  }

  async function boot() {
    await tryLoadRemote();
    initMaps();
    state = loadState();
    window.addEventListener('hashchange', () => route({ nav: true }));
    route({ nav: true });
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();