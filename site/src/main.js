import './styles/main.css';
import { animate, spring, stagger } from 'animejs';
import vaultData from 'virtual:vault-data';
import {
  initGlobalCursor,
  bindMagneticElements,
  bindSpotlightCards,
  bindLiquidIndicator,
  mountHeroDotGrid,
  animateCounters,
  animateHairlines,
  animateBentoEntrance,
  bindFlowchartAnimations,
  springPop,
  spawnClickRipple,
} from './interactions/cursor.js';
import { mountKnowledgeGraph } from './graph/knowledgeGraph.js';
import { createHybridSearchEngine } from './search/hybridSearch.js';

const { notes, chunks, graph } = vaultData;
const noteMap = new Map(notes.map((n) => [n.slug, n]));
const hybridEngine = createHybridSearchEngine(chunks || [], notes, graph);

const elWorkspace = document.getElementById('workspace');
const elSidebar = document.getElementById('sidebar');
const elSidebarTree = document.getElementById('sidebar-tree');
const elSidebarSlider = document.getElementById('sidebar-slider');
const elMain = document.getElementById('main-stage');
const elRightRail = document.getElementById('right-rail');
const elProgress = document.getElementById('reading-progress');
const elPopover = document.getElementById('wikilink-popover');
const elToast = document.getElementById('toast');

let activeCleanups = [];

function runCleanups() {
  for (const fn of activeCleanups) {
    try { fn(); } catch {}
  }
  activeCleanups = [];
}

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  springPop(elToast, { scale: [0.92, 1], bounce: 0.3, duration: 360 });
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => elToast.classList.remove('show'), 1800);
}

function navigateToNote(slug, headingId = '') {
  const suffix = headingId ? `?h=${encodeURIComponent(headingId)}` : '';
  window.location.hash = `#/note/${encodeURIComponent(slug)}${suffix}`;
}

function hairlineSvgHtml() {
  return `<svg class="hairline-svg" viewBox="0 0 1000 2" preserveAspectRatio="none" aria-hidden="true"><line class="hairline-path" x1="0" y1="1" x2="1000" y2="1" /></svg>`;
}

/* ==========================================================================
   Theme Switcher (with Anime.js spring pulse)
   ========================================================================== */
function initTheme() {
  const saved = localStorage.getItem('ukb-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  const btn = document.getElementById('theme-toggle');
  const syncLabel = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.textContent = dark ? '浅色' : '深色';
  };
  syncLabel();
  btn.addEventListener('click', (e) => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('ukb-theme', next);
    syncLabel();
    springPop(btn, { scale: [0.9, 1], bounce: 0.48, duration: 420 });
    spawnClickRipple(e.clientX, e.clientY, true);
  });
}

/* ==========================================================================
   Left Sidebar Tree
   ========================================================================== */
function renderSidebar(activeSlug = null) {
  const groups = [
    { key: '00_', label: '00 导航与入口', items: [] },
    { key: '10_', label: '01 课程体系', items: [] },
    { key: '20_', label: '02 原子概念卡', items: [] },
    { key: '90_', label: '03 模板与归档', items: [] },
  ];

  for (const n of notes) {
    const g = groups.find((x) => n.topFolder.startsWith(x.key)) || groups[1];
    g.items.push(n);
  }

  let html = '';
  for (const g of groups) {
    if (!g.items.length) continue;
    html += `<div class="tree-group">
      <div class="tree-group-head">
        <span>${g.label}</span>
        <span class="tree-count">${String(g.items.length).padStart(2, '0')}</span>
      </div>`;

    if (g.key === '10_') {
      const byCourse = new Map();
      for (const item of g.items) {
        const c = item.course || item.subFolder || '未分类';
        if (!byCourse.has(c)) byCourse.set(c, []);
        byCourse.get(c).push(item);
      }
      for (const [courseName, items] of byCourse.entries()) {
        html += `<div class="tree-subhead"><span>${courseName}</span><span class="tree-subcount">${String(items.length).padStart(2, '0')}</span></div>`;
        for (const item of items) {
          const shortTitle = item.title.replace(/^(?:数学物理方程|电路原理)：/, '');
          html += `<a class="tree-link ${item.slug === activeSlug ? 'active' : ''}" href="#/note/${encodeURIComponent(item.slug)}" data-slug="${item.slug}">
            <span class="cat-dot" data-cat="${item.category}"></span>
            <span>${shortTitle}</span>
          </a>`;
        }
      }
    } else {
      for (const item of g.items) {
        html += `<a class="tree-link ${item.slug === activeSlug ? 'active' : ''}" href="#/note/${encodeURIComponent(item.slug)}" data-slug="${item.slug}">
          <span class="cat-dot" data-cat="${item.category}"></span>
          <span>${item.title}</span>
        </a>`;
      }
    }
    html += `</div>`;
  }

  elSidebarTree.innerHTML = html;
  bindLiquidIndicator(elSidebar.querySelector('.sidebar-inner'), '.tree-link', elSidebarSlider);
}

/* ==========================================================================
   Floating Wikilink Hover Preview (Anime.js Spring Popover)
   ========================================================================== */
function initWikilinkPopover() {
  let hideTimer = null;

  const show = (linkEl) => {
    const slug = linkEl.dataset.target;
    const note = noteMap.get(slug);
    if (!note) return;
    clearTimeout(hideTimer);

    elPopover.querySelector('.popover-cat').textContent = note.category;
    elPopover.querySelector('.popover-links').textContent = `双向关联 ${note.links.length + note.backlinks.length}`;
    elPopover.querySelector('.popover-title').textContent = note.title;
    elPopover.querySelector('.popover-summary').textContent = note.summary;
    elPopover.querySelector('.popover-tags').innerHTML = note.tags
      .slice(0, 4)
      .map((t) => `<span class="popover-tag">${t}</span>`)
      .join('');

    const rect = linkEl.getBoundingClientRect();
    const popW = 310;
    const popH = 185;
    let left = Math.min(window.innerWidth - popW - 16, Math.max(16, rect.left));
    let top = rect.bottom + 10;
    if (top + popH > window.innerHeight - 16) {
      top = Math.max(16, rect.top - popH - 10);
    }

    elPopover.style.left = `${left}px`;
    elPopover.style.top = `${top}px`;
    elPopover.style.visibility = 'visible';
    animate(elPopover, {
      opacity: [0, 1],
      y: [8, 0],
      scale: [0.96, 1],
      ease: spring({ bounce: 0.24, duration: 380 }),
    });
  };

  const hide = () => {
    hideTimer = setTimeout(() => {
      animate(elPopover, {
        opacity: 0,
        y: 6,
        scale: 0.97,
        duration: 160,
        ease: 'in(2)',
        onComplete: () => {
          if (parseFloat(getComputedStyle(elPopover).opacity) < 0.05) {
            elPopover.style.visibility = 'hidden';
          }
        },
      });
    }, 90);
  };

  document.addEventListener('pointerover', (e) => {
    const link = e.target.closest?.('a.wikilink');
    if (link) show(link);
  });

  document.addEventListener('pointerout', (e) => {
    const link = e.target.closest?.('a.wikilink');
    if (link) hide();
  });
}

/* ==========================================================================
   View 1: Homepage Bento Dashboard + Anime.js Counters, Hairlines & Springs
   ========================================================================== */
function renderHome() {
  runCleanups();
  elWorkspace.className = 'workspace is-home';
  elProgress.style.width = '0%';
  setActiveNav('home');
  renderSidebar(null);

  const pdeNotes = notes.filter((n) => n.course === '数学物理方程');
  const circuitNotes = notes.filter((n) => n.course === '电路原理');
  const atomNotes = notes.filter((n) => n.category === '原子概念卡');
  const otherNotes = notes.filter(
    (n) => n.topFolder.startsWith('90_') || n.course === '计算机与工具' || n.course === '物理与工程基础'
  );
  const totalWordsK = Number((notes.reduce((acc, n) => acc + n.wordCount, 0) / 1000).toFixed(1));

  const renderCircuitCards = (stageFilter) => {
    const filtered = stageFilter === 'all'
      ? circuitNotes
      : circuitNotes.filter((n) => (n.stage || '').includes(stageFilter));
    return filtered
      .map(
        (n, i) => `
      <a class="spotlight-card" href="#/note/${encodeURIComponent(n.slug)}">
        <div class="card-top">
          <span class="card-index">CKT · ${String(i + 1).padStart(2, '0')}</span>
          <span class="card-badge" data-cat="${n.category}">${n.stage ? n.stage.split(' · ')[0] : n.category}</span>
        </div>
        <h3 class="card-title">${n.title.replace(/^电路原理：/, '')}</h3>
        <p class="card-desc">${n.summary}</p>
        <div class="card-foot">
          <span>${n.links.length + n.backlinks.length} 条关联</span>
          <span class="card-arrow">阅读 →</span>
        </div>
      </a>`
      )
      .join('');
  };

  elMain.innerHTML = `
    <div class="home-view">
      <section class="hero-shell">
        <canvas id="hero-dot-canvas" aria-hidden="true"></canvas>
        <div class="hero-grid">
          <div>
            <div class="hero-eyebrow">PERSONAL ACADEMIC KNOWLEDGE ATLAS</div>
            <h1 class="hero-title">大学课程个人知识库</h1>
            <p class="hero-desc">
              以轻量化双链笔记沉淀理工科公式推导、电路示意图与解题体系，将大体积教材 PDF 与讲义归档分流。支持原生 KaTeX 排版、跨课程知识图谱与 128 维混合检索。
            </p>
            <div class="hero-actions">
              <a class="btn-primary" href="#/note/${encodeURIComponent('电路_00_全书学习路线图与使用指南')}" data-magnetic>
                进入电路原理 →
              </a>
              <a class="btn-secondary" href="#/note/00_%E6%80%BB%E8%A7%88%E4%B8%8E%E6%9C%9F%E6%9C%AB%E9%80%9A%E5%85%B3%E6%8C%87%E5%8D%97" data-magnetic>
                进入数学物理方程 →
              </a>
              <a class="btn-secondary" href="#/graph" data-magnetic>
                探索交互知识图谱 ↗
              </a>
            </div>
            <div class="hero-metrics">
              <div class="metric-item">
                <span class="metric-num" data-count-to="${notes.length}" data-count-pad="2">00</span>
                <span class="metric-label">知识节点</span>
              </div>
              <div class="metric-item">
                <span class="metric-num" data-count-to="${graph.edges.length}" data-count-pad="2">00</span>
                <span class="metric-label">跨课程双链</span>
              </div>
              <div class="metric-item">
                <span class="metric-num" data-count-to="${atomNotes.length}" data-count-pad="2">00</span>
                <span class="metric-label">原子概念卡</span>
              </div>
              <div class="metric-item">
                <span class="metric-num" data-count-to="${totalWordsK}" data-count-decimals="1" data-count-suffix="k">0.0k</span>
                <span class="metric-label">累计字数</span>
              </div>
            </div>
          </div>

          <div class="hero-graph-card">
            <span class="graph-card-label">LIVE CONSTELLATION · 悬停探索</span>
            <a class="graph-expand-link" href="#/graph" data-magnetic>全屏图谱 ↗</a>
            <div id="home-graph-mount" style="width:100%;height:100%;"></div>
          </div>
        </div>
      </section>

      <div class="section-header">
        <div class="section-title-group">
          <span class="section-num">01</span>
          <h2 class="section-title">电路原理 · 邱关源第 6 版</h2>
        </div>
        <span class="section-sub">第 1–12 章三阶段全套笔记 · 3,327 条公式与 129 张原版电路图</span>
        ${hairlineSvgHtml()}
      </div>
      <div class="stage-tabs" id="circuit-stage-tabs">
        <button class="stage-tab active" type="button" data-stage="all">全部 (${circuitNotes.length})</button>
        <button class="stage-tab" type="button" data-stage="第一阶段">第一阶段 · 直流电阻 (1–4章)</button>
        <button class="stage-tab" type="button" data-stage="第二阶段">第二阶段 · 运放与动态 (5–7章)</button>
        <button class="stage-tab" type="button" data-stage="第三阶段">第三阶段 · 交流稳态 (8–12章)</button>
        <button class="stage-tab" type="button" data-stage="资料归档">资料索引</button>
      </div>
      <div class="bento-grid" id="circuit-bento-grid">
        ${renderCircuitCards('all')}
      </div>

      <div class="section-header">
        <div class="section-title-group">
          <span class="section-num">02</span>
          <h2 class="section-title">数学物理方程 · 申建中 / 刘峰</h2>
        </div>
        <span class="section-sub">前三章完整推导体系与附录两套测验题全解</span>
        ${hairlineSvgHtml()}
      </div>
      <div class="bento-grid">
        ${pdeNotes
          .map(
            (n, i) => `
          <a class="spotlight-card" href="#/note/${encodeURIComponent(n.slug)}">
            <div class="card-top">
              <span class="card-index">PDE · ${String(i + 1).padStart(2, '0')}</span>
              <span class="card-badge" data-cat="${n.category}">${n.category}</span>
            </div>
            <h3 class="card-title">${n.title.replace(/^数学物理方程：/, '')}</h3>
            <p class="card-desc">${n.summary}</p>
            <div class="card-foot">
              <span>${n.links.length + n.backlinks.length} 条关联</span>
              <span class="card-arrow">阅读 →</span>
            </div>
          </a>`
          )
          .join('')}
      </div>

      <div class="section-header">
        <div class="section-title-group">
          <span class="section-num">03</span>
          <h2 class="section-title">跨课程原子概念卡</h2>
        </div>
        <span class="section-sub">串联高数、线代、常微分方程、数理方程与电路原理的核心工具</span>
        ${hairlineSvgHtml()}
      </div>
      <div class="bento-grid">
        ${atomNotes
          .map(
            (n, i) => `
          <a class="spotlight-card" href="#/note/${encodeURIComponent(n.slug)}">
            <div class="card-top">
              <span class="card-index">ATOM · ${String(i + 1).padStart(2, '0')}</span>
              <span class="card-badge" data-cat="${n.category}">${n.category}</span>
            </div>
            <h3 class="card-title">${n.title}</h3>
            <p class="card-desc">${n.summary}</p>
            <div class="card-foot">
              <span>被 ${n.backlinks.length} 篇笔记引用</span>
              <span class="card-arrow">展开 →</span>
            </div>
          </a>`
          )
          .join('')}
      </div>

      <div class="section-header">
        <div class="section-title-group">
          <span class="section-num">04</span>
          <h2 class="section-title">工具速记、课程导览与模板归档</h2>
        </div>
        <span class="section-sub">持续扩展新课程与维护知识库的脚手架</span>
        ${hairlineSvgHtml()}
      </div>
      <div class="bento-grid cols-2">
        ${otherNotes
          .map(
            (n, i) => `
          <a class="spotlight-card" href="#/note/${encodeURIComponent(n.slug)}">
            <div class="card-top">
              <span class="card-index">REF · ${String(i + 1).padStart(2, '0')}</span>
              <span class="card-badge" data-cat="${n.category}">${n.category}</span>
            </div>
            <h3 class="card-title">${n.title}</h3>
            <p class="card-desc">${n.summary}</p>
            <div class="card-foot">
              <span>${n.tags.slice(0, 3).join(' / ')}</span>
              <span class="card-arrow">打开 →</span>
            </div>
          </a>`
          )
          .join('')}
      </div>
    </div>
  `;

  const stageTabs = elMain.querySelector('#circuit-stage-tabs');
  const circuitGrid = elMain.querySelector('#circuit-bento-grid');
  stageTabs?.querySelectorAll('.stage-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      stageTabs.querySelectorAll('.stage-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      springPop(btn, { scale: [0.92, 1], bounce: 0.42, duration: 340 });
      circuitGrid.innerHTML = renderCircuitCards(btn.dataset.stage);
      bindSpotlightCards(circuitGrid);
      animate(circuitGrid.querySelectorAll('.spotlight-card'), {
        opacity: [0, 1],
        y: [14, 0],
        duration: 300,
        delay: stagger(28),
        ease: 'out(3)',
      });
    });
  });

  activeCleanups.push(mountHeroDotGrid(document.getElementById('hero-dot-canvas')));
  activeCleanups.push(
    mountKnowledgeGraph(document.getElementById('home-graph-mount'), {
      nodes: graph.nodes,
      edges: graph.edges,
      compact: true,
      onNavigate: navigateToNote,
    })
  );

  bindSpotlightCards(elMain);
  bindMagneticElements(elMain);
  animateBentoEntrance(elMain);
  animateCounters(elMain);
  animateHairlines(elMain);
}

/* ==========================================================================
   View 2: Full-Screen Interactive Knowledge Graph
   ========================================================================== */
function renderFullGraph() {
  runCleanups();
  elWorkspace.className = 'workspace is-graph';
  elProgress.style.width = '0%';
  setActiveNav('graph');
  renderSidebar(null);

  elMain.innerHTML = `
    <div class="graph-view">
      <div class="graph-toolbar">
        <div class="graph-filters">
          <button class="filter-chip active" data-filter="all" data-magnetic>全部节点 (${graph.nodes.length})</button>
          <button class="filter-chip" data-filter="课程体系" data-magnetic><span class="cat-dot" data-cat="课程体系"></span>课程体系</button>
          <button class="filter-chip" data-filter="原子概念卡" data-magnetic><span class="cat-dot" data-cat="原子概念卡"></span>原子概念卡</button>
          <button class="filter-chip" data-filter="资料索引" data-magnetic><span class="cat-dot" data-cat="资料索引"></span>资料索引</button>
        </div>
        <div class="graph-hint">拖拽节点 · 滚轮缩放 · 悬停高亮路径 · 点击进入笔记</div>
      </div>
      <div id="full-graph-stage" class="graph-stage"></div>
    </div>
  `;

  const stage = document.getElementById('full-graph-stage');
  let unmountGraph = null;

  const mountFiltered = (cat) => {
    if (unmountGraph) unmountGraph();
    const fNodes = cat === 'all' ? graph.nodes : graph.nodes.filter((n) => n.category === cat);
    const idSet = new Set(fNodes.map((n) => n.id));
    const fEdges = graph.edges.filter((e) => idSet.has(e.source) && idSet.has(e.target));
    unmountGraph = mountKnowledgeGraph(stage, {
      nodes: fNodes,
      edges: fEdges,
      compact: false,
      onNavigate: navigateToNote,
    });
  };

  mountFiltered('all');
  activeCleanups.push(() => unmountGraph && unmountGraph());

  elMain.querySelectorAll('.filter-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      elMain.querySelectorAll('.filter-chip').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      springPop(btn, { scale: [0.92, 1], bounce: 0.45, duration: 360 });
      mountFiltered(btn.dataset.filter);
    });
  });

  bindMagneticElements(elMain);
}

/* ==========================================================================
   View 3: Note Document Reader + Anime.js Hairlines, Flowcharts & Elastic Copy
   ========================================================================== */
function renderNote(slug, targetHeadingId = '') {
  runCleanups();
  const note = noteMap.get(slug) || notes[0];
  elWorkspace.className = 'workspace';
  const navKey = note.slug.includes('对话归档')
    ? 'archive'
    : note.course === '电路原理'
    ? 'circuit'
    : note.course === '数学物理方程'
    ? 'pde'
    : 'home';
  setActiveNav(navKey);
  renderSidebar(note.slug);

  const backlinkObjs = note.backlinks.map((id) => noteMap.get(id)).filter(Boolean);

  elMain.innerHTML = `
    <article class="note-view">
      <div class="note-breadcrumb">
        <a href="#/">首页</a>
        <span>/</span>
        <span>${note.category}</span>
        ${note.course ? `<span>/</span><span>${note.course}</span>` : ''}
      </div>

      <header class="note-header">
        <h1 class="note-title">${note.title}</h1>
        <div class="note-meta">
          <span>约 ${note.wordCount} 字</span>
          <span>·</span>
          <span>出链 ${note.links.length} / 入链 ${note.backlinks.length}</span>
          ${note.tags.map((t) => `<span class="meta-tag">${t}</span>`).join('')}
        </div>
        ${hairlineSvgHtml()}
      </header>

      <div class="note-body">${note.html}</div>

      ${
        backlinkObjs.length
          ? `<section class="backlinks-panel">
              <h2 class="backlinks-heading">反向链接 · 引用本页的笔记 (${backlinkObjs.length})</h2>
              <div class="backlinks-grid">
                ${backlinkObjs
                  .map(
                    (b) => `
                  <a class="backlink-card" href="#/note/${encodeURIComponent(b.slug)}">
                    <div class="backlink-title">${b.title}</div>
                    <div class="backlink-summary">${b.summary}</div>
                  </a>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }
    </article>
  `;

  elRightRail.innerHTML = `
    <div class="rail-block">
      <div class="rail-label">局部知识关联</div>
      <div id="local-graph-mount" class="local-graph-box"></div>
    </div>
    ${
      note.headings.length
        ? `<div class="rail-block">
            <div class="rail-label">本页大纲</div>
            <nav class="toc-list" id="toc-list">
              <div class="toc-indicator" id="toc-indicator" aria-hidden="true"></div>
              ${note.headings
                .map(
                  (h) =>
                    `<a class="toc-item lvl-${h.depth}" href="#${h.id}" data-hid="${h.id}">${h.text}</a>`
                )
                .join('')}
            </nav>
          </div>`
        : ''
    }
  `;

  const localIds = new Set([note.slug, ...note.links, ...note.backlinks]);
  const localNodes = graph.nodes.filter((n) => localIds.has(n.id));
  const localEdges = graph.edges.filter((e) => localIds.has(e.source) && localIds.has(e.target));
  activeCleanups.push(
    mountKnowledgeGraph(document.getElementById('local-graph-mount'), {
      nodes: localNodes,
      edges: localEdges,
      activeId: note.slug,
      compact: true,
      onNavigate: navigateToNote,
    })
  );

  // Interactive LaTeX copy with Anime.js elastic feedback
  elMain.querySelectorAll('.copy-latex-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const latex = btn.closest('.math-block')?.dataset.latex || '';
      try {
        await navigator.clipboard.writeText(latex);
        btn.textContent = '已复制';
        springPop(btn, { scale: [0.85, 1], bounce: 0.55, duration: 420 });
        showToast('已复制 LaTeX 公式源码');
        setTimeout(() => (btn.textContent = '复制 LaTeX'), 1500);
      } catch {
        showToast('复制失败，请手动选中复制');
      }
    });
  });

  elMain.querySelectorAll('.copy-code-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy || '');
        btn.textContent = '已复制';
        springPop(btn, { scale: [0.85, 1], bounce: 0.5, duration: 380 });
        showToast('已复制代码');
        setTimeout(() => (btn.textContent = '复制代码'), 1500);
      } catch {}
    });
  });

  // Persistent Interactive Checklists with Anime.js spring pop
  const chkKey = `ukb-chk:${note.slug}`;
  const savedChk = JSON.parse(localStorage.getItem(chkKey) || '{}');
  elMain.querySelectorAll('.check-box').forEach((box, idx) => {
    if (savedChk[idx]) {
      box.classList.add('checked');
      box.setAttribute('aria-checked', 'true');
    }
    const toggle = () => {
      const next = !box.classList.contains('checked');
      box.classList.toggle('checked', next);
      box.setAttribute('aria-checked', String(next));
      savedChk[idx] = next;
      localStorage.setItem(chkKey, JSON.stringify(savedChk));
      springPop(box, { scale: [0.7, 1], bounce: 0.6, duration: 420 });
    };
    box.addEventListener('click', toggle);
    box.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        toggle();
      }
    });
  });

  const tocList = document.getElementById('toc-list');
  const tocInd = document.getElementById('toc-indicator');
  const tocCtrl = bindLiquidIndicator(tocList, '.toc-item', tocInd);

  tocList?.querySelectorAll('.toc-item').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(a.dataset.hid);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  const onScroll = () => {
    const scrollTop = window.scrollY;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    elProgress.style.width = `${Math.min(100, (scrollTop / maxScroll) * 100)}%`;

    if (tocList) {
      let currentId = note.headings[0]?.id;
      for (const h of note.headings) {
        const node = document.getElementById(h.id);
        if (node && node.getBoundingClientRect().top <= 130) {
          currentId = h.id;
        }
      }
      tocList.querySelectorAll('.toc-item').forEach((item) => {
        const active = item.dataset.hid === currentId;
        item.classList.toggle('active', active);
        if (active && tocCtrl) tocCtrl.moveTo(item);
      });
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  activeCleanups.push(() => window.removeEventListener('scroll', onScroll));
  requestAnimationFrame(onScroll);

  window.scrollTo({ top: 0, behavior: 'instant' });
  animate('.note-view', { opacity: [0, 1], y: [12, 0], duration: 360, ease: 'out(3)' });
  animateHairlines(elMain);
  bindFlowchartAnimations(elMain);

  // Click-to-zoom lightbox for embedded circuit diagrams & figures
  elMain.querySelectorAll('.note-figure img').forEach((img) => {
    img.addEventListener('click', () => {
      const cap = img.closest('.note-figure')?.querySelector('figcaption')?.textContent || img.alt || '';
      const overlay = document.createElement('div');
      overlay.className = 'img-lightbox';
      overlay.innerHTML = `<div class="img-lightbox-card"><img src="${img.src}" alt="${escapeHtmlText(cap)}" />${cap ? `<div class="img-lightbox-cap">${escapeHtmlText(cap)}</div>` : ''}</div>`;
      const dismiss = () => {
        window.removeEventListener('keydown', onEsc);
        animate(overlay, { opacity: 0, duration: 150, ease: 'in(2)', onComplete: () => overlay.remove() });
      };
      const onEsc = (ev) => { if (ev.key === 'Escape') dismiss(); };
      overlay.addEventListener('click', dismiss);
      window.addEventListener('keydown', onEsc);
      document.body.appendChild(overlay);
      animate(overlay, { opacity: [0, 1], duration: 180, ease: 'out(2)' });
      animate(overlay.querySelector('.img-lightbox-card'), {
        scale: [0.92, 1],
        ease: spring({ bounce: 0.22, duration: 360 }),
      });
    });
  });

  // If navigated from Hybrid Search chunk result, scroll directly to target section & highlight it!
  if (targetHeadingId) {
    requestAnimationFrame(() => {
      const targetEl = document.getElementById(targetHeadingId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        targetEl.classList.add('heading-flash');
        springPop(targetEl, { scale: [0.99, 1], bounce: 0.25, duration: 480 });
        setTimeout(() => targetEl.classList.remove('heading-flash'), 1800);
      }
    });
  }
}

/* ==========================================================================
   Hybrid Search Command Palette (Ctrl + K): BM25+ + 128d Vector + Formula RRF
   ========================================================================== */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtmlText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightSnippet(text, terms) {
  let out = escapeHtmlText(text);
  const valid = (terms || []).filter((t) => t && t.length >= 2).sort((a, b) => b.length - a.length);
  if (!valid.length) return out;
  const re = new RegExp(`(${valid.map(escapeRegExp).join('|')})`, 'gi');
  return out.replace(re, '<mark class="sr-mark">$1</mark>');
}

function initSearchModal() {
  const modal = document.getElementById('search-modal');
  const panel = modal.querySelector('.modal-panel');
  const input = document.getElementById('search-input');
  const resultsEl = document.getElementById('search-results');
  const metaBar = document.getElementById('search-meta-bar');
  const statsEl = document.getElementById('search-stats');
  const trigger = document.getElementById('search-trigger');
  const closeBtn = document.getElementById('search-close');

  let selectedIdx = 0;
  let currentMatches = [];
  let activeMode = 'hybrid';
  let activeCat = 'all';

  const QUICK_PRESETS = ['戴维南等效电阻', '三要素法', '虚短虚断', '同名端去耦', '串联谐振', '边界不是0怎么办', '圆鼓面', "J_0'=-J_1"];

  const open = () => {
    modal.setAttribute('aria-hidden', 'false');
    modal.style.visibility = 'visible';
    animate(modal, { opacity: [0, 1], duration: 180, ease: 'out(2)' });
    animate(panel, {
      y: [-16, 0],
      scale: [0.96, 1],
      ease: spring({ bounce: 0.22, duration: 380 }),
    });
    input.value = '';
    renderResults('');
    setTimeout(() => input.focus(), 30);
  };

  const close = () => {
    modal.setAttribute('aria-hidden', 'true');
    animate(modal, {
      opacity: 0,
      duration: 150,
      ease: 'in(2)',
      onComplete: () => {
        modal.style.visibility = 'hidden';
      },
    });
  };

  const renderResults = (q) => {
    const { results, elapsedMs, queryConcepts } = hybridEngine.search(q, {
      mode: activeMode,
      category: activeCat,
      limit: 12,
    });
    currentMatches = results;
    selectedIdx = 0;

    if (!q.trim()) {
      metaBar.innerHTML = `<div class="preset-row"><span class="preset-label">试试混合语义检索：</span>${QUICK_PRESETS.map(
        (p) => `<button class="preset-chip" type="button" data-q="${escapeHtmlText(p)}">${escapeHtmlText(p)}</button>`
      ).join('')}</div>`;
      metaBar.querySelectorAll('.preset-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          input.value = btn.dataset.q;
          renderResults(input.value);
          input.focus();
        });
      });
      statsEl.textContent = `已索引 ${hybridEngine.chunkCount} 个知识切片 · ${hybridEngine.dim} 维语义向量 + BM25+`;
    } else {
      const conceptHint = queryConcepts.length
        ? `语义意图：${queryConcepts.join(' / ')}`
        : '精确词法与公式检索';
      metaBar.innerHTML = `<div class="meta-status"><span>${conceptHint}</span><span class="meta-latency">${results.length} 条命中 · ${elapsedMs.toFixed(1)} ms</span></div>`;
      statsEl.textContent = `当前模式：${activeMode === 'hybrid' ? '混合 RRF 融合' : activeMode === 'lexical' ? 'BM25+ 关键词' : '128维语义向量'}`;
    }

    if (!currentMatches.length) {
      resultsEl.innerHTML = `<div class="search-empty">未找到与 “${escapeHtmlText(q)}” 匹配的知识切片，可尝试切换至「混合检索 RRF」或「语义向量」模式。</div>`;
      return;
    }

    resultsEl.innerHTML = currentMatches
      .map((item, idx) => {
        const subHeading =
          item.headingText && item.headingText !== item.noteTitle
            ? `<span class="sr-sep">›</span><span class="sr-section">${escapeHtmlText(item.headingText)}</span>`
            : '';
        const channelTags = (item.channels || [])
          .map((c) => `<span class="sr-ch" data-ch="${c}">${c}</span>`)
          .join('');
        const scoreBadge = item.scoreDisplay ? `<span class="sr-score">${item.scoreDisplay}</span>` : '';
        const conceptRow =
          item.matchedConcepts && item.matchedConcepts.length
            ? `<div class="sr-concepts">语义关联：${item.matchedConcepts.join(' · ')}</div>`
            : '';

        return `<div class="search-result-item ${idx === 0 ? 'selected' : ''}" data-idx="${idx}" data-slug="${item.slug}" data-hid="${item.headingId || ''}">
          <div class="sr-top">
            <div class="sr-title-path">
              <span class="sr-title">${escapeHtmlText(item.noteTitle)}</span>
              ${subHeading}
            </div>
            <div class="sr-badges">
              ${channelTags}
              ${scoreBadge}
              <span class="sr-cat">${item.category}</span>
            </div>
          </div>
          <div class="sr-snippet">${highlightSnippet(item.snippet, item.highlightTerms)}</div>
          ${conceptRow}
        </div>`;
      })
      .join('');

    const items = resultsEl.querySelectorAll('.search-result-item');
    animate(items, {
      opacity: [0, 1],
      x: [-6, 0],
      duration: 210,
      delay: stagger(18),
      ease: 'out(3)',
    });

    items.forEach((item) => {
      item.addEventListener('click', () => {
        const slug = item.dataset.slug;
        const hid = item.dataset.hid || '';
        if (slug) {
          close();
          navigateToNote(slug, hid);
        }
      });
    });
  };

  const updateSelection = () => {
    resultsEl.querySelectorAll('.search-result-item').forEach((el, idx) => {
      el.classList.toggle('selected', idx === selectedIdx);
      if (idx === selectedIdx) el.scrollIntoView({ block: 'nearest' });
    });
  };

  modal.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      modal.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeMode = btn.dataset.mode;
      springPop(btn, { scale: [0.92, 1], bounce: 0.4, duration: 320 });
      renderResults(input.value);
    });
  });

  modal.querySelectorAll('.cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      modal.querySelectorAll('.cat-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeCat = btn.dataset.cat;
      springPop(btn, { scale: [0.92, 1], bounce: 0.4, duration: 320 });
      renderResults(input.value);
    });
  });

  trigger.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
  input.addEventListener('input', () => renderResults(input.value));

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (modal.getAttribute('aria-hidden') === 'false') close();
      else open();
    } else if (modal.getAttribute('aria-hidden') === 'false') {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = Math.min(currentMatches.length - 1, selectedIdx + 1);
        updateSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = Math.max(0, selectedIdx - 1);
        updateSelection();
      } else if (e.key === 'Enter' && currentMatches[selectedIdx]) {
        e.preventDefault();
        const m = currentMatches[selectedIdx];
        close();
        navigateToNote(m.slug, m.headingId || '');
      }
    }
  });
}

/* ==========================================================================
   Hash Router & Bootstrap
   ========================================================================== */
function setActiveNav(routeKey) {
  document.querySelectorAll('.nav-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.route === routeKey);
  });
}

function handleRoute() {
  elSidebar.classList.remove('open');
  const hash = window.location.hash || '#/';
  if (hash === '#/' || hash === '#' || hash === '') {
    renderHome();
  } else if (hash === '#/graph') {
    renderFullGraph();
  } else if (hash.startsWith('#/note/')) {
    const rest = hash.slice('#/note/'.length);
    const [rawSlug, rawQuery] = rest.split('?');
    const slug = decodeURIComponent(rawSlug);
    const params = new URLSearchParams(rawQuery || '');
    const hid = params.get('h') || '';
    renderNote(slug, hid);
  } else {
    renderHome();
  }
}

document.getElementById('sidebar-toggle')?.addEventListener('click', () => {
  elSidebar.classList.toggle('open');
});

initTheme();
initGlobalCursor();
initWikilinkPopover();
initSearchModal();
bindMagneticElements(document.querySelector('.topbar'));
window.addEventListener('hashchange', handleRoute);
handleRoute();
