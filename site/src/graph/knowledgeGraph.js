/**
 * Interactive Physics Knowledge Graph (Canvas 2D)
 * - Well-calibrated force-directed layout with pre-warmed positions & auto-fit camera
 * - Minimum-distance collision separation so nodes & labels never pile up
 * - Mouse proximity gentle ripple + hover neighborhood focus + animated edge signal pulses
 * - Drag nodes, drag background to pan, scroll to zoom, click node to navigate
 */

export function mountKnowledgeGraph(container, { nodes, edges, activeId = null, compact = false, onNavigate }) {
  if (!container) return () => {};
  container.innerHTML = '';

  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.cursor = 'grab';
  container.appendChild(canvas);

  const tooltip = document.createElement('div');
  tooltip.className = 'graph-tooltip';
  container.appendChild(tooltip);

  const ctx = canvas.getContext('2d');
  let width = 320;
  let height = 240;
  let rafId = 0;

  // Deterministic golden-angle initial spiral spread (prevents overlapping starts)
  const spread = compact ? 95 : 220;
  const simNodes = nodes.map((n, idx) => {
    const angle = idx * 2.399963229728653; // golden angle
    const rFrac = Math.sqrt((idx + 0.5) / Math.max(1, nodes.length));
    return {
      ...n,
      x: Math.cos(angle) * spread * rFrac,
      y: Math.sin(angle) * spread * rFrac,
      vx: 0,
      vy: 0,
      r: (compact ? 4.8 : 6.5) + Math.min(4.5, (n.degree || 0) * 0.55),
    };
  });

  const nodeById = new Map(simNodes.map((n) => [n.id, n]));
  const simEdges = edges
    .map((e) => ({
      source: nodeById.get(e.source),
      target: nodeById.get(e.target),
      pulse: Math.random(),
    }))
    .filter((e) => e.source && e.target);

  const neighbors = new Map();
  for (const n of simNodes) neighbors.set(n.id, new Set([n.id]));
  for (const e of simEdges) {
    neighbors.get(e.source.id).add(e.target.id);
    neighbors.get(e.target.id).add(e.source.id);
  }

  const cam = { x: 0, y: 0, scale: 1 };
  let hoveredNode = null;
  let draggedNode = null;
  let isPanning = false;
  let dragMoved = false;
  let lastPointer = { x: 0, y: 0 };
  const worldMouse = { x: 0, y: 0, active: false };
  const screenMouse = { x: 0, y: 0 };

  const toWorld = (sx, sy) => ({
    x: (sx - width / 2 - cam.x) / cam.scale,
    y: (sy - height / 2 - cam.y) / cam.scale,
  });

  const stepPhysics = (interactive = true) => {
    const repulsion = compact ? 2200 : 7600;
    const minDist = compact ? 44 : 88;
    const springLen = compact ? 74 : 158;
    const springK = 0.012;
    const gravity = compact ? 0.0055 : 0.0026;

    // Pairwise Coulomb repulsion + soft collision spacing
    for (let i = 0; i < simNodes.length; i++) {
      const a = simNodes[i];
      for (let j = i + 1; j < simNodes.length; j++) {
        const b = simNodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy + 16;
        const d = Math.sqrt(d2);
        let f = Math.min(7.5, repulsion / d2);
        if (d < minDist) {
          f += (minDist - d) * 0.09;
        }
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // Spring edges
    for (const e of simEdges) {
      const dx = e.target.x - e.source.x;
      const dy = e.target.y - e.source.y;
      const d = Math.hypot(dx, dy) + 0.001;
      const force = (d - springLen) * springK;
      const fx = (dx / d) * force;
      const fy = (dy / d) * force;
      e.source.vx += fx;
      e.source.vy += fy;
      e.target.vx -= fx;
      e.target.vy -= fy;
    }

    // Gentle centering + subtle mouse proximity ripple
    for (const n of simNodes) {
      if (n === draggedNode) continue;
      n.vx -= n.x * gravity;
      n.vy -= n.y * gravity;

      if (interactive && worldMouse.active && !hoveredNode && !isPanning) {
        const dx = n.x - worldMouse.x;
        const dy = n.y - worldMouse.y;
        const d = Math.hypot(dx, dy);
        const aura = compact ? 65 : 110;
        if (d < aura && d > 1) {
          const push = (1 - d / aura) * 0.65;
          n.vx += (dx / d) * push;
          n.vy += (dy / d) * push;
        }
      }

      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += Math.max(-14, Math.min(14, n.vx));
      n.y += Math.max(-14, Math.min(14, n.vy));
    }
  };

  // Pre-warm layout synchronously so nodes open cleanly spread out
  for (let iter = 0; iter < 160; iter++) {
    stepPhysics(false);
  }

  const fitCamera = () => {
    if (!simNodes.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of simNodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const spanX = Math.max(80, maxX - minX + (compact ? 90 : 180));
    const spanY = Math.max(80, maxY - minY + (compact ? 80 : 140));
    const pad = compact ? 0.84 : 0.86;
    cam.scale = Math.max(0.42, Math.min(compact ? 1.08 : 1.35, Math.min((width * pad) / spanX, (height * pad) / spanY)));
    cam.x = -((minX + maxX) / 2) * cam.scale;
    cam.y = -((minY + maxY) / 2) * cam.scale;
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitCamera();
  };

  const getColors = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      dark,
      course: dark ? '#60a5fa' : '#1d4ed8',
      atom: dark ? '#f59e0b' : '#c2410c',
      index: dark ? '#2dd4bf' : '#0f766e',
      other: dark ? '#94a3b8' : '#64748b',
      edge: dark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.13)',
      edgeActive: dark ? 'rgba(96, 165, 250, 0.78)' : 'rgba(29, 78, 216, 0.65)',
      text: dark ? '#e2e8f0' : '#1e293b',
      textMuted: dark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(15, 23, 42, 0.30)',
      labelBg: dark ? 'rgba(11, 13, 18, 0.72)' : 'rgba(249, 248, 246, 0.78)',
      crosshair: dark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.055)',
    };
  };

  const nodeColor = (n, palette) => {
    if (n.category === '课程体系') return palette.course;
    if (n.category === '原子概念卡') return palette.atom;
    if (n.category === '资料索引') return palette.index;
    return palette.other;
  };

  const pickNode = (wx, wy) => {
    let best = null;
    let bestDist = Infinity;
    for (const n of simNodes) {
      const d = Math.hypot(wx - n.x, wy - n.y);
      const hitR = n.r + (compact ? 9 : 11) / cam.scale;
      if (d < hitR && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  };

  const draw = () => {
    stepPhysics(true);
    const palette = getColors();
    ctx.clearRect(0, 0, width, height);

    if (!compact && worldMouse.active) {
      ctx.save();
      ctx.strokeStyle = palette.crosshair;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(screenMouse.x, 0);
      ctx.lineTo(screenMouse.x, height);
      ctx.moveTo(0, screenMouse.y);
      ctx.lineTo(width, screenMouse.y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(width / 2 + cam.x, height / 2 + cam.y);
    ctx.scale(cam.scale, cam.scale);

    const focusId = hoveredNode ? hoveredNode.id : null;
    const activeSet = focusId ? neighbors.get(focusId) : null;

    // Edges + animated luminous pulses
    for (const e of simEdges) {
      const isHighlight = focusId && (e.source.id === focusId || e.target.id === focusId);
      const isDim = focusId && !isHighlight;

      ctx.beginPath();
      ctx.moveTo(e.source.x, e.source.y);
      ctx.lineTo(e.target.x, e.target.y);
      ctx.strokeStyle = isHighlight ? palette.edgeActive : palette.edge;
      ctx.globalAlpha = isDim ? 0.14 : 1;
      ctx.lineWidth = (isHighlight ? 1.8 : 1) / cam.scale;
      ctx.stroke();

      if (isHighlight) {
        e.pulse = (e.pulse + 0.018) % 1;
        const px = e.source.x + (e.target.x - e.source.x) * e.pulse;
        const py = e.source.y + (e.target.y - e.source.y) * e.pulse;
        ctx.beginPath();
        ctx.arc(px, py, 3.0 / cam.scale, 0, Math.PI * 2);
        ctx.fillStyle = palette.course;
        ctx.fill();
      }
    }

    // Nodes
    ctx.globalAlpha = 1;
    for (const n of simNodes) {
      const isFocus = n.id === focusId || n.id === activeId;
      const isNeighbor = activeSet ? activeSet.has(n.id) : true;
      const col = nodeColor(n, palette);

      ctx.save();
      ctx.globalAlpha = isNeighbor ? 1 : 0.16;

      if (isFocus) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r + 5.5 / cam.scale, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.3 / cam.scale;
        ctx.globalAlpha = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, isFocus ? n.r * 1.18 : n.r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();

      // Clean non-overlapping labels: full graph shows all; compact mini-map shows active/hovered neighborhood (or subtle clean dots when idle)
      const showLabel = !compact
        ? true
        : (simNodes.length <= 7 || isFocus || (focusId && activeSet && activeSet.has(n.id)));
      if (showLabel) {
        const fontSize = (compact ? 10.5 : 11.8) / Math.max(0.75, Math.min(1.2, cam.scale));
        ctx.font = `${isFocus ? '600' : '400'} ${fontSize}px 'PingFang SC', 'Microsoft YaHei', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const txt = n.label;
        const tw = ctx.measureText(txt).width;
        const ly = n.y + n.r + 5 / cam.scale;
        // Soft paper pill behind text for high legibility over edges
        ctx.fillStyle = palette.labelBg;
        ctx.fillRect(n.x - tw / 2 - 3, ly - 1, tw + 6, fontSize + 3);
        ctx.fillStyle = isNeighbor ? palette.text : palette.textMuted;
        ctx.fillText(txt, n.x, ly);
      }
      ctx.restore();
    }

    ctx.restore();
    rafId = requestAnimationFrame(draw);
  };

  const updateTooltip = (sx, sy) => {
    if (!hoveredNode) {
      tooltip.classList.remove('visible');
      return;
    }
    tooltip.innerHTML = `
      <div class="graph-tooltip-cat">${hoveredNode.category}</div>
      <div class="graph-tooltip-title">${hoveredNode.fullTitle}</div>
      <div class="graph-tooltip-deg">关联节点：${hoveredNode.degree} · 点击打开</div>
    `;
    const left = Math.min(width - 240, Math.max(10, sx + 14));
    const top = Math.min(height - 90, Math.max(10, sy + 14));
    tooltip.style.transform = `translate(${left}px, ${top}px)`;
    tooltip.classList.add('visible');
  };

  const onPointerMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    screenMouse.x = sx;
    screenMouse.y = sy;
    const w = toWorld(sx, sy);
    worldMouse.x = w.x;
    worldMouse.y = w.y;
    worldMouse.active = true;

    if (draggedNode) {
      dragMoved = true;
      draggedNode.x = w.x;
      draggedNode.y = w.y;
      draggedNode.vx = 0;
      draggedNode.vy = 0;
      updateTooltip(sx, sy);
      return;
    }

    if (isPanning) {
      dragMoved = true;
      cam.x += sx - lastPointer.x;
      cam.y += sy - lastPointer.y;
      lastPointer = { x: sx, y: sy };
      return;
    }

    hoveredNode = pickNode(w.x, w.y);
    canvas.style.cursor = hoveredNode ? 'pointer' : 'grab';
    updateTooltip(sx, sy);
  };

  const onPointerDown = (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = toWorld(sx, sy);
    dragMoved = false;
    lastPointer = { x: sx, y: sy };
    const hit = pickNode(w.x, w.y);
    if (hit) {
      draggedNode = hit;
      canvas.style.cursor = 'grabbing';
    } else {
      isPanning = true;
      canvas.style.cursor = 'grabbing';
    }
  };

  const onPointerUp = () => {
    if (draggedNode && !dragMoved && onNavigate) {
      onNavigate(draggedNode.id);
    }
    draggedNode = null;
    isPanning = false;
    canvas.style.cursor = hoveredNode ? 'pointer' : 'grab';
  };

  const onPointerLeave = () => {
    worldMouse.active = false;
    hoveredNode = null;
    draggedNode = null;
    isPanning = false;
    tooltip.classList.remove('visible');
  };

  const onWheel = (e) => {
    if (compact) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    cam.scale = Math.max(0.4, Math.min(2.6, cam.scale * factor));
  };

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  rafId = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel);
  };
}
