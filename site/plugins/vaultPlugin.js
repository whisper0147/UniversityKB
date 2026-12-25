import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { marked } from 'marked';
import katex from 'katex';

const VIRTUAL_ID = 'virtual:vault-data';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;

function walkMarkdownFiles(dir, baseDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(full, baseDir, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push({
        fullPath: full,
        relPath: path.relative(baseDir, full).replace(/\\/g, '/'),
        stem: entry.name.slice(0, -3),
      });
    }
  }
  return out;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderLatex(tex, displayMode) {
  let clean = tex.trim();
  // KaTeX handles \xlongequal cleanly if mapped to \overset{...}{=} when needed
  clean = clean.replace(/\\xlongequal\{([^}]*)\}/g, '\\overset{$1}{=}');
  try {
    return katex.renderToString(clean, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: true,
      macros: {
        '\\sh': '\\operatorname{sh}',
        '\\ch': '\\operatorname{ch}',
      },
    });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function formatFlowText(raw) {
  let s = escapeHtml(raw);
  // Render simple math subscripts like X_n, T_n, J_n, λ_n cleanly
  s = s.replace(/([A-Za-zλμρ])_([a-z0-9]+)/g, '$1<sub>$2</sub>');
  return s;
}

function renderFlowchartHtml(code) {
  // Parse simple mermaid flowchart TD / LR into sleek zero-icon interactive HTML flow cards
  const lines = code.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const isHorizontal = lines[0]?.includes('LR');
  const nodeMap = new Map();

  for (const line of lines.slice(1)) {
    const parts = line.split(/-->|-\.->/);
    for (const part of parts) {
      const m = part.match(/([A-Za-z0-9_]+)\s*\["([^"]+)"\]/);
      if (m) nodeMap.set(m[1], m[2]);
    }
  }

  const ordered = Array.from(nodeMap.entries());
  if (!ordered.length) {
    return `<pre class="code-block"><code>${escapeHtml(code)}</code></pre>`;
  }

  const cards = ordered
    .map(([id, label], idx) => {
      // Split ONLY on em-dash so minus signs like -λ_n stay intact
      const [head, ...rest] = label.split(/\s*—\s*/);
      const sub = rest.join(' — ');
      const num = String(idx + 1).padStart(2, '0');
      return `
        <div class="flow-node" data-magnetic-soft>
          <span class="flow-index">${num}</span>
          <div class="flow-body">
            <div class="flow-title">${formatFlowText(head)}</div>
            ${sub ? `<div class="flow-sub">${formatFlowText(sub)}</div>` : ''}
          </div>
        </div>
        ${!isHorizontal && idx < ordered.length - 1 ? `<div class="flow-connector" aria-hidden="true"></div>` : ''}
      `;
    })
    .join('');

  return `<div class="flow-diagram ${isHorizontal ? 'flow-lr' : 'flow-td'}">${cards}</div>`;
}

function buildVaultData(vaultDir) {
  const files = walkMarkdownFiles(vaultDir, vaultDir);
  const stemToMeta = new Map();

  // Pass 1: parse frontmatter & index stems
  const rawDocs = files.map((file) => {
    const raw = fs.readFileSync(file.fullPath, 'utf-8');
    const parsed = matter(raw);
    const data = parsed.data || {};
    const pathParts = file.relPath.split('/');
    const topFolder = pathParts[0] || '';
    const subFolder = pathParts.length > 2 ? pathParts[1] : '';
    const courseFolder = pathParts.length > 3 ? pathParts[2] : (data.course || '');

    let category = data.category;
    if (!category) {
      if (topFolder.startsWith('00_')) category = '导航';
      else if (topFolder.startsWith('10_')) category = '课程体系';
      else if (topFolder.startsWith('20_')) category = '原子概念卡';
      else if (topFolder.startsWith('90_')) category = '模板与归档';
      else category = '笔记';
    }

    const title = data.title || file.stem.replace(/^\d+_/, '');
    const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];
    const order = typeof data.order === 'number' ? data.order : 50;

    // Extract plain text excerpt for search & popover
    const plain = parsed.content
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/\$\$[\s\S]*?\$\$/g, ' [公式] ')
      .replace(/\$[^$]+?\$/g, ' ')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/^#+\s*/gm, '')
      .replace(/^>\s*(\[![^\]]+\])?/gm, '')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const summary = data.summary || plain.slice(0, 120) + (plain.length > 120 ? '...' : '');
    const docObj = {
      slug: file.stem,
      relPath: file.relPath,
      folderPath: pathParts.slice(0, -1),
      topFolder,
      subFolder,
      course: courseFolder || data.course || '',
      stage: data.stage || '',
      category,
      order,
      title,
      tags,
      summary,
      plainText: plain,
      content: parsed.content,
      wordCount: plain.replace(/\s+/g, '').length,
      links: [],
      backlinks: [],
      headings: [],
      html: '',
    };
    stemToMeta.set(file.stem, docObj);
    return docObj;
  });

  // Pass 2: render Markdown -> HTML with KaTeX, wikilinks, callouts, flowcharts, headings
  for (const doc of rawDocs) {
    let md = doc.content;
    const placeholders = [];
    const placeholderPlain = [];
    const stash = (html, plainText = '') => {
      const token = `ZZZPLACEHOLDER${placeholders.length}ZZZ`;
      placeholders.push(html);
      placeholderPlain.push(plainText);
      return token;
    };

    // 1. Stash fenced code blocks (handle mermaid custom flowcharts cleanly)
    md = md.replace(/```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g, (_, lang, code) => {
      if (lang.toLowerCase() === 'mermaid') {
        return '\n\n' + stash(renderFlowchartHtml(code)) + '\n\n';
      }
      const langLabel = lang ? `<span class="code-lang">${escapeHtml(lang.toUpperCase())}</span>` : '';
      const block = `<div class="code-wrap">${langLabel}<button class="copy-code-btn" data-copy="${escapeHtml(code.trim())}">复制代码</button><pre class="code-block"><code>${escapeHtml(code.trimEnd())}</code></pre></div>`;
      return '\n\n' + stash(block) + '\n\n';
    });

    // 2. Stash display math $$...$$
    md = md.replace(/\$\$([\s\S]*?)\$\$/g, (_, tex) => {
      const rendered = renderLatex(tex, true);
      const block = `<div class="math-block" data-latex="${escapeHtml(tex.trim())}"><div class="math-inner">${rendered}</div><button class="copy-latex-btn" type="button" aria-label="复制 LaTeX">复制 LaTeX</button></div>`;
      return '\n\n' + stash(block) + '\n\n';
    });

    // 3. Stash inline math $...$ (single line, non-empty)
    md = md.replace(/(?<!\\)\$([^$\r\n]+?)(?<!\\)\$/g, (_, tex) => {
      const rendered = renderLatex(tex, false);
      const plainMath = tex
        .replace(/\\(?:mathrm|text|operatorname|mathbf)\{([^}]*)\}/g, '$1')
        .replace(/\\angle\b/g, '∠')
        .replace(/\\Omega\b/g, 'Ω')
        .replace(/\\omega\b/g, 'ω')
        .replace(/\\Delta\b/g, 'Δ')
        .replace(/\\varphi\b|\\phi\b/g, 'φ')
        .replace(/\\dot\{([^}]*)\}/g, '$1')
        .replace(/\\([a-zA-Z]+)/g, '$1')
        .replace(/[{}]/g, '')
        .trim();
      return stash(`<span class="math-inline">${rendered}</span>`, plainMath);
    });

    // 4. Resolve Obsidian wikilinks [[Target|Alias]] or [[Target]]
    const outLinks = new Set();
    md = md.replace(/\[\[([^\]]+)\]\]/g, (_, inner) => {
      // Unescape \| inside tables
      const normalized = inner.replace(/\\\|/g, '|');
      const [rawTarget, rawAlias] = normalized.split('|');
      const [targetNote, anchor] = rawTarget.split('#');
      const targetStem = targetNote.trim();
      const label = (rawAlias || targetStem).trim();
      if (stemToMeta.has(targetStem)) {
        if (targetStem !== doc.slug) outLinks.add(targetStem);
        return stash(
          `<a class="wikilink" href="#/note/${encodeURIComponent(targetStem)}" data-target="${escapeHtml(targetStem)}"${anchor ? ` data-anchor="${escapeHtml(anchor)}"` : ''}>${escapeHtml(label)}</a>`
        );
      }
      return stash(`<span class="wikilink-missing">${escapeHtml(label)}</span>`);
    });
    doc.links = Array.from(outLinks);

    // 4.5 Normalize indented blockquotes inside lists so marked never treats them as raw code text
    md = md.replace(/^[ \t]+(>)/gm, '$1');

    // 5. Render Markdown with marked
    const renderer = new marked.Renderer();
    const headings = [];
    let hCount = 0;

    // Extract fine-grained section chunks for Hybrid Search (BM25 + Semantic Vector + Formula)
    const rawLines = doc.content.split(/\r?\n/);
    const chunks = [];
    let curHeadingId = '';
    let curHeadingText = doc.title;
    let curDepth = 1;
    let curBuf = [];
    let chunkHIdx = 0;

    const flushChunk = () => {
      const rawSec = curBuf.join('\n').trim();
      if (!rawSec) return;
      const formulas = [];
      for (const fm of rawSec.matchAll(/\$\$([\s\S]*?)\$\$|\$([^$\r\n]+?)\$/g)) {
        const tex = (fm[1] || fm[2] || '').trim();
        if (tex) formulas.push(tex);
      }
      const cleanBody = rawSec
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/\$\$[\s\S]*?\$\$/g, ' ')
        .replace(/\$[^$\r\n]+?\$/g, ' ')
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
        .replace(/\[\[([^\]]+)\]\]/g, '$1')
        .replace(/^>\s*(\[![^\]]+\])?/gm, '')
        .replace(/[*_`~#|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanBody.length >= 12 || formulas.length > 0) {
        chunks.push({
          id: `${doc.slug}::${curHeadingId || 'top'}::${chunks.length}`,
          slug: doc.slug,
          noteTitle: doc.title,
          category: doc.category,
          course: doc.course,
          tags: doc.tags,
          headingId: curHeadingId,
          headingText: curHeadingText,
          depth: curDepth,
          body: cleanBody,
          formulas: Array.from(new Set(formulas)).slice(0, 80).join(' '),
        });
      }
    };

    let inFence = false;
    for (const ln of rawLines) {
      if (ln.trim().startsWith('```')) {
        inFence = !inFence;
        curBuf.push(ln);
        continue;
      }
      if (!inFence) {
        const hm = ln.match(/^(#{1,6})\s+(.*)$/);
        if (hm) {
          chunkHIdx += 1;
          const dep = hm[1].length;
          const htxt = hm[2]
            .replace(/\$([^$]+?)\$/g, '$1')
            .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
            .replace(/\[\[([^\]]+)\]\]/g, '$1')
            .replace(/[*_`]/g, '')
            .trim();
          if (dep >= 2 && dep <= 3) {
            flushChunk();
            curHeadingId = `h-${chunkHIdx}`;
            curHeadingText = htxt;
            curDepth = dep;
            curBuf = [];
          } else {
            curBuf.push(htxt);
          }
          continue;
        }
      }
      curBuf.push(ln);
    }
    flushChunk();
    doc.chunks = chunks;

    renderer.heading = function ({ tokens, depth }) {
      const rawHtml = this.parser.parseInline(tokens);
      const plainTitle = rawHtml
        .replace(/ZZZPLACEHOLDER(\d+)ZZZ/g, (_, idx) => placeholderPlain[Number(idx)] ?? '')
        .replace(/<[^>]+>/g, '')
        .trim();
      const id = `h-${++hCount}`;
      if (depth >= 2 && depth <= 3) {
        headings.push({ id, depth, text: plainTitle || `小节 ${hCount}` });
      }
      return `<h${depth} id="${id}" class="doc-heading h-lvl-${depth}">${rawHtml}</h${depth}>\n`;
    };

    renderer.blockquote = function ({ tokens }) {
      const innerHtml = this.parser.parse(tokens);
      // Detect Obsidian callout > [!type] Title
      const m = innerHtml.match(/^<p>\s*\[!([a-zA-Z]+)\]\s*([^\n<]*)(?:<br\s*\/?>|\n)?([\s\S]*)/);
      if (m) {
        const type = m[1].toLowerCase();
        const title = (m[2] || type.toUpperCase()).trim();
        const rest = `<p>${m[3]}`;
        return `<aside class="callout callout-${escapeHtml(type)}"><div class="callout-title">${escapeHtml(title)}</div><div class="callout-body">${rest}</div></aside>\n`;
      }
      const isWarn = /注意|易错|防踩坑|勘误|警报/.test(innerHtml);
      return `<aside class="callout ${isWarn ? 'callout-warning' : 'callout-note'}"><div class="callout-body">${innerHtml}</div></aside>\n`;
    };

    renderer.image = function ({ href, title, text }) {
      let src = href || '';
      if (src && !/^(https?:|data:|\/)/i.test(src)) {
        const docDir = path.posix.dirname(doc.relPath);
        const joined = path.posix.normalize(docDir === '.' ? src : `${docDir}/${src}`);
        // Use relative path (no leading slash) so GitHub Pages subpath (/repo-name/) resolves cleanly
        src = 'vault-assets/' + joined.split('/').map(encodeURIComponent).join('/');
      }
      const alt = (text || title || '示意图').trim();
      const capHtml = alt && alt !== '示意图' ? `<figcaption class="figure-caption">${escapeHtml(alt)}</figcaption>` : '';
      return `<figure class="note-figure"><div class="figure-frame"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" /></div>${capHtml}</figure>\n`;
    };

    renderer.table = function (token) {
      const headCells = token.header
        .map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`)
        .join('');
      const bodyRows = token.rows
        .map(
          (row) =>
            `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`
        )
        .join('');
      return `<div class="table-wrap"><table class="doc-table"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`;
    };

    let html = marked.parse(md, { renderer, gfm: true, breaks: false });

    // Restore placeholders (may be nested inside headings, tables, blockquotes)
    for (let pass = 0; pass < 3; pass++) {
      html = html.replace(/ZZZPLACEHOLDER(\d+)ZZZ/g, (_, idx) => placeholders[Number(idx)] ?? '');
    }
    // Remove accidental <p> wrappers around block divs / figures
    html = html.replace(/<p>\s*(<(?:div|aside|figure) class="(?:math-block|flow-diagram|code-wrap|table-wrap|callout|note-figure))/g, '$1');
    html = html.replace(/(<\/(?:div|aside|figure)>)\s*<\/p>/g, '$1');

    // Clean checkbox list items
    html = html.replace(/<input([^>]*type="checkbox"[^>]*)>/g, '<span class="check-box" role="checkbox" aria-checked="false" tabindex="0"></span>');

    // Fix heading plain text if it had inline math placeholders
    doc.headings = headings.map((h) => {
      const cleanTxt = h.text.replace(/\s+/g, ' ').trim();
      return { ...h, text: cleanTxt };
    });
    doc.html = html;
  }

  // Pass 3: compute backlinks & graph edges
  const edges = [];
  const edgeSet = new Set();
  for (const doc of rawDocs) {
    for (const target of doc.links) {
      const targetDoc = stemToMeta.get(target);
      if (targetDoc) {
        if (!targetDoc.backlinks.includes(doc.slug)) {
          targetDoc.backlinks.push(doc.slug);
        }
        const key = [doc.slug, target].sort().join('::');
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          edges.push({ source: doc.slug, target });
        }
      }
    }
  }

  // Sort notes cleanly
  rawDocs.sort((a, b) => a.order - b.order || a.relPath.localeCompare(b.relPath, 'zh-Hans-CN'));

  const notes = rawDocs.map(({ content, chunks, ...rest }) => rest);
  const allChunks = rawDocs.flatMap((d) => d.chunks || []);
  const shortGraphLabel = (n) => {
    let t = n.title
      .replace(/^数学物理方程：/, '数理·')
      .replace(/^电路原理：/, '电路·')
      .replace(/^第(\d+)章（上）\s*/, 'Ch.$1上 ')
      .replace(/^第(\d+)章（下）\s*/, 'Ch.$1下 ')
      .replace(/^第(\d+)章\s*/, n.course === '电路原理' ? '电路$1 ' : 'Ch.$1 ')
      .replace(/^第二阶段导读：.*/, '电路·动态导读')
      .replace(/^第三阶段导读：.*/, '电路·交流导读')
      .replace(/（[^）]*）/g, '')
      .replace(/^对话归档：.*/, '对话归档')
      .replace(/^课程名：.*/, '模板: 课程总览')
      .replace(/^第X章.*/, '模板: 章节笔记')
      .replace(/^概念名称$/, '模板: 原子概念')
      .replace(/^MATLAB 偏微分方程数值求解速记$/, 'MATLAB 求解')
      .replace(/^物理与工程基础课程导览$/, '物理工程导览')
      .replace(/^大学课程个人知识库$/, '知识库首页');
    return t.length > 10 ? t.slice(0, 9) + '…' : t;
  };

  const nodes = notes.map((n) => ({
    id: n.slug,
    label: shortGraphLabel(n),
    fullTitle: n.title,
    category: n.category,
    course: n.course,
    degree: n.links.length + n.backlinks.length,
  }));

  return {
    generatedAt: new Date().toISOString(),
    notes,
    chunks: allChunks,
    graph: { nodes, edges },
  };
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

function walkAssetFiles(dir, baseDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAssetFiles(full, baseDir, out);
    } else if (entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push({ fullPath: full, relPath: path.relative(baseDir, full).replace(/\\/g, '/') });
    }
  }
  return out;
}

export default function vaultPlugin() {
  let vaultDir;
  let outDir;
  return {
    name: 'vite-plugin-obsidian-vault',
    configResolved(config) {
      vaultDir = path.resolve(config.root, '../vault');
      outDir = path.resolve(config.root, config.build?.outDir || 'dist');
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_ID) {
        const data = buildVaultData(vaultDir);
        return `export default ${JSON.stringify(data)};`;
      }
    },
    configureServer(server) {
      if (!fs.existsSync(vaultDir)) return;
      // Serve local Obsidian vault image assets cleanly at /vault-assets/...
      server.middlewares.use('/vault-assets', (req, res, next) => {
        try {
          const cleanUrl = decodeURIComponent((req.url || '').split('?')[0]).replace(/^\/+/, '');
          const abs = path.resolve(vaultDir, cleanUrl);
          if (!abs.startsWith(vaultDir) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
            return next();
          }
          const ext = path.extname(abs).toLowerCase();
          res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          fs.createReadStream(abs).pipe(res);
        } catch {
          next();
        }
      });

      server.watcher.add(vaultDir);
      const reload = (file) => {
        if (!file.endsWith('.md')) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', reload);
      server.watcher.on('add', reload);
      server.watcher.on('unlink', reload);
    },
    closeBundle() {
      if (!vaultDir || !outDir || !fs.existsSync(vaultDir)) return;
      const assets = walkAssetFiles(vaultDir, vaultDir);
      for (const item of assets) {
        const dest = path.join(outDir, 'vault-assets', item.relPath);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(item.fullPath, dest);
      }
      // Prevent GitHub Pages Jekyll from ignoring files/folders starting with underscore
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    },
  };
}
