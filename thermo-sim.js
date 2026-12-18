/* =====================================================================
   Predictable Chaos — partition function exhibit
   Chamber simulation + live ledger + Langmuir binding curve + KaTeX
   ===================================================================== */
(function () {
  'use strict';

  // ---------- small helpers ----------
  const rand = (a, b) => Math.random() * (b - a) + a;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isDark = () => document.documentElement.classList.contains('dark');
  const $ = (id) => document.getElementById(id);

  // Cover all three presets at every energy, in hundredths of a decade.
  const CC_MIN_LOG = -6, CC_MAX_LOG = 3;
  const ccFromSlider = v => 10 ** (CC_MIN_LOG + v / 100);
  const sliderFromCC = cc => 100 * (Math.log10(cc) - CC_MIN_LOG);

  // number formatting
  const needsExp = (x) => x !== 0 && (Math.abs(x) >= 1000 || Math.abs(x) < 0.01);
  function fmtTxt(x) {
    if (!isFinite(x)) return '\u221e';
    if (needsExp(x)) { const s = x.toExponential(1).split('e'); return s[0] + '\u00d710' + supDigits(+s[1]); }
    const a = Math.abs(x);
    if (a >= 100) return x.toFixed(0);
    if (a >= 10) return x.toFixed(1);
    return x.toFixed(2);
  }
  function supDigits(n) {
    const map = { '-': '\u207b', '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079' };
    return String(n).split('').map(c => map[c] || c).join('');
  }
  function fmtTex(x) {
    if (!isFinite(x)) return '\\infty';
    if (needsExp(x)) { const s = x.toExponential(1).split('e'); return s[0] + '\\times 10^{' + (+s[1]) + '}'; }
    const a = Math.abs(x);
    if (a >= 100) return x.toFixed(0);
    if (a >= 10) return x.toFixed(1);
    return x.toFixed(2);
  }

  // ---------- KaTeX rendering ----------
  const KX = (typeof katex !== 'undefined') ? katex : null;
  function renderTex(el, tex, display) {
    if (!el) return;
    if (KX) {
      try { KX.render(tex, el, { throwOnError: false, displayMode: !!display }); return; }
      catch (e) { /* fall through */ }
    }
    el.textContent = tex; // graceful fallback
  }
  function renderStaticMath() {
    document.querySelectorAll('.m[data-tex]').forEach(el => renderTex(el, el.dataset.tex, false));
    document.querySelectorAll('.var[data-mvar]').forEach(el => renderTex(el, el.dataset.mvar, false));
    document.querySelectorAll('.f-sym[data-tex]').forEach(el => renderTex(el, el.dataset.tex, false));
    document.querySelectorAll('.md[data-tex]').forEach(el => renderTex(el, el.dataset.tex, true));
  }

  // ---------- state ----------
  const simplified = document.body.classList.contains('simplified');
  let cc0 = 1;        // c / c0
  let dEps = 0;       // Δε in kBT
  const weightBound = () => cc0 * Math.exp(-dEps);
  const pPredicted = () => { const W = weightBound(); return W / (1 + W); };

  // ===================================================================
  //  CHAMBER SIMULATION
  // ===================================================================
  const chamber = $('chamber');
  const cctx = chamber.getContext('2d');
  let CW = 320, CH = 320; // logical size

  const populationSelect = $('populationSelect');
  let N = 16;
  let samples = 0, totalBound = 0;
  const bathHeight = () => CH * 0.18;
  let proteins = [];
  let ligands = [];

  // protein artwork
  const imgBound = new Image();
  const imgFree = new Image();
  let imgLoaded = 0, imgAspect = 1;
  imgBound.onload = () => { imgLoaded++; imgAspect = imgBound.naturalWidth / imgBound.naturalHeight; drawChamber(); };
  imgFree.onload = () => { imgLoaded++; drawChamber(); };
  imgBound.src = 'thermo-model/protein-bound.png';
  imgFree.src = 'thermo-model/protein-unbound.png';

  function initProteins() {
    const was = proteins.map(p => p.bound); // keep who is bound when the chamber is only resized
    proteins = [];
    const side = Math.sqrt(N);
    const spacing = (CH - bathHeight()) / side;
    for (let i = 0; i < N; i++) {
      proteins.push({
        x: CW * ((i % side) + 0.5) / side,
        y: bathHeight() + (Math.floor(i / side) + 0.5) * spacing,
        bound: !!was[i]
      });
    }
  }
  function ligandCount() {
    return 1 + Math.round(4 * (Math.log10(cc0) - CC_MIN_LOG));
  }
  function shuffleReceptors() {
    const p = pPredicted();
    proteins.forEach(r => { r.bound = Math.random() < p; });
  }
  function initLigands() {
    ligands = [];
    const n = ligandCount();
    for (let i = 0; i < n; i++) {
      ligands.push({ x: rand(8, CW - 8), y: rand(7, bathHeight() - 7),
        vx: rand(-0.6, 0.6), vy: rand(-0.5, 0.5), r: 3 });
    }
  }

  function sizeChamber() {
    const parent = chamber.parentElement;
    const inner = parent.clientWidth - 32; // 1rem padding both sides
    const w = clamp(inner, 200, 360);
    CW = CH = w;
    const dpr = window.devicePixelRatio || 1;
    chamber.style.width = w + 'px';
    chamber.style.height = w + 'px';
    chamber.width = Math.floor(w * dpr);
    chamber.height = Math.floor(w * dpr);
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initProteins();
    initLigands();
  }

  function updateLigands() {
    ligands.forEach(l => {
      l.x += l.vx; l.y += l.vy;
      if (l.x < l.r || l.x > CW - l.r) { l.vx *= -1; l.x = clamp(l.x, l.r, CW - l.r); }
      if (l.y < l.r || l.y > bathHeight() - l.r) { l.vy *= -1; l.y = clamp(l.y, l.r, bathHeight() - l.r); }
      l.vx += rand(-0.1, 0.1); l.vy += rand(-0.1, 0.1);
      l.vx *= 0.99; l.vy *= 0.99;
    });
  }

  // Glauber dynamics -> exact two-state equilibrium p = K/(1+K), K = weightBound()
  let lastFlip = 0;
  const FLIP_DT = 90;       // ms between sweeps
  const FLIP_RATE = 0.14;   // fraction of receptors that attempt a flip each sweep
  function stepBinding(t) {
    if (t - lastFlip < FLIP_DT) return;
    lastFlip = t;
    const K = weightBound();
    const pEq = K / (1 + K);
    // Glauber dynamics: each receptor independently relaxes toward the equilibrium
    // occupancy p = K/(1+K). The bath is a reservoir, so the fraction bound is set by
    // p alone — never throttled by how few ligands we happen to draw.
    proteins.forEach(p => {
      if (Math.random() > FLIP_RATE) return;
      if (p.bound) { if (Math.random() < (1 - pEq)) p.bound = false; }
      else         { if (Math.random() < pEq)       p.bound = true;  }
    });
    updateReadout();
  }

  function drawChamber() {
    const g = cctx.createLinearGradient(0, 0, 0, CH);
    if (isDark()) { g.addColorStop(0, '#16242f'); g.addColorStop(1, '#0f1822'); }
    else { g.addColorStop(0, '#e6f1fb'); g.addColorStop(1, '#d3e6f6'); }
    cctx.fillStyle = g;
    cctx.fillRect(0, 0, CW, CH);

    cctx.fillStyle = isDark() ? '#233c4d' : '#bfddec';
    cctx.fillRect(0, 0, CW, bathHeight());
    ligands.forEach(l => {
      const gr = cctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * 2.2);
      gr.addColorStop(0, 'rgba(192,57,43,0.30)'); gr.addColorStop(1, 'rgba(192,57,43,0)');
      cctx.fillStyle = gr; cctx.beginPath(); cctx.arc(l.x, l.y, l.r * 2.2, 0, 7); cctx.fill();
      cctx.beginPath(); cctx.arc(l.x, l.y, l.r, 0, 7);
      cctx.fillStyle = '#c0392b'; cctx.fill();
      cctx.lineWidth = 1.3; cctx.strokeStyle = '#7d2218'; cctx.stroke();
      cctx.beginPath(); cctx.arc(l.x - 1.4, l.y - 1.4, l.r * 0.38, 0, 7);
      cctx.fillStyle = 'rgba(255,170,160,0.6)'; cctx.fill();
    });

    // Use compact site symbols when the protein artwork would be too small.
    const cell = CW / Math.sqrt(N);
    const dw = cell * 0.94, dh = dw / imgAspect;
    proteins.forEach(p => {
      if (N <= 16 && imgLoaded >= 2) {
        cctx.drawImage(p.bound ? imgBound : imgFree, p.x - dw / 2, p.y - dh / 2, dw, dh);
      } else {
        cctx.beginPath();
        cctx.arc(p.x, p.y, cell * 0.32, 0, 2 * Math.PI);
        cctx.fillStyle = isDark() ? '#355362' : '#fff';
        cctx.fill();
        cctx.strokeStyle = '#668996';
        cctx.lineWidth = 1;
        cctx.stroke();
      }
      if (p.bound) {
        cctx.beginPath();
        cctx.arc(p.x, p.y, Math.min(cell * 0.2, Math.max(5, cell * 0.055)), 0, 2 * Math.PI);
        cctx.fillStyle = '#c0392b';
        cctx.fill();
        cctx.lineWidth = 1;
        cctx.strokeStyle = '#7d2218';
        cctx.stroke();
      }
    });
  }

  // ===================================================================
  //  LEDGER + LIVE EQUATIONS
  // ===================================================================
  function updateLedger() {
    const Wb = weightBound();
    const Z = 1 + Wb;
    const pB = Wb / Z, pE = 1 / Z;

    const pe = Math.round(pE * 100), pb = 100 - pe;
    $('segEmpty').style.width = 100 * pE + '%';
    $('segBound').style.width = 100 * pB + '%';
    const percentLabel = n => n === 100 ? '>99%' : n >= 12 ? n + '%' : '';
    $('segEmpty').textContent = percentLabel(pe);
    $('segBound').textContent = percentLabel(pb);

    if (simplified) {
      $('predP').textContent = pb === 0 ? '<1%' : percentLabel(pb) || pb + '%';
      return;
    }

    $('wEmpty').textContent = '1.00';
    $('wBound').textContent = fmtTxt(Wb);
    $('zVal').textContent = fmtTxt(Z);

    const maxW = Math.max(1, Wb);
    $('barEmpty').style.width = clamp(100 * 1 / maxW, 0, 100) + '%';
    $('barBound').style.width = clamp(100 * Wb / maxW, 0, 100) + '%';

    const comparison = pB < 0.005 ? '< 0.01' : pB >= 0.995 ? '> 0.99' : null;
    const prediction = comparison || pB.toFixed(2);
    const result = comparison || '\\approx ' + prediction;
    renderTex($('eqZ'), 'Z = 1 + ' + fmtTex(Wb) + ' \\approx ' + fmtTex(Z), true);
    renderTex($('eqP'), 'p_{\\text{bound}} = \\dfrac{' + fmtTex(Wb) + '}{' + fmtTex(Z) + '} ' + result, true);

    $('predP').textContent = prediction;
    $('flowP').textContent = (comparison ? 'p ' : 'p = ') + prediction;
  }

  function updateReadout() {
    // live counts straight from the chamber so the readout matches what's on screen
    const bc = proteins.filter(p => p.bound).length;
    if (simplified) {
      $('obsCount').textContent = bc + ' of ' + N;
      return;
    }
    $('obsP').textContent = (bc / N).toFixed(N > 100 ? 3 : 2);
    const oc = $('obsCount'); if (oc) oc.textContent = '— ' + bc + ' of ' + N;
    $('flowOcc').textContent = bc + ' / ' + N;
    if (populationSelect) {
      samples++;
      totalBound += bc;
      $('average').textContent = (totalBound / (N * samples)).toFixed(3);
      $('samples').textContent = samples.toLocaleString();
    }
  }

  // ===================================================================
  //  BINDING CURVE (Langmuir isotherm, log x)
  // ===================================================================
  const curve = $('curve');
  const ctx = curve.getContext('2d');
  let GW = 600, GH = 210;

  function sizeCurve() {
    const inner = curve.parentElement.clientWidth - 32;
    GW = clamp(inner, simplified ? 180 : 260, 1000);
    GH = GW < 420 ? 180 : 210;
    const dpr = window.devicePixelRatio || 1;
    curve.style.width = GW + 'px';
    curve.style.height = GH + 'px';
    curve.width = Math.floor(GW * dpr);
    curve.height = Math.floor(GH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawCurve() {
    const pad = { l: 46, r: 18, t: 16, b: 34 };
    const w = GW - pad.l - pad.r, h = GH - pad.t - pad.b;
    const x0 = pad.l, y0 = pad.t;
    const dark = isDark();
    const accent = dark ? '#3d9a78' : '#2d7a5e';
    const grid = dark ? 'rgba(232,228,223,0.10)' : 'rgba(45,42,38,0.10)';
    const axisCol = dark ? '#9a9288' : '#6b6762';
    const muted = dark ? '#7d766d' : '#8a847c';

    ctx.clearRect(0, 0, GW, GH);

    const xPix = (logcc) => x0 + w * (logcc - CC_MIN_LOG) / (CC_MAX_LOG - CC_MIN_LOG);
    const yPix = (p) => y0 + h * (1 - p);

    // gridlines + labels
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = muted;
    // x decades
    for (let e = CC_MIN_LOG; e <= CC_MAX_LOG; e += w < 300 ? 3 : 1) {
      const px = xPix(e);
      ctx.strokeStyle = grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, y0); ctx.lineTo(px, y0 + h); ctx.stroke();
      ctx.textAlign = 'center';
      if (simplified) {
        if (e === CC_MIN_LOG || e === CC_MAX_LOG) {
          ctx.textAlign = e === CC_MIN_LOG ? 'left' : 'right';
          ctx.fillText(e === CC_MIN_LOG ? 'Less' : 'More', px, y0 + h + 16);
        }
        continue;
      }
      const lbl = e === 0 ? '1' : (e === 1 ? '10' : (e === 2 ? '100' : '10' + supDigits(e)));
      ctx.fillText(lbl, px, y0 + h + 16);
    }
    // y ticks
    [0, 0.5, 1].forEach(p => {
      const py = yPix(p);
      ctx.strokeStyle = grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x0 + w, py); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(simplified ? (100 * p) + "%" : p.toFixed(1), x0 - 8, py + 3);
    });

    // axis titles
    ctx.fillStyle = axisCol;
    ctx.textAlign = 'center';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(simplified ? 'Ligand concentration' : 'c / c\u2080   (log scale)', x0 + w / 2, GH - 4);
    ctx.save();
    ctx.translate(13, y0 + h / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText(simplified ? 'Bound' : 'p (bound)', 0, 0); ctx.restore();

    // Kd marker (where p = 0.5): c/c0 = e^{Δε}
    const kdLog = dEps / Math.LN10; // log10(e^{Δε})
    if (kdLog >= CC_MIN_LOG && kdLog <= CC_MAX_LOG) {
      const px = xPix(kdLog);
      ctx.strokeStyle = dark ? 'rgba(154,146,136,0.5)' : 'rgba(138,132,124,0.6)';
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, yPix(0.5)); ctx.lineTo(px, y0 + h); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = muted; ctx.textAlign = 'center'; ctx.font = '10px -apple-system, sans-serif';
      if (!simplified) ctx.fillText('Kd', px, yPix(0.5) - 15);
    }
    // half line
    ctx.strokeStyle = dark ? 'rgba(154,146,136,0.35)' : 'rgba(138,132,124,0.4)';
    ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, yPix(0.5)); ctx.lineTo(x0 + w, yPix(0.5)); ctx.stroke();
    ctx.setLineDash([]);

    // curve
    ctx.beginPath();
    for (let i = 0; i <= w; i++) {
      const logcc = CC_MIN_LOG + (CC_MAX_LOG - CC_MIN_LOG) * (i / w);
      const cc = Math.pow(10, logcc);
      const W = cc * Math.exp(-dEps);
      const p = W / (1 + W);
      const px = x0 + i, py = yPix(p);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = accent; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.stroke();

    // axes
    ctx.strokeStyle = axisCol; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + h); ctx.lineTo(x0 + w, y0 + h); ctx.stroke();

    // operating point — the chamber's current setting, marked on the curve
    const opx = xPix(Math.log10(cc0)), opy = yPix(pPredicted());
    ctx.beginPath(); ctx.arc(opx, opy, 9, 0, 7);
    ctx.fillStyle = dark ? 'rgba(61,154,120,0.22)' : 'rgba(45,122,94,0.18)'; ctx.fill();
    ctx.beginPath(); ctx.arc(opx, opy, 5, 0, 7);
    ctx.fillStyle = accent; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = dark ? '#16110f' : '#fffdfa'; ctx.stroke();

    // label tying the dot back to the chamber
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = accent;
    const opLabel = 'your setting';
    const olw = ctx.measureText(opLabel).width;
    let olx = opx + 12, oly = opy - 9;
    if (olx + olw > x0 + w) olx = opx - 12 - olw;   // flip left near the right edge
    if (oly < y0 + 10) oly = opy + 18;              // drop below the dot near the top
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(opLabel, olx, oly);
  }

  // ===================================================================
  //  CONTROLS
  // ===================================================================
  const concSlider = $('concSlider');
  const energySlider = $('energySlider');
  const zEqLine = $('zEqLine');

  // theme-aware factor colors (match the CSS custom props)
  function factorColors() {
    return isDark()
      ? { ref: '#9a9288', conc: '#e0664f', energy: '#3d9a78' }
      : { ref: '#8a847c', conc: '#c0392b', energy: '#2d7a5e' };
  }

  function renderEqLine() {
    if (!zEqLine) return;
    const col = factorColors();
    const Wc = cc0, We = Math.exp(-dEps), Z = 1 + Wc * We;
    // line 1 shows the colored variable symbols (verbatim from the cards),
    // line 2 plugs in the colored values — so each box maps onto its term in Z
    const tex =
      '\\begin{aligned}' +
      'Z &= \\textcolor{' + col.ref + '}{1} + ' +
        '\\textcolor{' + col.conc + '}{\\tfrac{c}{c_0}}\\cdot' +
        '\\textcolor{' + col.energy + '}{e^{-\\Delta\\varepsilon/k_BT}} \\\\[3pt]' +
      '&= \\textcolor{' + col.ref + '}{1} + ' +
        '\\textcolor{' + col.conc + '}{' + fmtTex(Wc) + '}\\cdot' +
        '\\textcolor{' + col.energy + '}{' + fmtTex(We) + '} = ' + fmtTex(Z) +
      '\\end{aligned}';
    renderTex(zEqLine, tex, true);
  }

  function sampleSnapshot() {
    samples = totalBound = 0;
    shuffleReceptors();
    updateReadout();
    drawChamber();
  }

  function applyAll(concentration, preset = null) {
    cc0 = concentration;
    // The simplified control increases favorability from left to right.
    dEps = Number(energySlider.value) * (simplified ? -1 : 1);
    // Keep the exact preset in the model even between slider ticks.
    concSlider.value = sliderFromCC(cc0);
    if (simplified) {
      for (const slider of [concSlider, energySlider]) {
        const fraction = (slider.valueAsNumber - Number(slider.min)) / (slider.max - slider.min);
        slider.setAttribute('aria-valuetext', Math.round(fraction * 100) + '% along the scale');
      }
    } else {
      $('concTermVal').textContent = fmtTxt(cc0);
      $('energyTermVal').textContent = fmtTxt(Math.exp(-dEps));
      $('energyValue').textContent = (dEps > 0 ? '+' : '') + dEps + ' kBT';
      $('kdReadout').textContent = 'Kd / c₀ = ' + fmtTxt(Math.exp(dEps));
      concSlider.setAttribute('aria-valuetext', fmtTxt(cc0) + ' times reference');
      energySlider.setAttribute('aria-valuetext', $('energyValue').textContent);
    }
    presets.forEach(btn => {
      btn.classList.toggle('active', btn === preset);
      btn.setAttribute('aria-pressed', String(btn === preset));
    });
    renderEqLine();
    updateLedger();
    drawCurve();
    initLigands();
    sampleSnapshot();
  }

  // pulse the matching factor card so the equation<->knob link is obvious
  let pulseT = {};
  function pulse(card) {
    if (!card) return;
    card.classList.add('pulse');
    clearTimeout(pulseT[card.id]);
    pulseT[card.id] = setTimeout(() => card.classList.remove('pulse'), 260);
  }

  const presets = document.querySelectorAll('#presets button');
  concSlider.addEventListener('input', () => {
    applyAll(ccFromSlider(Number(concSlider.value)));
    pulse($('cardConc'));
  });
  energySlider.addEventListener('input', () => {
    applyAll(cc0);
    pulse($('cardEnergy'));
  });
  concSlider.addEventListener('change', cascade);
  energySlider.addEventListener('change', cascade);
  chamber.style.cursor = 'pointer';
  chamber.addEventListener('click', sampleSnapshot);
  presets.forEach(btn => btn.addEventListener('click', () => {
    applyAll(Number(btn.dataset.ratio) * Math.exp(dEps), btn);
    cascade();
  }));

  function setPopulation(count) {
    N = count;
    if (populationSelect) populationSelect.value = String(N);
    $('population').textContent = N + (N === 1 ? ' receptor' : ' receptors');
    initProteins();
  }
  if (populationSelect) populationSelect.addEventListener('change', () => {
    setPopulation(Number(populationSelect.value));
    sampleSnapshot();
  });

  // --- chamber utility buttons + throughline cascade ---
  const chamberPanel = chamber.closest('.panel');
  const curvePanel = curve.closest('.curve-panel') || curve.closest('.panel');
  const flowStrip = $('flowStrip');
  // flash each stage in turn so the eye follows drag → Z → p → chamber → curve
  function cascade() {
    const seq = [zEqLine, flowStrip, chamberPanel, curvePanel];
    seq.forEach((el, i) => {
      if (!el) return;
      setTimeout(() => {
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 320);
      }, 80 + i * 110);
    });
  }
  let paused = false;
  const btnPause = $('btnPause');
  function setPauseUI() {
    if (!btnPause) return;
    btnPause.innerHTML = paused ? '▶ Play' : '⏸ Pause';
    btnPause.classList.toggle('pressed', paused);
    btnPause.setAttribute('aria-pressed', paused ? 'true' : 'false');
  }
  if (btnPause) btnPause.addEventListener('click', () => {
    paused = !paused;
    if (paused) stopSim(); else startSim();
    setPauseUI();
  });
  $('btnShuffle').addEventListener('click', sampleSnapshot);
  function resetModel() {
    setPopulation(16);
    energySlider.value = 0;
    applyAll(1, presets[1]);
  }
  $('btnReset').addEventListener('click', () => {
    resetModel();
    if (paused) { paused = false; startSim(); setPauseUI(); }
    cascade();
  });

  // ===================================================================
  //  RESIZE + THEME + LOOP
  // ===================================================================
  let resizeT = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { sizeChamber(); sizeCurve(); drawCurve(); drawChamber(); }, 150);
  });
  window.addEventListener('themeChanged', () => { renderEqLine(); drawCurve(); drawChamber(); });

  let simTimer = null;
  function simStep() {
    const t = performance.now();
    updateLigands();
    stepBinding(t);
    drawChamber();
  }
  function startSim() {
    if (simTimer) clearInterval(simTimer);
    simTimer = setInterval(simStep, 33);   // ~30fps, smooth enough for diffusion
  }
  function stopSim() { if (simTimer) { clearInterval(simTimer); simTimer = null; } }

  function boot() {
    renderStaticMath();
    sizeChamber();
    sizeCurve();
    resetModel();
    startSim();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
