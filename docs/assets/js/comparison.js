(function () {
  'use strict';
  const data = window.DAD_DATA;
  const wording = document.querySelector('.design-question');
  function answer() {
    const p = data.hero.examples.defect.p_defect;
    const yes = wording.querySelector(':checked').value === 'presence' ? p : 1 - p;
    document.getElementById('design-answer').textContent = (100 * yes).toFixed(1) + '%';
  }
  wording.addEventListener('change', answer);
  answer();

  const sets = window.DAD_POLARITY;
  const picker = document.getElementById('polarity-set');
  const clouds = document.getElementById('clouds');
  const info = document.getElementById('point-info');
  const hint = 'Hover over a point, tap a plot or use the arrow keys to inspect the two answers.';
  for (const name of Object.keys(sets.DecisionAD)) picker.add(new Option(name, name));

  function plot(name) {
    const row = data.tables.decision.rows.find(r => r.method === name);
    const panel = document.createElement('div');
    panel.className = 'cloud';
    panel.innerHTML = `
      <b></b>
      <div class="plane" role="slider" tabindex="0" aria-valuemin="1" aria-describedby="point-info">
        <canvas aria-hidden="true"></canvas>
        <i class="locator" hidden></i>
        <span class="north">1</span><span class="origin">0</span><span class="east">1</span>
      </div>
      <span class="gap">Mean gap <strong></strong></span>
      <small>Paper average: <span></span></small>`;
    const title = name === 'DecisionAD' ? 'DecisionAD (Ours)' : name;
    panel.querySelector('b').textContent = title;
    panel.querySelector('small span').textContent = row.values[1][0];
    clouds.append(panel);
    const plane = panel.querySelector('.plane');
    const canvas = panel.querySelector('canvas');
    const target = panel.querySelector('.locator');
    let points, index;

    function draw() {
      const side = plane.clientWidth;
      if (!side) return;
      const scale = window.devicePixelRatio || 1;
      canvas.width = canvas.height = Math.round(side * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      const style = getComputedStyle(plane);
      const colors = ['--normal-dot', '--defect-dot'].map(key => style.getPropertyValue(key).trim());
      ctx.globalAlpha = 0.36;
      const r = Math.max(1.25, side / 105);
      // Preserve the shuffled drawing order so neither class always covers the other.
      for (const [x, y, label] of points) {
        ctx.fillStyle = colors[label];
        ctx.beginPath();
        if (label) ctx.rect(x * side - r, (1 - y) * side - r, 2 * r, 2 * r);
        else ctx.arc(x * side, (1 - y) * side, r, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    function inspect(i, show = true) {
      index = i;
      const [x, y, label, dataset] = sorted[i];
      const text = `${dataset} · ${label ? 'Defect' : 'Normal'} · P(yes | presence) ${x.toFixed(3)} · P(yes | absence) ${(1 - y).toFixed(3)} · Gap ${Math.abs(x - y).toFixed(3)}`;
      plane.setAttribute('aria-valuenow', i + 1);
      plane.setAttribute('aria-valuetext', text);
      if (!show) return;
      clouds.querySelectorAll('.locator').forEach(el => { el.hidden = true; });
      target.style.left = x * 100 + '%';
      target.style.top = (1 - y) * 100 + '%';
      target.hidden = false;
      info.textContent = name + ' · ' + text;
    }
    function nearest(event) {
      const rect = plane.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = 1 - (event.clientY - rect.top) / rect.height;
      let best = Infinity, match = 0;
      for (let i = 0; i < sorted.length; i++) {
        const d = (x - sorted[i][0]) ** 2 + (y - sorted[i][1]) ** 2;
        if (d < best) { best = d; match = i; }
      }
      if (match !== index || target.hidden) inspect(match);
    }
    plane.addEventListener('pointermove', nearest);
    plane.addEventListener('pointerdown', nearest);
    plane.addEventListener('focus', () => inspect(index));
    plane.addEventListener('keydown', event => {
      const moves = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -index, End: sorted.length, PageDown: -100, PageUp: 100 };
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      inspect(Math.max(0, Math.min(sorted.length - 1, index + moves[event.key])));
    });

    let sorted;
    function filter(label) {
      points = [];
      for (const [dataset, rows] of Object.entries(sets[name])) {
        if (picker.value && dataset !== picker.value) continue;
        for (const point of rows) {
          if (label === 'all' || point[2] === Number(label)) points.push([...point, dataset]);
        }
      }
      const gap = points.reduce((sum, [x, y]) => sum + Math.abs(x - y), 0) / points.length;
      panel.querySelector('.gap strong').textContent = gap.toFixed(3);
      sorted = points.slice().sort((a, b) => a[0] - b[0]);
      plane.setAttribute('aria-valuemax', points.length);
      plane.setAttribute('aria-label', `${title}, ${points.length} images, ordered by presence probability`);
      target.hidden = true;
      inspect(Math.floor(points.length / 2), false);
      draw();
    }
    return { draw, filter };
  }

  const plots = Object.keys(sets).map(plot);
  function update() {
    const label = document.querySelector('input[name="plot-class"]:checked').value;
    plots.forEach(p => p.filter(label));
    info.textContent = hint;
  }
  function redraw() { plots.forEach(p => p.draw()); }
  document.querySelector('.plot-filters').addEventListener('change', update);
  update();
  new ResizeObserver(redraw).observe(clouds);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
