/* DecisionAD project page. Links are set in config.js, numbers come from data.js (generated from the paper tables). */
(function () {
  "use strict";
  var D = window.DAD_DATA, LINKS = window.DAD_LINKS || {};
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  var svgEl = function (tag, attrs) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };

  /* ---------------------------------------------------------------- links, theme, citation */
  document.querySelectorAll("[data-link]").forEach(function (a) {
    var url = LINKS[a.dataset.link];
    if (url) {
      a.href = url; a.target = "_blank"; a.rel = "noopener";
    } else {
      a.removeAttribute("href"); a.setAttribute("role", "link"); a.setAttribute("aria-disabled", "true");
      a.querySelector("small").textContent = "available soon";
    }
  });
  if (LINKS.arxivId) { $("bib-id").textContent = LINKS.arxivId; $("bib-id").classList.remove("todo"); }

  $("theme").addEventListener("click", function () {
    var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("dad-theme", next); } catch (e) {}
  });

  $("copy").addEventListener("click", function () {
    var btn = this, text = $("bibtex").textContent;
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy BibTeX"; }, 1600); };
    var select = function () {                     // fallback: select the entry and copy it the old way
      var r = document.createRange(); r.selectNodeContents($("bibtex"));
      var s = getSelection(); s.removeAllRanges(); s.addRange(r);
      try { if (document.execCommand("copy")) done(); } catch (e) {}
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, select);
    else select();
  });

  $("zoom-open").addEventListener("click", function () { $("zoom").showModal(); });
  $("zoom").addEventListener("click", function (e) { if (e.target === this) this.close(); });

  /* ---------------------------------------------------------------- reveal sliders */
  function reveal(root) {
    var input = root.querySelector('input[type="range"]');
    var set = function () { root.style.setProperty("--pos", input.value + "%"); };
    input.addEventListener("input", set); set();
  }
  reveal($("hero-reveal"));
  reveal($("map-reveal"));

  /* ---------------------------------------------------------------- the example: one image, two questions */
  var H = D.hero;
  $("zramp").style.background = "linear-gradient(90deg," + H.ramp.join(",") + ")";
  $("q-presence").textContent = H.question_presence;
  $("q-absence").textContent = H.question_absence;
  if (window.katex) document.querySelectorAll("[data-tex]").forEach(function (n) {
    n.innerHTML = window.katex.renderToString(n.getAttribute("data-tex"), { throwOnError: false });
  });
  var f2 = function (v) { return v.toFixed(2).replace("-", "−"); };
  function answer() {
    var sample = document.querySelector('input[name="sample"]:checked').value;
    var pi = Number(document.querySelector('input[name="polarity"]:checked').value);
    var e = H.examples[sample], p = e.p_defect, yes = pi > 0 ? p : 1 - p;
    $("hero-photo").src = "assets/img/hero/" + sample + ".webp";
    $("hero-photo").alt = sample === "defect" ? "Photo of a hazelnut with a crack" : "Photo of a hazelnut without a defect";
    $("hero-map").src = "assets/img/hero/" + sample + "-z.png";
    var percent = function (v) { return (v * 100).toFixed(1) + "%"; };
    $("p-yes").textContent = $("bar-yes").style.width = percent(yes);
    $("p-no").textContent = $("bar-no").style.width = percent(1 - yes);
    $("p-defect").textContent = percent(p);
    if (window.katex) {
      var tex = function (s) { return window.katex.renderToString(s, { throwOnError: false }); };
      var n2 = function (v) { return v.toFixed(2); };
      var sum = n2(e.z_L) + (e.z_s < 0 ? " - " + n2(-e.z_s) : " + " + n2(e.z_s));
      $("calc").innerHTML = tex("u = (z_L + z_s)/\\sqrt{2}") + " " + tex("{} = (" + sum + ")/\\sqrt{2} = " + n2(e.u)) + "<br>" +
        tex("P(\\text{yes}) = \\Phi\\big(\\pi\\,(u - \\tau)\\big)") + " with " + tex("\\pi = " + (pi > 0 ? "+1" : "-1")) +
        " and " + tex("\\tau = \\Phi^{-1}(0.95)");
    } else {
      $("v-zl").textContent = f2(e.z_L); $("v-zs").textContent = f2(e.z_s); $("v-u").textContent = f2(e.u);
      $("v-pi").textContent = pi > 0 ? "+1" : "\u22121";
    }
  }
  document.querySelectorAll('input[name="sample"], input[name="polarity"]').forEach(function (i) { i.addEventListener("change", answer); });
  answer();

  /* ---------------------------------------------------------------- tables */
  var DASH = "–";
  function valueCell(v, extraClass) {
    var td = el("td", extraClass || "");
    if (!v[0]) { td.textContent = DASH; td.classList.add("none"); return td; }
    if (v[1]) {
      td.appendChild(el("span", v[1], v[0]));
      td.setAttribute("aria-label", v[0] + (v[1] === "best" ? ", best" : ", second best"));
      if (v[1] === "best") td.classList.add("is-best");
    } else td.textContent = v[0];
    return td;
  }
  var UP = "↑ Higher", DOWN = "↓ Lower";
  function headRow(cells) {                                          // a cell is a text or [text, class, better direction]
    var tr = el("tr");
    cells.forEach(function (c) {
      var th = typeof c === "string" ? el("th", "", c) : el("th", c[1], c[0]);
      th.scope = "col";
      if (c[2] === UP || c[2] === DOWN) th.appendChild(el("span", "goal", c[2]));
      tr.appendChild(th);
    });
    return tr;
  }
  function radios(seg, name, items, change) {                        // items are [value, text], the first one is checked
    items.forEach(function (item, k) {
      var label = el("label"), input = el("input");
      input.type = "radio"; input.name = name; input.value = item[0]; input.checked = k === 0;
      label.appendChild(input); label.appendChild(document.createTextNode(item[1]));
      seg.appendChild(label);
      input.addEventListener("change", function () { change(item[0]); });
    });
  }
  function picker(table, cls, legend, name, items, change) {         // radio group above a table
    var box = el("div", "controls " + cls), set = el("fieldset"), seg = el("div", "seg"), wrap = table.parentNode;
    set.appendChild(el("legend", "visually-hidden", legend)); set.appendChild(seg); box.appendChild(set);
    wrap.parentNode.insertBefore(box, wrap);
    radios(seg, name, items, change);
  }
  function metricPicker(table, names) {                              // small screens show one metric column, see results.css
    table.dataset.metric = 0;
    picker(table, "metric-pick", "Metric", table.id + "-metric", names.map(function (n, i) { return [i, n]; }),
      function (i) { table.dataset.metric = i; });
  }
  function groupRow(kind, span) {
    var tr = el("tr", "group"), td = el("td", "", kind);
    td.colSpan = span; tr.appendChild(td);
    return tr;
  }
  function body(rows, span, make) {
    var tb = el("tbody"), last = null;
    rows.forEach(function (r) {
      if (r.kind !== last && r.kind !== "DecisionAD") tb.appendChild(groupRow(r.kind, span));
      last = r.kind;
      var ours = r.kind === "DecisionAD", tr = el("tr", ours ? "ours" : "");
      tr.dataset.method = r.method;
      tr.appendChild(el("td", "", r.method + (ours ? " (Ours)" : "")));
      make(r, tr); tb.appendChild(tr);
    });
    return tb;
  }
  // the industrial table and the chart mark the same method; the chart sets markPoint
  var markPoint = function () {};
  function markRow(name) {
    $("t-industrial").querySelectorAll("tr[data-method]").forEach(function (tr) { tr.classList.toggle("linked", tr.dataset.method === name); });
  }

  (function decision() {
    var T = D.tables.decision, table = $("t-decision"), thead = el("thead");
    thead.appendChild(headRow(["Model", ["Image AUC", "m m0", UP], ["Inconsistency", "m m1 barcell", DOWN], ["Images per second", "m m2", UP],
      ["Cost per 1k images", "m m3", DOWN], ["Evidence map", "m m4"]]));
    table.appendChild(thead);
    metricPicker(table, T.columns);
    var max = Math.max.apply(null, T.rows.map(function (r) { return Number(r.values[1][0]); }));
    table.appendChild(body(T.rows, 6, function (r, tr) {
      tr.appendChild(valueCell(r.values[0], "m m0"));
      var inc = valueCell(r.values[1], "m m1 barcell"), w = Number(r.values[1][0]) / max;
      if (w > 0) { var bar = el("span", "ibar"); bar.style.width = "calc(var(--ibar-max) * " + w.toFixed(3) + ")"; inc.insertBefore(bar, inc.firstChild); }
      tr.appendChild(inc);
      tr.appendChild(valueCell(r.values[2], "m m2"));
      var cost = r.values[3][0] ? ["$" + r.values[3][0], r.values[3][1]] : ["", ""];
      tr.appendChild(valueCell(cost, "m m3"));
      tr.appendChild(el("td", "m m4" + (r.values[4][0] ? "" : " none"), r.values[4][0] ? "Yes" : "No"));   // a check marks the best score
    }));
  })();

  (function industrial() {
    var T = D.tables.industrial, table = $("t-industrial"), columns = T.metrics.concat(["FPS"]);
    var order = [5, 0, 1, 2, 3, 4];                                   // Mean first
    radios($("ds-seg"), "dataset", order.map(function (d) { return [d, T.datasets[d] === "Mean" ? "Mean of five" : T.datasets[d]]; }), draw);
    metricPicker(table, columns);
    function draw(d) {
      table.textContent = "";
      var thead = el("thead");
      thead.appendChild(headRow(["Method", "Train"].concat(columns.map(function (c, i) { return [c, "m m" + i, UP]; }))));
      table.appendChild(thead);
      table.appendChild(body(T.rows, 7, function (r, tr) {
        tr.tabIndex = 0;
        tr.appendChild(el("td", r.kind === "Auxiliary-trained ZSAD" ? "" : "none", r.kind === "Auxiliary-trained ZSAD" ? "AD" : DASH));
        r.values[d].concat([r.fps]).forEach(function (v, i) { tr.appendChild(valueCell(v, "m m" + i)); });
      }));
    }
    function mark(e) {
      var tr = e.target.closest("tr[data-method]"), name = tr ? tr.dataset.method : null;
      markPoint(name); markRow(name);
    }
    function clear() { markPoint(null); markRow(null); }
    table.addEventListener("pointerover", mark); table.addEventListener("focusin", mark);
    table.addEventListener("pointerleave", clear); table.addEventListener("focusout", clear);
    draw(5);
  })();

  (function medical() {
    var T = D.tables.medical, table = $("t-medical");
    picker(table, "dataset-pick", "Dataset", "medical", T.datasets.map(function (n, d) { return [d, n]; }), draw);
    function draw(d) {
      table.textContent = "";
      var thead = el("thead"), pixel = T.metrics[d][1] === "PRO";
      thead.appendChild(headRow(["Method", [pixel ? "Pixel AUC" : "Image AUC", "", UP], [pixel ? "PRO" : "Image AP", "", UP]]));
      table.appendChild(thead);
      table.appendChild(body(T.rows, 3, function (r, tr) {
        r.values[d].forEach(function (v) { tr.appendChild(valueCell(v)); });
      }));
    }
    draw(0);
  })();

  /* ---------------------------------------------------------------- chart: image AUROC against throughput */
  (function chart() {
    var svg = $("plot"), tip = $("tip"), box = $("chart");
    var CLS = { "Auxiliary-trained ZSAD": "aux", "Training-free ZSAD": "free", "Decision model": "dec", "DecisionAD": "ours" };
    var pts = D.tables.industrial.rows.map(function (r) {
      return { name: r.method, kind: r.kind, cls: CLS[r.kind], x: Number(r.fps[0]), y: Number(r.values[5][0][0]) };
    });
    var best = {};
    pts.forEach(function (p) { if (!best[p.cls] || p.y > best[p.cls].y) best[p.cls] = p; });
    var LABEL = { ours: [0, -17, "middle"], dec: [12, -11, "start"], aux: [0, -13, "middle"], free: [11, 15, "start"] };
    var XT = [0.5, 1, 2, 5, 10, 20, 50], YT = [60, 70, 80, 90], X0 = 0.4, X1 = 50, Y0 = 58, Y1 = 91, placed = [];

    function shape(p, cx, cy) {
      var n;
      if (p.cls === "aux") n = svgEl("circle", { cx: cx, cy: cy, r: 6 });
      else if (p.cls === "free") n = svgEl("rect", { x: cx - 5.5, y: cy - 5.5, width: 11, height: 11, rx: 1.5 });
      else if (p.cls === "dec") n = svgEl("path", { d: "M" + cx + " " + (cy - 6.5) + "l6.5 6.5-6.5 6.5-6.5-6.5z" });
      else {
        var d = "", R = 12, r = 5.2;
        for (var i = 0; i < 10; i++) {
          var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R;
          d += (i ? "L" : "M") + (cx + q * Math.cos(a)).toFixed(2) + " " + (cy + q * Math.sin(a)).toFixed(2);
        }
        n = svgEl("path", { d: d + "z" });
      }
      n.setAttribute("class", "pt " + p.cls);
      n.setAttribute("tabindex", "0");
      n.setAttribute("role", "img");
      n.setAttribute("aria-label", p.name + ", " + p.kind + ", mean image AUROC " + p.y.toFixed(1) + ", " + p.x + " images per second");
      return n;
    }
    markPoint = function (name) {                                     // no tooltip: the chart keeps the mean, the table may show one dataset
      show(null);
      svg.classList.toggle("linking", !!name);
      placed.forEach(function (q) { q.node.classList.toggle("on", q.p.name === name); });
    };
    function show(p) {
      svg.classList.remove("linking");
      placed.forEach(function (q) { q.node.classList.toggle("on", q.p === p); });
      markRow(p ? p.name : null);
      if (!p) { tip.classList.remove("on"); return; }
      tip.textContent = "";
      tip.appendChild(el("b", "", p.name));
      if (p.kind !== p.name) tip.appendChild(el("span", "", p.kind));
      tip.appendChild(el("div", "", "Image AUROC " + p.y.toFixed(1)));
      tip.appendChild(el("div", "", p.x + " images per second"));
      var q = placed.filter(function (v) { return v.p === p; })[0], r = svg.getBoundingClientRect(), b = box.getBoundingClientRect();
      var left = r.left - b.left + q.cx, top = r.top - b.top + q.cy;
      tip.classList.add("on");
      var w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(4, Math.min(b.width - w - 4, left - w / 2)) + "px";
      tip.style.top = (top - h - 14 < 0 ? top + 16 : top - h - 14) + "px";
    }
    function draw() {
      var W = Math.max(280, svg.clientWidth || box.clientWidth - 24), small = W < 520;
      var Hh = Math.round(Math.max(270, Math.min(430, W * 0.5))), m = { l: 44, r: 16, t: 26, b: 42 };
      var sx = function (v) { return m.l + (Math.log10(v) - Math.log10(X0)) / (Math.log10(X1) - Math.log10(X0)) * (W - m.l - m.r); };
      var sy = function (v) { return Hh - m.b - (v - Y0) / (Y1 - Y0) * (Hh - m.t - m.b); };
      svg.textContent = ""; placed = [];
      svg.setAttribute("viewBox", "0 0 " + W + " " + Hh); svg.setAttribute("width", W); svg.setAttribute("height", Hh);
      var dec = pts.filter(function (p) { return p.cls === "dec"; });
      var bx0 = sx(Math.min.apply(null, dec.map(function (p) { return p.x; }))) - 16, bx1 = sx(Math.max.apply(null, dec.map(function (p) { return p.x; }))) + 16;
      var by0 = sy(Math.max.apply(null, dec.map(function (p) { return p.y; }))) - 16, by1 = sy(Math.min.apply(null, dec.map(function (p) { return p.y; }))) + 16;
      svg.appendChild(svgEl("rect", { class: "band", x: bx0, y: by0, width: bx1 - bx0, height: by1 - by0, rx: 6 }));
      YT.forEach(function (v) {
        svg.appendChild(svgEl("line", { class: "grid", x1: m.l, x2: W - m.r, y1: sy(v), y2: sy(v) }));
        var t = svgEl("text", { x: m.l - 8, y: sy(v) + 4, "text-anchor": "end" }); t.textContent = v; svg.appendChild(t);
      });
      svg.appendChild(svgEl("line", { class: "axis", x1: m.l, x2: W - m.r, y1: Hh - m.b, y2: Hh - m.b }));
      XT.forEach(function (v) {
        svg.appendChild(svgEl("line", { class: "axis", x1: sx(v), x2: sx(v), y1: Hh - m.b, y2: Hh - m.b + 4 }));
        var t = svgEl("text", { x: sx(v), y: Hh - m.b + 18, "text-anchor": "middle" }); t.textContent = v; svg.appendChild(t);
      });
      var xt = svgEl("text", { class: "axis-title", x: (m.l + W - m.r) / 2, y: Hh - 6, "text-anchor": "middle" });
      xt.textContent = "throughput (images per second, log scale)"; svg.appendChild(xt);
      var yt = svgEl("text", { class: "axis-title", x: m.l - 34, y: m.t - 12, "text-anchor": "start" });
      yt.textContent = small ? "image AUROC, mean of five (%)" : "image AUROC, mean of five datasets (%)"; svg.appendChild(yt);
      (small ? ["external API,", "sequential", "requests"] : ["external API,", "sequential requests"]).forEach(function (line, i) {
        var t = svgEl("text", { x: (bx0 + bx1) / 2, y: by1 + 16 + i * 14, "text-anchor": "middle" }); t.textContent = line; svg.appendChild(t);
      });
      var order = pts.slice().sort(function (a, b) { return (a.cls === "ours") - (b.cls === "ours"); });
      order.forEach(function (p) {
        var cx = sx(p.x), cy = sy(p.y);
        if (best[p.cls] === p && (!small || p.cls === "ours")) {
          var o = LABEL[p.cls], lx = cx + o[0], ly = cy + o[1];
          if (p.cls !== "ours") svg.appendChild(svgEl("line", { class: "leader", x1: cx, y1: cy, x2: lx - (o[2] === "start" ? 3 : 0), y2: ly + (o[1] < 0 ? 3 : -11) }));
          var t = svgEl("text", { class: "lab " + p.cls, x: lx, y: ly, "text-anchor": o[2] });
          t.textContent = p.name; svg.appendChild(t);
        }
      });
      order.forEach(function (p) {
        var cx = sx(p.x), cy = sy(p.y), node = shape(p, cx, cy);
        node.addEventListener("focus", function () { show(p); });
        node.addEventListener("blur", function () { show(null); });
        svg.appendChild(node); placed.push({ p: p, cx: cx, cy: cy, node: node });
      });
    }
    svg.addEventListener("pointermove", function (e) {
      var r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, near = null, dist = 30;
      placed.forEach(function (q) { var d = Math.hypot(q.cx - x, q.cy - y); if (d < dist) { dist = d; near = q.p; } });
      show(near);
    });
    svg.addEventListener("pointerleave", function () { show(null); });
    draw();
    if (window.ResizeObserver) {
      var last = svg.clientWidth;
      new ResizeObserver(function () { if (Math.abs(svg.clientWidth - last) > 1) { last = svg.clientWidth; show(null); draw(); } }).observe(box);
    } else window.addEventListener("resize", draw);
  })();

  /* ---------------------------------------------------------------- evidence map viewer */
  (function viewer() {
    var G = D.gallery, thumbs = $("thumbs"), methods = $("methods"), state = { s: G.samples[0], m: G.methods[0] };
    var src = function (s, name, ext) { return "assets/img/maps/" + s.key + "-" + name + "." + (ext || "webp"); };
    var describe = function (s) { return s.dataset + (s.note ? ", " + s.note : ""); };
    var panel = $("comparison"), expand = $("expand");
    function toggle(open) {
      panel.hidden = !open;
      expand.setAttribute("aria-expanded", String(open));
      expand.textContent = open ? "Hide comparison" : "Compare methods";
      G.samples.forEach(function (s, i) {
        thumbs.children[i].setAttribute("aria-pressed", String(open && state.s === s));
      });
    }
    function preview() {
      var layer = document.querySelector('input[name="preview"]:checked').value;
      G.samples.forEach(function (s, i) { thumbs.children[i].querySelector("img").src = src(s, layer); });
    }
    G.samples.forEach(function (s) {
      s.note = /^\d+$/.test(s.category) ? "category " + s.category : s.category;
      var button = el("button"), img = el("img");
      button.type = "button";
      button.setAttribute("aria-controls", "comparison");
      button.setAttribute("aria-label", "Compare methods on " + describe(s));
      img.alt = ""; img.loading = "lazy"; img.width = 320; img.height = 320;
      button.append(img, s.dataset);
      thumbs.appendChild(button);
      button.addEventListener("click", function () {
        state.s = s; update(true); toggle(true);
      });
    });
    document.querySelectorAll('input[name="preview"]').forEach(function (input) { input.addEventListener("change", preview); });
    expand.addEventListener("click", function () { toggle(panel.hidden); });
    preview(); toggle(false);
    G.methods.forEach(function (m, k) {
      var label = el("label", m.key === "ours" ? "ours" : ""), input = el("input"), img = el("img");
      input.type = "radio"; input.name = "method"; input.checked = k === 0;
      img.alt = ""; img.loading = "lazy"; img.width = 320; img.height = 320; img.dataset.method = m.key;
      label.appendChild(input); label.appendChild(img); label.appendChild(el("span", "", m.name));
      methods.appendChild(label);
      input.addEventListener("change", function () { state.m = m; update(false); });
    });
    function update(sampleChanged) {
      var s = state.s, m = state.m;
      if (sampleChanged) {
        methods.querySelectorAll("img").forEach(function (img) { img.src = src(s, img.dataset.method); });
        $("map-image").src = src(s, "image"); $("map-gt").src = src(s, "gt", "png");
        $("map-image").alt = "Test image from " + describe(s);
      }
      $("map-heat").src = src(s, m.key);
      $("map-heat").alt = "Anomaly map of " + m.name + " over the same image";
      $("map-tag").textContent = m.name;
      var meta = $("map-meta"); meta.textContent = "";
      meta.appendChild(el("b", "", s.dataset));
      meta.appendChild(document.createTextNode((s.note ? ", " + s.note : "") + ". Map of " + m.name + "."));
    }
    $("gt-toggle").addEventListener("change", function () { $("map-gt").hidden = !this.checked; });
    update(true);
  })();
})();
