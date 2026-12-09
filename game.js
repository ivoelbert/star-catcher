(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = {
    hud: $('hud'), score: $('score'), bestHud: $('bestHud'), lives: $('lives'),
    menu: $('menu'), menuBest: $('menuBest'), paused: $('paused'), over: $('over'),
    finalScore: $('finalScore'), finalBest: $('finalBest'), controlsHint: $('controlsHint'),
  };

  const BEST_KEY = 'starCatcher.best';
  const MAX_LIVES = 3;

  let W = 0, H = 0, DPR = 1;
  let state = 'menu'; // menu | playing | paused | over
  let best = loadBest();
  let score = 0, lives = MAX_LIVES, elapsed = 0, spawnTimer = 0;
  let shake = 0, flash = 0, invuln = 0;
  let items = [], particles = [], popups = [];
  let skyStars = [], shootingStars = [];
  const basket = { x: 0, y: 0, w: 110, h: 46, vx: 0, tilt: 0 };
  const keys = { left: false, right: false };
  let pointerId = null, pointerOffset = 0, targetX = null;

  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* private mode */ }
  }

  // ---------- Layout ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    basket.w = Math.max(80, Math.min(130, W * 0.22));
    basket.h = basket.w * 0.42;
    basket.y = H - basket.h - Math.max(24, H * 0.05);
    basket.x = clamp(basket.x || W / 2, basket.w / 2, W - basket.w / 2);
    makeSky();
  }

  function makeSky() {
    const n = Math.round((W * H) / 3500);
    skyStars = [];
    for (let i = 0; i < n; i++) {
      skyStars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: Math.random() < 0.9 ? Math.random() * 1.1 + 0.3 : Math.random() * 1.6 + 1,
        p: Math.random() * Math.PI * 2, s: 0.5 + Math.random() * 2,
        hue: Math.random() < 0.2 ? 210 : (Math.random() < 0.1 ? 40 : 0),
      });
    }
  }

  // ---------- Difficulty ----------
  // Gently ramps up: speed and spawn rate grow with time survived.
  function difficulty() { return 1 + Math.min(elapsed / 45, 2.2); } // 1 → 3.2 over ~100s
  function fallSpeed() { return H * (0.28 + 0.12 * (difficulty() - 1)) ; }
  function spawnInterval() { return Math.max(0.28, 0.95 / difficulty()); }
  function bombChance() { return Math.min(0.42, 0.18 + elapsed / 400); }

  // ---------- Entities ----------
  function spawnItem() {
    const r = Math.max(14, Math.min(22, W * 0.04));
    const roll = Math.random();
    let type = 'star';
    if (roll < bombChance()) type = 'bomb';
    else if (roll > 0.95) type = 'super';
    const speed = fallSpeed() * (0.8 + Math.random() * 0.45);
    items.push({
      type, r: type === 'super' ? r * 1.15 : r,
      x: r + Math.random() * (W - 2 * r), y: -r * 2,
      vy: speed, vx: (Math.random() - 0.5) * 30,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 3,
      t: Math.random() * 10,
    });
  }

  function burst(x, y, color, count, power) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, s = power * (0.3 + Math.random());
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - power * 0.3,
        life: 0.6 + Math.random() * 0.6, max: 1.2, color, r: 1.5 + Math.random() * 2.5 });
    }
  }

  function popup(x, y, text, color) { popups.push({ x, y, text, color, life: 0.9 }); }

  // ---------- Game flow ----------
  function startGame() {
    score = 0; lives = MAX_LIVES; elapsed = 0; spawnTimer = 0.6;
    items = []; particles = []; popups = []; shake = 0; flash = 0; invuln = 0;
    basket.x = W / 2; basket.vx = 0; targetX = null;
    state = 'playing';
    ui.menu.classList.add('hidden'); ui.over.classList.add('hidden'); ui.paused.classList.add('hidden');
    ui.hud.classList.remove('hidden');
    updateHud();
  }

  function gameOver() {
    state = 'over';
    const isNew = score > best;
    if (isNew) { best = score; saveBest(best); }
    ui.finalScore.textContent = score;
    ui.finalBest.innerHTML = isNew && score > 0
      ? '<span class="newbest">✨ New best score! ✨</span>'
      : 'Best: ' + best;
    ui.hud.classList.add('hidden');
    ui.over.classList.remove('hidden');
  }

  function setPaused(p) {
    if (p && state === 'playing') { state = 'paused'; ui.paused.classList.remove('hidden'); }
    else if (!p && state === 'paused') { state = 'playing'; ui.paused.classList.add('hidden'); last = performance.now(); }
  }

  function updateHud() {
    ui.score.textContent = score;
    ui.bestHud.textContent = 'Best ' + Math.max(best, score);
    ui.lives.textContent = '❤️'.repeat(lives) + '🖤'.repeat(MAX_LIVES - lives);
  }

  function showMenu() {
    ui.menuBest.textContent = best > 0 ? '🏆 Best: ' + best : '';
    const touch = matchMedia('(pointer: coarse)').matches;
    ui.controlsHint.textContent = touch
      ? 'Drag anywhere to move the basket'
      : '← → arrow keys (or drag with the mouse) · Space to start';
  }

  // ---------- Update ----------
  function update(dt) {
    const t = performance.now() / 1000;

    // Shooting stars in the background, in every state
    if (Math.random() < dt * 0.15) {
      shootingStars.push({ x: Math.random() * W * 0.8, y: Math.random() * H * 0.4,
        vx: 500 + Math.random() * 300, vy: 180 + Math.random() * 120, life: 0.9 });
    }
    shootingStars.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; });
    shootingStars = shootingStars.filter(s => s.life > 0);

    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.vx *= 0.98; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    popups.forEach(p => { p.y -= 50 * dt; p.life -= dt; });
    popups = popups.filter(p => p.life > 0);
    shake = Math.max(0, shake - dt * 30);
    flash = Math.max(0, flash - dt * 2.5);

    if (state !== 'playing') return;

    elapsed += dt;
    invuln = Math.max(0, invuln - dt);

    // Basket movement
    const prevX = basket.x;
    const kbSpeed = Math.max(460, W * 0.85) * (0.9 + 0.1 * difficulty());
    if (keys.left || keys.right) {
      targetX = null;
      basket.x += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * kbSpeed * dt;
    } else if (targetX !== null) {
      basket.x += (targetX - basket.x) * Math.min(1, dt * 25);
    }
    basket.x = clamp(basket.x, basket.w / 2, W - basket.w / 2);
    basket.vx = (basket.x - prevX) / Math.max(dt, 1e-4);
    basket.tilt += (clamp(basket.vx / 3000, -0.15, 0.15) - basket.tilt) * Math.min(1, dt * 10);

    // Spawning
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnItem();
      if (difficulty() > 1.8 && Math.random() < 0.25) spawnItem();
      spawnTimer = spawnInterval() * (0.7 + Math.random() * 0.6);
    }

    // Items
    const top = basket.y + 4, left = basket.x - basket.w / 2, right = basket.x + basket.w / 2;
    for (const it of items) {
      const prevY = it.y;
      it.y += it.vy * dt; it.x += it.vx * dt; it.rot += it.vr * dt; it.t += dt;
      if (it.x < it.r || it.x > W - it.r) it.vx *= -1;

      // Caught: crossed the basket rim this frame, within its width
      if (!it.dead && prevY <= top && it.y >= top - it.r * 0.3 &&
          it.x > left - it.r * 0.4 && it.x < right + it.r * 0.4) {
        it.dead = true;
        if (it.type === 'bomb') hitBomb(it);
        else catchStar(it);
      }
      if (it.y - it.r > H) it.dead = true;
    }
    items = items.filter(it => !it.dead);
  }

  function catchStar(it) {
    const pts = it.type === 'super' ? 5 : 1;
    score += pts;
    burst(it.x, basket.y, it.type === 'super' ? '#ff9bf0' : '#ffe27a', it.type === 'super' ? 28 : 14, 220);
    popup(it.x, basket.y - 20, '+' + pts, it.type === 'super' ? '#ffb3f5' : '#fff1a8');
    updateHud();
  }

  function hitBomb(it) {
    if (invuln > 0) return;
    lives--;
    shake = 14; flash = 1; invuln = 0.6;
    burst(it.x, basket.y, '#ff7a3c', 30, 320);
    burst(it.x, basket.y, '#ffd166', 16, 200);
    popup(it.x, basket.y - 20, '−1 ❤️', '#ff8c8c');
    if (navigator.vibrate) navigator.vibrate(120);
    updateHud();
    if (lives <= 0) gameOver();
  }

  // ---------- Drawing ----------
  function draw() {
    const t = performance.now() / 1000;
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    drawSky(t);
    for (const it of items) it.type === 'bomb' ? drawBomb(it) : drawStar(it, t);
    drawBasket();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
    for (const p of popups) {
      ctx.globalAlpha = Math.min(1, p.life * 1.5);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = `rgba(255,60,40,${flash * 0.3})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawSky(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#050816');
    g.addColorStop(0.45, '#0d1445');
    g.addColorStop(0.8, '#2a1c5c');
    g.addColorStop(1, '#4a2463');
    ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);

    // Soft nebula glows
    nebula(W * 0.2, H * 0.3, Math.max(W, H) * 0.35, 'rgba(90,70,200,0.12)');
    nebula(W * 0.85, H * 0.6, Math.max(W, H) * 0.3, 'rgba(200,80,180,0.08)');

    // Moon
    const mx = W * 0.82, my = H * 0.14, mr = Math.max(22, Math.min(W, H) * 0.06);
    const mg = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4);
    mg.addColorStop(0, 'rgba(255,245,210,0.25)'); mg.addColorStop(1, 'rgba(255,245,210,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6d8'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(210,200,170,0.5)';
    [[-0.3, -0.2, 0.22], [0.3, 0.25, 0.15], [0.1, -0.45, 0.1], [-0.15, 0.4, 0.12]].forEach(([dx, dy, r]) => {
      ctx.beginPath(); ctx.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2); ctx.fill();
    });

    // Twinkling stars
    for (const s of skyStars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.s + s.p));
      ctx.fillStyle = s.hue ? `hsla(${s.hue},80%,85%,${a})` : `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }

    // Shooting stars
    for (const s of shootingStars) {
      const len = 0.12;
      const lg = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * len, s.y - s.vy * len);
      lg.addColorStop(0, `rgba(255,255,255,${Math.min(1, s.life)})`);
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = lg; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * len, s.y - s.vy * len); ctx.stroke();
    }

    // Distant hills silhouette
    ctx.fillStyle = '#120c2c';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) {
      ctx.lineTo(x, H - H * 0.06 - Math.sin(x * 0.006) * H * 0.025 - Math.sin(x * 0.017 + 1) * H * 0.012);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }

  function nebula(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function starPath(r, inner) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 ? r * inner : r;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
  }

  function drawStar(it, t) {
    const sup = it.type === 'super';
    ctx.save();
    ctx.translate(it.x, it.y);
    const glowR = it.r * (2.2 + 0.3 * Math.sin(it.t * 6));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
    g.addColorStop(0, sup ? 'rgba(255,140,240,0.55)' : 'rgba(255,220,100,0.5)');
    g.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, glowR, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(it.rot);
    const fg = ctx.createRadialGradient(0, -it.r * 0.2, 0, 0, 0, it.r);
    if (sup) { fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.5, '#ffb8f4'); fg.addColorStop(1, '#c86bff'); }
    else { fg.addColorStop(0, '#fffbe0'); fg.addColorStop(0.5, '#ffe066'); fg.addColorStop(1, '#ffb020'); }
    ctx.fillStyle = fg;
    starPath(it.r, 0.48); ctx.fill();
    ctx.strokeStyle = sup ? 'rgba(255,255,255,0.8)' : 'rgba(255,250,220,0.8)';
    ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }

  function drawBomb(it) {
    const r = it.r * 0.95;
    ctx.save();
    ctx.translate(it.x, it.y);
    // Red danger glow so bombs read clearly against the dark sky
    const dg = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2);
    dg.addColorStop(0, 'rgba(255,60,60,0.35)'); dg.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(0, 0, r * 2, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(it.rot * 0.3);
    // Body
    const bg = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    bg.addColorStop(0, '#6a6f88'); bg.addColorStop(0.5, '#2a2d3e'); bg.addColorStop(1, '#0c0d14');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,110,110,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    // Cap + fuse
    ctx.fillStyle = '#4a4d60'; ctx.fillRect(-r * 0.28, -r * 1.18, r * 0.56, r * 0.3);
    ctx.strokeStyle = '#c9a26b'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -r * 1.15); ctx.quadraticCurveTo(r * 0.3, -r * 1.6, r * 0.6, -r * 1.5); ctx.stroke();
    // Spark
    const sp = 0.6 + 0.4 * Math.sin(it.t * 30);
    ctx.fillStyle = `rgba(255,${180 + 60 * sp | 0},60,1)`;
    ctx.beginPath(); ctx.arc(r * 0.62, -r * 1.52, 3 + 2.5 * sp, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(r * 0.62, -r * 1.52, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBasket() {
    const { x, y, w, h } = basket;
    ctx.save();
    ctx.translate(x, y + h / 2);
    ctx.rotate(basket.tilt);
    if (invuln > 0 && Math.floor(invuln * 20) % 2 === 0) ctx.globalAlpha = 0.45;

    // Glow under the basket
    const gl = ctx.createRadialGradient(0, h * 0.3, 0, 0, h * 0.3, w * 0.9);
    gl.addColorStop(0, 'rgba(255,210,120,0.22)'); gl.addColorStop(1, 'rgba(255,210,120,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, h * 0.3, w * 0.9, 0, Math.PI * 2); ctx.fill();

    const topW = w / 2, botW = w * 0.36, hy = h / 2;
    // Body
    const bg = ctx.createLinearGradient(0, -hy, 0, hy);
    bg.addColorStop(0, '#d9a066'); bg.addColorStop(1, '#8a5a2b');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-topW, -hy); ctx.lineTo(topW, -hy);
    ctx.lineTo(botW, hy); ctx.quadraticCurveTo(0, hy + h * 0.12, -botW, hy);
    ctx.closePath(); ctx.fill();

    // Weave
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(90,50,20,0.55)'; ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      const yy = -hy + (i * h) / 4;
      ctx.beginPath(); ctx.moveTo(-topW, yy); ctx.lineTo(topW, yy); ctx.stroke();
    }
    for (let i = -6; i <= 6; i++) {
      const xx = (i * w) / 12;
      ctx.beginPath(); ctx.moveTo(xx, -hy); ctx.lineTo(xx * 0.72, hy + 5); ctx.stroke();
    }
    ctx.restore();

    // Rim
    ctx.fillStyle = '#f0c48a';
    roundRect(-topW - 5, -hy - 6, w + 10, 10, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,30,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ---------- Input ----------
  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') {
      e.preventDefault();
      if (state === 'menu' || state === 'over') startGame();
      else if (state === 'paused') setPaused(false);
    } else if (k === 'p' || k === 'P' || k === 'Escape') {
      setPaused(state === 'playing');
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  // Drag anywhere: the basket moves with your finger, keeping the initial offset
  // so the finger doesn't have to cover the basket.
  canvas.addEventListener('pointerdown', (e) => {
    if (state !== 'playing') return;
    pointerId = e.pointerId;
    pointerOffset = basket.x - e.clientX;
    targetX = basket.x;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state !== 'playing') return;
    if (e.pointerType === 'mouse' && pointerId === null) {
      // Desktop: basket follows the mouse directly when hovering
      targetX = e.clientX;
      return;
    }
    if (e.pointerId !== pointerId) return;
    targetX = e.clientX + pointerOffset;
    e.preventDefault();
  });
  const endPointer = (e) => { if (e.pointerId === pointerId) pointerId = null; };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  $('playBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', () => setPaused(false));
  $('pauseBtn').addEventListener('click', () => setPaused(true));

  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
  window.addEventListener('blur', () => { setPaused(true); keys.left = keys.right = false; });
  window.addEventListener('resize', resize);

  // ---------- Loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  showMenu();
  requestAnimationFrame(frame);

  // Small hook for automated testing
  window.__starCatcher = { get state() { return state; }, get score() { return score; },
    get lives() { return lives; }, get items() { return items; }, basket };
})();
