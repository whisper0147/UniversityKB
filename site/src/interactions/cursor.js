import { animate, createAnimatable, spring, stagger, svg, utils } from 'animejs';

/**
 * Anime.js v5 Mouse Interaction & Motion Engine
 * - Zero emojis, zero cartoon icons: pure Swiss editorial precision
 * 1. 120fps createAnimatable trailing cursor ring + minimalist click ripple shockwave
 * 2. True physics spring magnetic controls ([data-magnetic])
 * 3. Bento card radial spotlight + 3D perspective tilt + spring settle
 * 4. Architectural dot-matrix cursor wave canvas (#hero-dot-canvas)
 * 5. Liquid sliding vertical indicator bar for sidebar & TOC
 * 6. SVG hairline drawing, metric count-up, flowchart stagger ripple & popover springs
 */

let cursorInitialized = false;
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function spawnClickRipple(x, y, subtle = false) {
  if (prefersReducedMotion()) return;
  const ripple = document.createElement('span');
  ripple.className = 'anime-click-ripple';
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  document.body.appendChild(ripple);

  animate(ripple, {
    scale: subtle ? [0.25, 1.9] : [0.25, 2.75],
    opacity: subtle ? [0.42, 0] : [0.55, 0],
    duration: subtle ? 420 : 540,
    ease: 'out(4)',
    onComplete: () => ripple.remove(),
  });
}

export function initGlobalCursor() {
  if (cursorInitialized) return;
  cursorInitialized = true;

  const ring = document.getElementById('cursor-ring');
  if (!ring) return;

  const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!isFinePointer || prefersReducedMotion()) {
    ring.style.display = 'none';
    return;
  }

  // 120fps zero-allocation mouse follower via Anime.js v5 createAnimatable
  const ringAnim = createAnimatable(ring, {
    x: 240,
    y: 240,
    scale: 240,
    opacity: 200,
    ease: 'out(3)',
  });

  let visible = false;

  const onMove = (e) => {
    if (!visible) {
      visible = true;
      ringAnim.x(e.clientX, 0);
      ringAnim.y(e.clientY, 0);
      ringAnim.opacity(0.55);
    } else {
      ringAnim.x(e.clientX);
      ringAnim.y(e.clientY);
    }

    const target = e.target;
    const interactive = target?.closest?.(
      'a, button, .spotlight-card, .filter-chip, .check-box, .search-result-item, .flow-node'
    );
    const reading = target?.closest?.('.note-body p, .math-block, .doc-table');

    if (interactive) {
      ring.classList.add('is-hover');
      ring.classList.remove('is-text');
      ringAnim.scale(1.62);
      ringAnim.opacity(0.75);
    } else if (reading) {
      ring.classList.remove('is-hover');
      ring.classList.add('is-text');
      ringAnim.scale(0.68);
      ringAnim.opacity(0.18);
    } else {
      ring.classList.remove('is-hover', 'is-text');
      ringAnim.scale(1);
      ringAnim.opacity(0.48);
    }
  };

  const onDown = (e) => {
    ringAnim.scale(0.76, 110);
    // Avoid cluttering canvas dragging inside knowledge graph
    if (!e.target?.closest?.('canvas')) {
      spawnClickRipple(e.clientX, e.clientY);
    }
  };

  const onUp = () => {
    animate(ring, {
      scale: ring.classList.contains('is-hover') ? 1.62 : 1,
      ease: spring({ bounce: 0.42, duration: 420 }),
    });
  };

  const onLeave = () => {
    visible = false;
    ringAnim.opacity(0);
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  document.addEventListener('mouseleave', onLeave);
}

export function bindMagneticElements(root = document) {
  if (prefersReducedMotion()) return;
  const els = root.querySelectorAll('[data-magnetic]');
  els.forEach((el) => {
    if (el.dataset.magBound) return;
    el.dataset.magBound = '1';

    const mag = createAnimatable(el, {
      x: 190,
      y: 190,
      ease: 'out(3)',
    });

    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      const dx = utils.clamp((e.clientX - (rect.left + rect.width / 2)) * 0.22, -7, 7);
      const dy = utils.clamp((e.clientY - (rect.top + rect.height / 2)) * 0.26, -6, 6);
      mag.x(dx);
      mag.y(dy);
    };

    const onLeave = () => {
      animate(el, {
        x: 0,
        y: 0,
        ease: spring({ bounce: 0.48, duration: 540 }),
      });
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
  });
}

export function bindSpotlightCards(root = document) {
  const cards = root.querySelectorAll('.spotlight-card');
  const reduced = prefersReducedMotion();

  cards.forEach((card) => {
    if (card.dataset.spotBound) return;
    card.dataset.spotBound = '1';

    let tilt = null;
    if (!reduced) {
      card.style.transformStyle = 'preserve-3d';
      tilt = createAnimatable(card, {
        rotateX: 240,
        rotateY: 240,
        y: 220,
        ease: 'out(3)',
      });
    }

    const onMove = (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--mx', `${x}px`);
      card.style.setProperty('--my', `${y}px`);

      if (tilt) {
        const rx = utils.clamp(((y / rect.height) - 0.5) * -6.5, -4.5, 4.5);
        const ry = utils.clamp(((x / rect.width) - 0.5) * 6.5, -4.5, 4.5);
        tilt.rotateX(rx);
        tilt.rotateY(ry);
        tilt.y(-3);
      }
    };

    const onLeave = () => {
      if (!reduced) {
        animate(card, {
          rotateX: 0,
          rotateY: 0,
          y: 0,
          ease: spring({ bounce: 0.34, duration: 560 }),
        });
      }
    };

    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerleave', onLeave);
  });
}

export function bindLiquidIndicator(container, itemSelector, indicatorEl) {
  if (!container || !indicatorEl) return null;

  const indAnim = createAnimatable(indicatorEl, {
    y: 240,
    height: 240,
    opacity: 180,
    ease: 'out(3)',
  });

  const moveTo = (el) => {
    if (!el) return;
    const cRect = container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    indAnim.y(r.top - cRect.top + container.scrollTop);
    indAnim.height(r.height);
    indAnim.opacity(1);
  };

  container.addEventListener('pointerover', (e) => {
    const item = e.target.closest(itemSelector);
    if (item && container.contains(item)) {
      moveTo(item);
    }
  });

  container.addEventListener('pointerleave', () => {
    const active = container.querySelector(`${itemSelector}.active`);
    if (active) {
      moveTo(active);
    } else {
      indAnim.opacity(0);
    }
  });

  const active = container.querySelector(`${itemSelector}.active`);
  if (active) {
    requestAnimationFrame(() => moveTo(active));
  }

  return { moveTo };
}

export function animateCounters(root = document) {
  const els = root.querySelectorAll('[data-count-to]');
  els.forEach((el, idx) => {
    const target = Number(el.dataset.countTo || 0);
    const decimals = Number(el.dataset.countDecimals || 0);
    const suffix = el.dataset.countSuffix || '';
    const pad = Number(el.dataset.countPad || 0);

    const formatVal = (v) => {
      if (decimals > 0) return v.toFixed(decimals) + suffix;
      const intStr = String(Math.round(v));
      return (pad > 0 ? intStr.padStart(pad, '0') : intStr) + suffix;
    };

    if (prefersReducedMotion()) {
      el.textContent = formatVal(target);
      return;
    }

    const proxy = { val: 0 };
    animate(proxy, {
      val: target,
      duration: 820,
      delay: 80 + idx * 70,
      ease: 'out(4)',
      onUpdate: () => {
        el.textContent = formatVal(proxy.val);
      },
    });
  });
}

export function animateHairlines(root = document) {
  const lines = root.querySelectorAll('.hairline-path');
  if (!lines.length || prefersReducedMotion()) return;
  try {
    const drawables = svg.createDrawable(lines);
    animate(drawables, {
      draw: ['0 0', '0 1'],
      duration: 720,
      delay: stagger(90),
      ease: 'out(3)',
    });
  } catch {
    // Fallback gracefully if SVG not attached
  }
}

export function animateBentoEntrance(root = document) {
  if (prefersReducedMotion()) return;
  const hero = root.querySelector('.hero-shell');
  if (hero) {
    animate(hero, {
      y: [16, 0],
      opacity: [0, 1],
      duration: 520,
      ease: 'out(3)',
    });
  }
  const cards = root.querySelectorAll('.spotlight-card');
  if (cards.length) {
    animate(cards, {
      y: [18, 0],
      opacity: [0, 1],
      delay: stagger(40, { start: 90 }),
      ease: spring({ bounce: 0.22, duration: 560 }),
    });
  }
}

export function bindFlowchartAnimations(root = document) {
  const diagrams = root.querySelectorAll('.flow-diagram');
  diagrams.forEach((diagram) => {
    const nodes = Array.from(diagram.querySelectorAll('.flow-node'));
    if (!nodes.length || prefersReducedMotion()) return;

    // Sequential entrance
    animate(nodes, {
      y: [14, 0],
      opacity: [0, 1],
      delay: stagger(65, { start: 80 }),
      ease: spring({ bounce: 0.25, duration: 520 }),
    });

    // Subtle neighbor wave when hovering a step
    nodes.forEach((node, idx) => {
      node.addEventListener('pointerenter', () => {
        animate(nodes, {
          y: (_, i) => (i === idx ? -4 : Math.abs(i - idx) === 1 ? -1.5 : 0),
          delay: stagger(28, { from: idx }),
          ease: spring({ bounce: 0.35, duration: 420 }),
        });
      });
    });

    diagram.addEventListener('pointerleave', () => {
      animate(nodes, {
        y: 0,
        ease: spring({ bounce: 0.3, duration: 440 }),
      });
    });
  });
}

export function springPop(el, opts = {}) {
  if (!el || prefersReducedMotion()) return;
  animate(el, {
    scale: opts.scale || [0.82, 1],
    ease: spring({ bounce: opts.bounce ?? 0.5, duration: opts.duration ?? 400 }),
  });
}

export function mountHeroDotGrid(canvas) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  let rafId = 0;
  let width = 0;
  let height = 0;
  const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };
  const spacing = 26;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.parentElement.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.tx = e.clientX - rect.left;
    mouse.ty = e.clientY - rect.top;
    if (!mouse.active) {
      mouse.x = mouse.tx;
      mouse.y = mouse.ty;
    }
    mouse.active = true;
  };

  const onLeave = () => {
    mouse.active = false;
  };

  const draw = () => {
    if (mouse.active) {
      mouse.x = utils.lerp(mouse.x, mouse.tx, 0.16);
      mouse.y = utils.lerp(mouse.y, mouse.ty, 0.16);
    }
    ctx.clearRect(0, 0, width, height);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const baseColor = isDark ? '148, 163, 184' : '15, 23, 42';
    const accentColor = isDark ? '96, 165, 250' : '29, 78, 216';
    const radius = 175;

    for (let y = spacing * 0.7; y < height; y += spacing) {
      for (let x = spacing * 0.7; x < width; x += spacing) {
        let px = x;
        let py = y;
        let alpha = isDark ? 0.14 : 0.11;
        let r = 1.1;
        let useAccent = false;

        if (mouse.active) {
          const dx = x - mouse.x;
          const dy = y - mouse.y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 0.001) {
            const t = 1 - dist / radius;
            const push = t * t * 8.5;
            px += (dx / dist) * push;
            py += (dy / dist) * push;
            alpha += t * 0.45;
            r += t * 1.25;
            useAccent = t > 0.24;
          }
        }

        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${useAccent ? accentColor : baseColor}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
    }
    rafId = requestAnimationFrame(draw);
  };

  resize();
  const parent = canvas.parentElement;
  const ro = new ResizeObserver(resize);
  ro.observe(parent);
  parent.addEventListener('pointermove', onMove, { passive: true });
  parent.addEventListener('pointerleave', onLeave);
  rafId = requestAnimationFrame(draw);

  return () => {
    cancelAnimationFrame(rafId);
    ro.disconnect();
    parent.removeEventListener('pointermove', onMove);
    parent.removeEventListener('pointerleave', onLeave);
  };
}
