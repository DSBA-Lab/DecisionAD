/* Interactive overview. The diagram is drawn here and first shown complete. It is played step by step once, when it first comes into view, and on request: the
   image and the question enter on the left, and every module appears when its inputs arrive. Coordinates are in the 1280 x 444 view box of the diagram. */
(function () {
  "use strict";
  var root = document.getElementById("flow"), W = window.DAD_DRAW;
  if (!root || !W) return;
  var S = W.S, E = W.E, T = W.T, F = window.DAD_FLOW, HERO = window.DAD_DATA.hero, ex = HERO.examples.defect;
  var svg = document.getElementById("flow-svg"), scroller = document.getElementById("flow-scroll"),
      stepsEl = document.getElementById("flow-steps"), fill = document.getElementById("flow-fill"),
      playBtn = document.getElementById("flow-play"), detail = document.getElementById("flow-detail");
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var C = { q: "var(--r-q)", enc: "var(--r-enc)", a: "var(--r-1)", r: "var(--r-2)", ref: "var(--r-3)", fz: "var(--r-4)", pool: "var(--r-5)", ans: "var(--r-6)" };

  var STEPS = [
    { key: "input", badge: "x", color: C.q, chip: "Input", title: "An image and a yes/no question", focus: 110, dur: 3000,
      gist: "The interface of a decision model.",
      text: ["The input is an image and a yes/no question that asks whether a defect is present or absent.",
             "The output is a probability of the answer yes, together with an evidence map."],
      tex: ["P(\\text{yes}\\mid Q^{+},x)=P(\\text{defect}\\mid x)"] },
    { key: "polarity", badge: "Q", color: C.q, chip: "Question", title: "Question polarity", focus: 320, dur: 3600,
      gist: "The parser reads only its sign.",
      text: ["A rule-based parser reads the polarity of the question without an LLM. The base sign b is +1 for a defect cue such as “defect” and −1 for a quality cue such as “intact”, and n is the number of negators such as “not” or “without”.",
             "The sign enters only the final answer. The question itself is not fed to the text encoder, which does not handle negation."],
      tex: ["\\pi=b\\,(-1)^{n}"] },
    { key: "encoder", badge: "*", color: C.enc, chip: "Encoder", title: "Frozen encoder and a single pass", focus: 320, dur: 3200,
      gist: "Nothing is trained.",
      text: ["The vision encoder is C-RADIOv4-SO400M with two of its heads. The SigLIP2 head yields a summary vector v, and the SAM3 head yields patch features f for segmentation.",
             "A single pass yields the intermediate tokens and attention weights of each layer, together with f and v. The SigLIP2 text encoder receives only the fixed prompt pair, which contains no product name."],
      tex: ["x\\;\\mapsto\\;h^{(\\ell)},\\ \\alpha^{(\\ell)},\\ f,\\ v"] },
    { key: "answer", badge: "1", color: C.a, chip: "Answer score", title: "Answer score and answer attribution", focus: 540, dur: 4200,
      gist: "Where is the answer sensitive?",
      text: ["The answer score measures which side of the prompt pair the summary vector v is closer to.",
             "The score is differentiated with respect to the output tokens of one middle layer, and the log of the gradient norm is the answer attribution. A large value means that the answer score is sensitive to that patch."],
      tex: ["s(x)=\\cos(v,t_{\\mathrm a})-\\cos(v,t_{\\mathrm n})", "A_i=\\log\\big\\|\\partial s/\\partial h^{(\\ell_A)}_i\\big\\|_2"] },
    { key: "rarity", badge: "2", color: C.r, chip: "Self-rarity", title: "Self-rarity", focus: 540, dur: 3200,
      gist: "A defect has no look-alike.",
      text: ["The surface and texture of a normal product repeat within an image, whereas a defect rarely has a similar region in the same image.",
             "Self-rarity measures this with two statistics per patch, feature rarity and attention locality. It is computed without text and complements answer attribution."],
      tex: ["\\kappa^{(\\ell)}_i=\\frac{1}{K}\\sum_{j\\in\\mathrm{NN}_K(i)}\\big(1-\\cos(\\hat h^{(\\ell)}_i,\\hat h^{(\\ell)}_j)\\big)"] },
    { key: "reference", badge: "3", color: C.ref, chip: "Reference", title: "Natural-image reference", focus: 690, dur: 3200,
      gist: "One scale from ordinary photos.",
      text: ["Adding different kinds of evidence requires a common scale. Every quantity is standardized on a set of unlabeled natural images.",
             "The statistics are computed once and used unchanged for every dataset. The images need neither be normal nor come from the target domain."],
      tex: ["z(q)=(q-\\mu_q)/\\sigma_q"] },
    { key: "refine", badge: "4", color: C.fz, chip: "Refinement", title: "Evidence fusion and affinity refinement", focus: 850, dur: 4200,
      gist: "Share evidence within a region.",
      text: ["The two standardized maps are added with equal weights. Because both share a scale, they need no fusion weight.",
             "Patches with similar SAM3-head features f then share their values, so the values spread evenly within each region."],
      tex: ["Z=(z_A+z_R)/\\sqrt{2}", "\\tilde Z_i=\\sum_{j\\in\\mathcal K_i}\\beta_{ij}Z_j"] },
    { key: "pooling", badge: "5", color: C.pool, chip: "Pooling", title: "Multi-scale window pooling", focus: 1010, dur: 3200,
      gist: "Pool any size.",
      text: ["Defect sizes are unknown, so square windows of several sizes slide over the map. The maximum window mean of each size is standardized on natural images, and the results are averaged.",
             "Small windows respond to small defects and large windows to extended defects."],
      tex: ["z_L=\\frac{1}{|\\mathcal W|}\\sum_{w\\in\\mathcal W}z^{\\max}_w"] },
    { key: "probability", badge: "6", color: C.ans, chip: "Probability", title: "Answer probability", focus: 1040, dur: 3800,
      gist: "π decides which side is “yes”.",
      text: ["The answer statistic combines the pooled evidence and the answer score. Φ is the standard normal CDF, and about 5% of natural images receive a probability above 0.5 for a presence question.",
             "For a presence and an absence question about the same image, the two probabilities sum to one."],
      tex: ["u=(z_L+z_s)/\\sqrt{2}=(" + ex.z_L.toFixed(2) + "+" + ex.z_s.toFixed(2) + ")/\\sqrt{2}=" + ex.u.toFixed(2),
            "P(\\text{yes})=\\Phi\\big(\\pi\\,(u-\\tau)\\big),\\quad \\tau=\\Phi^{-1}(0.95)"] },
    { key: "output", badge: "M", color: C.ans, chip: "Output", title: "Answer and evidence map", focus: 1180, dur: 3600,
      gist: "Answer and evidence come from the same computation.",
      text: ["The outputs are the probability of the answer yes and the evidence map, which is the refined map upsampled to the input size.",
             "The strongest region of the map raises the probability of the answer yes."],
      tex: [] }
  ];
  var LAST = STEPS.length - 1;

  /* ------------------------------------------------------------ the diagram */
  var items = [];                                     // everything that appears at a step: nodes, labels and edges
  var gBands = S("g", { "class": "fb" }, svg), gEdges = S("g", {}, svg), gNodes = S("g", {}, svg), gPackets = S("g", { "class": "fp" }, svg);

  function node(step, t, color, hit, build) {
    var g = S("g", { "class": "fn is-done" }, gNodes), o = { el: g, s: step, t: t };
    g.style.setProperty("--c", color);
    build(g, o);
    if (hit) {
      S("rect", { x: hit[0], y: hit[1], width: hit[2], height: hit[3], rx: 8, "class": "hit" }, g);
      g.classList.add("can"); g.setAttribute("tabindex", "0"); g.setAttribute("role", "button"); g.setAttribute("aria-label", STEPS[step].title);
      g.addEventListener("click", function () { stop(); pick(step); });
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stop(); pick(step); } });
    }
    items.push(o);
    return o;
  }
  function poly(pts, r) {                             // polyline with rounded corners
    var d = "M" + pts[0][0] + " " + pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i], a = pts[i - 1], b = pts[i + 1];
      if (!b) { d += "L" + p[0] + " " + p[1]; break; }
      var l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1]), rr = Math.min(r, l1 / 2, l2 / 2);
      d += "L" + (p[0] - (p[0] - a[0]) / l1 * rr) + " " + (p[1] - (p[1] - a[1]) / l1 * rr) +
           "Q" + p[0] + " " + p[1] + " " + (p[0] + (b[0] - p[0]) / l2 * rr) + " " + (p[1] + (b[1] - p[1]) / l2 * rr);
    }
    return d;
  }
  function edge(step, t, color, pts, opt) {
    opt = opt || {};
    var g = S("g", { "class": "fe is-done" + (opt.kind ? " k-" + opt.kind : "") }, gEdges);
    g.style.setProperty("--c", color);
    var n = pts.length, tip = pts[n - 1], prev = pts[n - 2], a = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
    var line = pts.slice();
    if (!opt.plain) line[n - 1] = [tip[0] - 5 * Math.cos(a), tip[1] - 5 * Math.sin(a)];
    var path = S("path", { d: poly(line, 7), "class": "ln" }, g);
    if (!opt.plain) S("path", { "class": "hd", d: "M" + tip[0] + " " + tip[1] + "L" + (tip[0] - 9 * Math.cos(a - 0.4)) + " " + (tip[1] - 9 * Math.sin(a - 0.4)) +
      "L" + (tip[0] - 9 * Math.cos(a + 0.4)) + " " + (tip[1] - 9 * Math.sin(a + 0.4)) + "Z" }, g);
    var o = { el: g, s: step, t: t, path: path, len: path.getTotalLength(), packet: opt.packet, dashed: !!opt.kind };
    items.push(o);
    return o;
  }
  function box(g, x, y, w, h, cls) { return S("rect", { x: x, y: y, width: w, height: h, rx: 8, "class": "box" + (cls ? " " + cls : "") }, g); }
  function badge(g, x, y, label) {
    S("circle", { cx: x, cy: y, r: 10, "class": "bd" }, g);
    T(g, x, y + 4.4, label, "bdt", "middle");
  }
  function thumb(g, x, y, src) { S("rect", { x: x, y: y, width: 82, height: 82, "class": "ghost" }, g); W.pic(g, src, x, y, 82, "box"); }

  // lanes
  S("rect", { x: 470, y: 98, width: 802, height: 80, rx: 12, "class": "lane decision" }, gBands);
  S("rect", { x: 470, y: 218, width: 802, height: 214, rx: 12, "class": "lane evidence" }, gBands);
  T(gBands, 722, 113, "decision path", "lanet decision");
  T(gBands, 722, 236, "evidence path", "lanet evidence");

  // 0  input
  var qLines = ["Does this industrial", "inspection image contain a", "visible defect or anomaly?"], qText = [];
  var bubble = node(0, 0, C.q, [12, 16, 200, 102], function (g) {
    S("path", { d: "M24 16H200a12 12 0 0 1 12 12V88a12 12 0 0 1-12 12H80L48 118 56 100H24a12 12 0 0 1-12-12V28a12 12 0 0 1 12-12Z", "class": "box bubble" }, g);
    qLines.forEach(function (line, k) { qText.push(T(g, 28, 44 + k * 19, line, "say")); });
    badge(g, 14, 18, "Q");
  });
  bubble.enter = function (animate) {
    if (!animate) { qText.forEach(function (t, k) { t.textContent = qLines[k]; }); return; }
    var total = qLines.join("").length, t0 = null;
    qText.forEach(function (t) { t.textContent = ""; });
    var tick = function (now) {
      if (!bubble.el.classList.contains("is-on")) return;
      t0 = t0 || now;
      var shown = Math.min(total, Math.floor((now - t0) / 16)), left = shown;
      qText.forEach(function (t, k) { t.textContent = qLines[k].slice(0, Math.max(0, left)); left -= qLines[k].length; });
      if (shown < total) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  node(0, 0, C.q, [48, 250, 128, 150], function (g) {
    W.pic(g, "x.webp", 48, 250, 128, "box");
    T(g, 112, 397, [["x", "m"]], "sym", "middle");
  });

  // 1  question polarity
  edge(1, 0, C.q, [[212, 40], [250, 40]], { packet: "q" });
  node(1, 450, C.q, [250, 24, 120, 32], function (g) { box(g, 250, 24, 120, 32); T(g, 310, 45, "question parser", "say", "middle"); });
  edge(1, 700, C.q, [[370, 40], [1032, 40], [1032, 110]], { kind: "dot" });
  node(1, 1500, C.q, null, function (g) { T(g, 1022, 33, [["π", "m"], " = +1"], "say", "end"); });

  // 2  encoders
  edge(2, 0, C.enc, [[176, 314], [244, 314]], { packet: "img" });
  node(2, 600, C.enc, [244, 280, 106, 68], function (g) {
    box(g, 244, 280, 106, 68, "tint");
    T(g, 297, 311, "Vision", "say", "middle"); T(g, 297, 328, "encoder", "say", "middle");
    W.flake(g, 340, 290, 5.5);
  });
  node(2, 0, C.enc, [220, 110, 134, 56], function (g) {
    box(g, 220, 110, 134, 56);
    T(g, 232, 127, "fixed prompt pair", "tiny"); T(g, 232, 144, "…damaged object.", "say it"); T(g, 232, 160, "…flawless object.", "say it");
  });
  edge(2, 250, C.enc, [[354, 138], [374, 138]]);
  node(2, 600, C.enc, [374, 116, 80, 44], function (g) {
    box(g, 374, 116, 80, 44, "tint");
    T(g, 410, 135, "Text", "say", "middle"); T(g, 410, 151, "encoder", "say", "middle");
    W.flake(g, 444, 126, 5.5);
  });

  // 3  answer score and answer attribution
  edge(3, 0, C.a, [[297, 280], [297, 198], [520, 198], [520, 158]]);
  node(3, 300, C.a, null, function (g) { T(g, 508, 191, [["v", "m"]], "sym", "end"); });
  edge(3, 0, C.a, [[454, 138], [486, 138]]);
  node(3, 800, C.a, [486, 118, 140, 40], function (g) {
    box(g, 486, 118, 140, 40);
    badge(g, 506, 138, "1");
    T(g, 523, 143, ["Answer score ", ["s", "m"]], "say b");
  });
  edge(3, 1100, C.a, [[556, 158], [556, 228]], { kind: "grad" });
  node(3, 1100, C.a, null, function (g) { T(g, 564, 202, "gradient", "tiny role"); });
  edge(3, 1100, C.a, [[350, 300], [410, 300], [410, 269], [490, 269]]);
  node(3, 1300, C.a, null, function (g) { T(g, 450, 262, [["h", "m"], ["(ℓ", "sup"], ["A", "sup"], [")", "sup"]], "sym", "middle"); });
  node(3, 1800, C.a, [486, 224, 180, 90], function (g) {
    thumb(g, 490, 228, "a.png"); badge(g, 492, 230, "1");
    T(g, 580, 262, ["attribution ", ["A", "m"]], "say");
  });

  // 4  self-rarity
  edge(4, 0, C.r, [[350, 328], [410, 328], [410, 361], [490, 361]]);
  node(4, 200, C.r, null, function (g) { T(g, 450, 354, [["h", "m"], ["(ℓ)", "sup"], ", ", ["α", "m"], ["(ℓ)", "sup"]], "sym", "middle"); });
  node(4, 700, C.r, [486, 316, 180, 90], function (g) {
    thumb(g, 490, 320, "r.png"); badge(g, 492, 322, "2");
    T(g, 580, 354, ["self-rarity ", ["R", "m"]], "say");
  });

  // 5  natural-image reference
  node(5, 0, C.ref, [672, 106, 36, 318], function (g) {
    box(g, 672, 106, 36, 318, "ref");
    badge(g, 690, 124, "3");
    var t = T(g, 690, 280, ["natural-image reference ", ["N", "m"]], "say role", "middle");
    t.setAttribute("transform", "rotate(-90 690 280)"); t.setAttribute("dy", "4.5");
  });
  edge(5, 350, C.ref, [[626, 138], [672, 138]], { plain: true });
  edge(5, 350, C.ref, [[572, 269], [672, 269]], { plain: true });
  edge(5, 350, C.ref, [[572, 361], [672, 361]], { plain: true });
  node(5, 900, C.ref, null, function (g) {
    T(g, 716, 131, [["z", "m"], ["s", "sub"]], "sym"); T(g, 716, 262, [["z", "m"], ["A", "sub"]], "sym"); T(g, 716, 380, [["z", "m"], ["R", "sub"]], "sym");
  });

  // 6  fusion and affinity refinement
  edge(6, 0, C.fz, [[708, 269], [742, 269], [742, 304]]);
  edge(6, 0, C.fz, [[708, 361], [742, 361], [742, 326]]);
  node(6, 450, C.fz, null, function (g) { S("circle", { cx: 742, cy: 315, r: 10, "class": "box" }, g); S("path", { d: "M736 315h12M742 309v12", "class": "plus" }, g); });
  edge(6, 450, C.fz, [[752, 315], [766, 315]]);
  node(6, 750, C.fz, [762, 254, 90, 106], function (g) { thumb(g, 766, 274, "z.png"); T(g, 807, 267, [["Z", "m"]], "sym", "middle"); });
  edge(6, 0, C.fz, [[297, 348], [297, 418], [881, 418], [881, 320]]);
  node(6, 500, C.fz, null, function (g) { T(g, 780, 411, ["affinity features ", ["f", "m"]], "say", "middle"); });
  edge(6, 1150, C.fz, [[848, 315], [914, 315]]);
  node(6, 1150, C.fz, [850, 266, 62, 44], function (g) { badge(g, 881, 279, "4"); T(g, 881, 304, "refinement", "tiny role", "middle"); });
  node(6, 1750, C.fz, [910, 254, 90, 106], function (g) { thumb(g, 914, 274, "zt.png"); T(g, 955, 267, [["Z̃", "m"]], "sym", "middle"); });

  // 7  multi-scale window pooling
  node(7, 0, C.pool, null, function (g) {
    var c = 82 / F.grid, w = S("g", { "class": "wins" }, g);
    F.windows.slice(2).forEach(function (v) { S("rect", { x: 914 + v.col * c, y: 274 + v.row * c, width: v.w * c, height: v.w * c }, w); });
  });
  edge(7, 400, C.pool, [[996, 315], [1012, 315]]);
  node(7, 700, C.pool, [1008, 244, 96, 126], function (g) {
    badge(g, 1022, 262, "5");
    T(g, 1038, 259, "multi-scale", "tiny role"); T(g, 1038, 273, "pooling", "tiny role");
    var base = 332, bars = S("g", { "class": "grow" }, g);
    F.windows.forEach(function (v, k) {
      var h = v.z * 20;
      S("rect", { x: 1018 + k * 16, y: h > 0 ? base - h : base, width: 11, height: Math.abs(h), rx: 1.5, "class": "fill role" }, bars);
    });
    S("path", { d: "M1014 " + (base - ex.z_L * 20) + "H1098", "class": "dash role" }, g);
    T(g, 1056, 364, ["window size ", ["w", "m"]], "tiny", "middle");
  });

  // 8  answer probability
  edge(8, 0, C.ans, [[708, 138], [936, 138]]);
  edge(8, 0, C.ans, [[1098, 332 - ex.z_L * 20], [1108, 332 - ex.z_L * 20], [1108, 166]]);
  node(8, 300, C.ans, null, function (g) { T(g, 1114, 240, [["z", "m"], ["L", "sub"]], "sym"); });
  node(8, 900, C.ans, [936, 110, 192, 56], function (g) {
    box(g, 936, 110, 192, 56);
    badge(g, 938, 112, "6");
    T(g, 1032, 133, [["u", "m"], " = (", ["z", "m"], ["L", "sub"], " + ", ["z", "m"], ["s", "sub"], ") / √2"], "say", "middle");
    T(g, 1032, 154, [["P", "m"], "(yes) = Φ(", ["π", "m"], "(", ["u", "m"], " − ", ["τ", "m"], "))"], "say", "middle");
  });

  // 9  answer and evidence map
  edge(9, 0, C.ans, [[1128, 138], [1148, 138]]);
  node(9, 350, C.ans, [1148, 104, 120, 68], function (g) {
    box(g, 1148, 104, 120, 68);
    T(g, 1158, 122, [["Answer to ", "b"], ["Q", "m"]], "say");
    var rows = S("g", { "class": "grow x" }), data = [["yes", ex.p_defect], ["no", 1 - ex.p_defect]];
    data.forEach(function (r, k) {
      var y = 131 + k * 17;
      T(g, 1158, y + 10, r[0], "tiny " + r[0]);
      S("rect", { x: 1182, y: y, width: 50, height: 11, rx: 2, "class": "track" }, g);
      S("rect", { x: 1182, y: y, width: Math.max(1.5, 50 * r[1]), height: 11, rx: 2, "class": "fill " + r[0] }, rows);
      T(g, 1260, y + 10, W.n2(r[1]), "tiny num", "end");
    });
    g.appendChild(rows);
  });
  edge(9, 0, C.ans, [[955, 356], [955, 406], [1208, 406], [1208, 388]]);
  node(9, 300, C.ans, null, function (g) { T(g, 1084, 400, "upsample", "tiny", "middle"); });
  node(9, 900, C.ans, [1148, 244, 120, 144], function (g) {
    box(g, 1148, 244, 120, 144);
    T(g, 1208, 263, [["Evidence map ", "b"], ["M", "m"]], "say", "middle");
    W.pic(g, "m.webp", 1158, 274, 100);
  });

  /* ------------------------------------------------------------ playing a step */
  var ALL = -1, timers = [], runs = [], current = ALL;     // ALL: the complete diagram, no step selected
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function state(o, st) {
    o.el.classList.remove("is-todo", "is-on", "is-done", "going"); o.el.classList.add("is-" + st);
    if (o.path) o.path.removeAttribute("style");
  }
  function travel(o) {                                // draw the line and send a packet along it
    var dur = Math.max(420, Math.min(1150, o.len * 2.4)), t0 = null, run = { stop: false }, pk;
    if (o.packet === "img") {
      pk = S("g", {}, gPackets);
      S("image", { href: W.IMG + "x.webp", x: -14, y: -14, width: 28, height: 28 }, pk);
      S("rect", { x: -14, y: -14, width: 28, height: 28, "class": "frame" }, pk);
    } else if (o.packet === "q") {
      pk = S("g", {}, gPackets); S("circle", { r: 10, "class": "bd" }, pk); T(pk, 0, 4.4, "Q", "bdt", "middle");
    } else pk = S("circle", { r: 4.6, "class": "dot" }, gPackets);
    pk.style.setProperty("--c", o.el.style.getPropertyValue("--c"));
    o.el.classList.add("going");
    if (!o.dashed) { o.path.style.strokeDasharray = o.len + " " + o.len; o.path.style.strokeDashoffset = o.len; }
    runs.push(run);
    var tick = function (now) {
      if (run.stop) { pk.remove(); return; }
      t0 = t0 || now;
      var k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, pt = o.path.getPointAtLength(o.len * e);
      pk.setAttribute("transform", "translate(" + pt.x + " " + pt.y + ")");
      if (!o.dashed) o.path.style.strokeDashoffset = o.len * (1 - e);
      if (k < 1) requestAnimationFrame(tick);
      else { pk.remove(); o.path.removeAttribute("style"); o.el.classList.remove("going"); }
    };
    requestAnimationFrame(tick);
  }
  function go(i, animate) {
    timers.forEach(clearTimeout); timers = [];
    runs.forEach(function (r) { r.stop = true; }); runs = [];
    current = i;
    items.forEach(function (o) {
      if (i === ALL || o.s < i) { state(o, "done"); if (o.enter) o.enter(false); }
      else if (o.s > i) state(o, "todo");
      else if (!animate || still) { state(o, "on"); if (o.enter) o.enter(false); }
      else {
        state(o, "todo");
        later(o.t, function () { state(o, "on"); if (o.path) travel(o); if (o.enter) o.enter(true); });
      }
    });
  }

  /* ------------------------------------------------------------ steps, detail and playback */
  function dotOf(st) {
    var dot = E("span", "dot");
    if (st.badge === "*") W.flake(S("svg", { viewBox: "-8 -8 16 16", "aria-hidden": "true" }, dot), 0, 0, 5.5); else dot.textContent = st.badge;
    return dot;
  }
  STEPS.forEach(function (st, i) {
    var li = E("li"), b = E("button");
    b.type = "button"; b.style.setProperty("--c", st.color);
    b.appendChild(dotOf(st)); b.appendChild(E("span", "lab", st.chip));
    b.addEventListener("click", function () { stop(); pick(i); });
    li.appendChild(b); stepsEl.appendChild(li);
  });

  var controls = E("div", "flow-controls"), playLabel = E("span", "", "Play"),
      allBtn = E("button", "flow-btn", "Show all"), zoomBtn = E("button", "flow-btn flow-zoom", "Enlarge diagram");
  allBtn.type = zoomBtn.type = "button";
  playBtn.parentNode.insertBefore(controls, playBtn);
  playBtn.removeAttribute("aria-label"); playBtn.appendChild(playLabel);
  controls.appendChild(playBtn); controls.appendChild(allBtn); controls.appendChild(zoomBtn);

  function drawDetail(i, quiet) {
    detail.textContent = "";
    detail.classList.toggle("is-all", i === ALL);
    if (i === ALL) {
      detail.appendChild(E("p", "flow-hint", "Select a step to read its explanation, or press Play to follow the method from input to output."));
      return;
    }
    var st = STEPS[i];
    detail.style.setProperty("--c", st.color);
    var ill = E("div", "flow-ill"), body = E("div", "flow-text"), head = E("div", "flow-head"), titles = E("div");
    W.ILL[st.key](ill);
    titles.appendChild(E("h3", "", st.title)); titles.appendChild(E("p", "flow-gist", st.gist));
    head.appendChild(dotOf(st)); head.appendChild(titles); body.appendChild(head);
    st.text.forEach(function (t) { body.appendChild(E("p", "", t)); });
    if (st.tex.length) {
      var eq = E("div", "flow-eq");
      st.tex.forEach(function (t) { var d = E("div"); d.innerHTML = W.tex(t); eq.appendChild(d); });
      body.appendChild(eq);
    }
    detail.appendChild(ill); detail.appendChild(body);
    if (!quiet && !still) { detail.classList.remove("in"); void detail.offsetWidth; detail.classList.add("in"); }
  }
  var panel = 0;
  function hold() { detail.style.minHeight = current === ALL ? "" : panel + "px"; }
  function fit() {                                    // keep the height of the panel fixed while the steps change
    detail.style.minHeight = ""; panel = 0;
    STEPS.forEach(function (_, i) { drawDetail(i, true); panel = Math.max(panel, detail.offsetHeight); });
    drawDetail(current, true); hold();
  }

  var auto = false, timer = null;
  function mark() {
    stepsEl.querySelectorAll("button").forEach(function (b, k) {
      b.classList.toggle("done", current === ALL || k < current); b.classList.toggle("on", k === current);
      if (k === current) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    var moving = auto && current < LAST;
    fill.style.transitionDuration = (moving ? STEPS[current].dur : 250) + "ms";
    fill.style.width = (100 * Math.max(0, moving ? current + 1 : current) / LAST) + "%";
    playBtn.classList.toggle("playing", auto);
    playLabel.textContent = auto ? "Pause" : "Play";
    allBtn.setAttribute("aria-pressed", String(current === ALL));
  }
  function show(i, animate) {
    go(i, animate); drawDetail(i); hold(); mark();
  }
  function pick(i) {                                  // a step chosen by the reader; only this moves the enlarged diagram
    show(i, true);
    if (scroller.classList.contains("is-large")) {
      var x = STEPS[i].focus / 1280 * scroller.scrollWidth - scroller.clientWidth / 2;
      scroller.scrollTo({ left: Math.max(0, x), behavior: still ? "auto" : "smooth" });
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (!auto) return;
    if (current >= LAST) { auto = false; mark(); return; }
    timer = setTimeout(function () { show(current + 1, true); schedule(); }, STEPS[current].dur);
  }
  function stop() { auto = false; clearTimeout(timer); mark(); }
  function play() { auto = true; show(current >= LAST ? 0 : current + 1, true); schedule(); }

  playBtn.addEventListener("click", function () { if (auto) stop(); else play(); });
  allBtn.addEventListener("click", function () { stop(); show(ALL, false); });
  zoomBtn.addEventListener("click", function () {
    var large = scroller.classList.toggle("is-large");
    zoomBtn.textContent = large ? "Fit diagram" : "Enlarge diagram";
    if (large) scroller.setAttribute("tabindex", "0"); else scroller.removeAttribute("tabindex");
  });
  root.addEventListener("keydown", function (e) {
    if (e.target === scroller) return;                // the arrow keys scroll the enlarged diagram
    if (e.key === "ArrowRight" && current < LAST) { stop(); pick(current + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft" && current > 0) { stop(); pick(current - 1); e.preventDefault(); }
  });

  /* Autoplay: once, after the diagram has stayed in view for a moment, unless the reader has already used the figure.
     Any playback pauses when the figure leaves the view, the tab is hidden or the full-size figure covers the page. */
  var armed = !still, inView = false, dwell = null;
  function disarm() { armed = false; clearTimeout(dwell); }
  function arrive() {
    clearTimeout(dwell);
    if (armed && inView && !document.hidden) dwell = setTimeout(function () { disarm(); play(); }, 600);
  }
  root.addEventListener("click", disarm, true);
  root.addEventListener("focusin", disarm);
  playBtn.addEventListener("pointerdown", disarm);    // a press must not turn into a pause if autoplay starts under it
  document.getElementById("zoom-open").addEventListener("click", stop);
  document.addEventListener("visibilitychange", function () { if (document.hidden && auto) stop(); arrive(); });
  var plate = scroller.parentNode, watch = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.target === scroller) { inView = e.intersectionRatio >= 0.6; arrive(); }
      else if (!e.isIntersecting && auto) stop();
    });
  }, { threshold: [0, 0.6] });

  var width = window.innerWidth, pending = null;
  window.addEventListener("resize", function () {
    clearTimeout(pending);
    pending = setTimeout(function () { if (window.innerWidth !== width) { width = window.innerWidth; fit(); } }, 150);
  });

  go(ALL, false); fit(); mark();
  watch.observe(scroller); watch.observe(plate);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();
