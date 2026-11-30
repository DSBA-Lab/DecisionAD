/* Drawings of the interactive overview: SVG helpers and one illustration per step, drawn from the values of the
   example image (assets/js/flow-data.js and the hero values of assets/js/data.js). */
(function () {
  "use strict";
  if (!window.DAD_FLOW || !window.DAD_DATA) return;
  var F = window.DAD_FLOW, HERO = window.DAD_DATA.hero, ex = HERO.examples.defect, nm = HERO.examples.normal;
  var NS = "http://www.w3.org/2000/svg", IMG = "assets/img/flow/";
  var n2 = function (v) { return v.toFixed(2).replace("-", "−"); };

  function S(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function E(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  /* Text with math parts. parts: a string, or a list of strings and [string, kind] with kind m (math italic),
     sub, sup (math, small, shifted), b (bold). size: font size of the text in view-box units. */
  function T(parent, x, y, parts, cls, anchor, size) {
    var t = S("text", { x: x, y: y }, parent), shift = 0;
    if (cls) t.setAttribute("class", cls);
    if (anchor) t.setAttribute("text-anchor", anchor);
    if (typeof parts === "string") { t.textContent = parts; return t; }
    size = size || 14;
    parts.forEach(function (p) {
      var kind = typeof p === "string" ? "" : p[1], s = S("tspan", {}, t);
      s.textContent = typeof p === "string" ? p : p[0];
      var want = kind === "sub" ? 0.26 * size : kind === "sup" ? -0.4 * size : 0;
      if (want !== shift) { s.setAttribute("dy", want - shift); shift = want; }
      if (kind) s.setAttribute("class", kind === "m" ? "m" : kind === "b" ? "b" : "m s");
    });
    return t;
  }
  function pic(parent, name, x, y, size, cls) {
    var g = S("g", { "class": "pic" + (cls ? " " + cls : "") }, parent);
    S("image", { href: IMG + name, x: x, y: y, width: size, height: size, preserveAspectRatio: "none" }, g);
    S("rect", { x: x, y: y, width: size, height: size, "class": "frame" }, g);
    return g;
  }
  function arrow(parent, x0, y0, x1, y1, cls) {
    var g = S("g", { "class": "ar" + (cls ? " " + cls : "") }, parent), a = Math.atan2(y1 - y0, x1 - x0);
    var bx = x1 - 6 * Math.cos(a), by = y1 - 6 * Math.sin(a);
    S("path", { d: "M" + x0 + " " + y0 + "L" + bx + " " + by, "class": "ln" }, g);
    S("path", { d: "M" + x1 + " " + y1 + "L" + (x1 - 9 * Math.cos(a - 0.42)) + " " + (y1 - 9 * Math.sin(a - 0.42)) +
      "L" + (x1 - 9 * Math.cos(a + 0.42)) + " " + (y1 - 9 * Math.sin(a + 0.42)) + "Z", "class": "hd" }, g);
    return g;
  }
  function flake(parent, x, y, r) {
    var g = S("g", { "class": "flake", transform: "translate(" + x + " " + y + ")" }, parent);
    for (var k = 0; k < 3; k++) {
      var a = k * Math.PI / 3, c = Math.cos(a) * r, s = Math.sin(a) * r;
      S("path", { d: "M" + (-c) + " " + (-s) + "L" + c + " " + s }, g);
    }
    return g;
  }
  function sheet(parent, w, h, label) {
    var H = 236;                                  // one height for every illustration, with the drawing centred
    return S("svg", { "class": "fi", viewBox: "0 " + (h - H) / 2 + " " + w + " " + H, role: "img", "aria-label": label }, parent);
  }
  function tex(s) { return window.katex ? window.katex.renderToString(s, { throwOnError: false }) : s; }
  function bars(parent, x, y, w, pYes) {          // the two answer bars, yes above no
    [["yes", pYes, "yes"], ["no", 1 - pYes, "no"]].forEach(function (row, k) {
      var yy = y + k * 22;
      T(parent, x, yy + 10, row[0], "lab " + row[2]);
      S("rect", { x: x + 30, y: yy, width: w, height: 12, rx: 2, "class": "track" }, parent);
      S("rect", { x: x + 30, y: yy, width: Math.max(1.5, w * row[1]), height: 12, rx: 2, "class": "fill " + row[2] }, parent);
      T(parent, x + 38 + w, yy + 10, n2(row[1]), "num " + row[2]);
    });
  }
  var phi = function (u) {                        // standard normal CDF
    var t = 1 / (1 + 0.2316419 * Math.abs(u)), d = 0.3989422804 * Math.exp(-u * u / 2);
    var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return u > 0 ? 1 - p : p;
  };

  var ILL = {};

  ILL.input = function (p) {
    var s = sheet(p, 480, 196, "An image and a yes/no question go in. The probability of the answer yes and an evidence map come out.");
    pic(s, "x.webp", 16, 20, 124);
    T(s, 78, 166, [["x", "m"]], "cap", "middle");
    S("rect", { x: 156, y: 20, width: 176, height: 124, rx: 12, "class": "bubble" }, s);
    ["Does this industrial", "inspection image", "contain a visible", "defect or anomaly?"].forEach(function (line, k) {
      T(s, 172, 52 + k * 21, line, "say");
    });
    T(s, 244, 166, [["Q", "m"]], "cap", "middle");
    arrow(s, 344, 82, 372, 82);
    bars(s, 384, 20, 30, ex.p_defect);
    pic(s, "m.webp", 384, 68, 76);
    T(s, 422, 166, [["P", "m"], "(yes), ", ["M", "m"]], "cap", "middle");
  };

  ILL.polarity = function (p) {
    var box = E("div", "pq");
    var rows = [
      { tag: "Q^{+}", html: "Does this industrial inspection image contain a visible <mark class=\"cue\">defect</mark> or <mark class=\"cue\">anomaly</mark>?",
        read: ["defect cue", "b=+1", "no negator", "n=0"], pi: "\\pi=+1", p: ex.p_defect },
      { tag: "Q^{-}", html: "Is this industrial inspection image <mark class=\"neg\">free of</mark> any visible <mark class=\"cue\">defect</mark> or <mark class=\"cue\">anomaly</mark>?",
        read: ["defect cue", "b=+1", "one negator", "n=1"], pi: "\\pi=-1", p: 1 - ex.p_defect }
    ];
    rows.forEach(function (r) {
      var row = E("div", "pq-row"), tag = E("span", "pq-tag"), q = E("p", "pq-q"), read = E("p", "pq-read"), bar = E("div", "pq-bar");
      tag.innerHTML = tex(r.tag); q.innerHTML = r.html;
      read.innerHTML = r.read[0] + " " + tex(r.read[1]) + ", " + r.read[2] + " " + tex(r.read[3]) + " <b>" + tex(r.pi) + "</b>";
      var lab = E("span", "pq-lab"); lab.innerHTML = tex("P(\\text{yes})");
      var track = E("span", "pq-track"), fill = E("i"); fill.style.width = Math.max(1.5, 100 * r.p) + "%"; track.appendChild(fill);
      bar.appendChild(lab); bar.appendChild(track); bar.appendChild(E("b", "", n2(r.p)));
      row.appendChild(tag); row.appendChild(q); row.appendChild(read); row.appendChild(bar); box.appendChild(row);
    });
    p.appendChild(box);
  };

  ILL.encoder = function (p) {
    var s = sheet(p, 480, 206, "The frozen vision encoder splits the image into 37 by 37 patches and returns tokens and attention weights of the middle layers, patch features and a summary vector.");
    pic(s, "x.webp", 16, 16, 150);
    var g = S("g", { "class": "grid" }, s), c = 150 / F.grid;
    for (var k = 1; k < F.grid; k++) {
      S("path", { d: "M" + (16 + k * c) + " 16v150" }, g);
      S("path", { d: "M16 " + (16 + k * c) + "h150" }, g);
    }
    T(s, 91, 188, "37 × 37 patches", "cap", "middle");
    var rows = [
      [[["h", "m"], ["(ℓ)", "sup"]], "tokens of the middle layers"],
      [[["α", "m"], ["(ℓ)", "sup"]], "attention weights of these layers"],
      [[["f", "m"]], "patch features of the SAM3 head"],
      [[["v", "m"]], "summary vector of the SigLIP2 head"]
    ];
    rows.forEach(function (r, k) {
      var y = 34 + k * 40;
      S("path", { d: "M166 91C190 91 184 " + y + " 208 " + y, "class": "fan" }, s);
      S("circle", { cx: 211, cy: y, r: 3, "class": "node" }, s);
      T(s, 222, y + 5, r[0], "sym", null, 16);
      T(s, 262, y + 5, r[1], "say");
    });
  };

  ILL.answer = function (p) {
    var s = sheet(p, 480, 206, "The summary vector is compared with the two prompts. The gradient of the answer score gives the answer attribution map.");
    var ox = 30, oy = 176, R = 122, vec = function (deg, len) { var a = deg * Math.PI / 180; return [ox + len * Math.cos(a), oy - len * Math.sin(a)]; };
    S("path", { d: "M" + vec(84, R).join(" ") + "A" + R + " " + R + " 0 0 1 " + vec(14, R).join(" "), "class": "arc" }, s);
    var tn = vec(78, R), ta = vec(20, R), v = vec(37, R * 0.86);
    arrow(s, ox, oy, tn[0], tn[1], "cold"); arrow(s, ox, oy, ta[0], ta[1], "hot"); arrow(s, ox, oy, v[0], v[1], "ink");
    T(s, tn[0] + 9, tn[1] + 2, [["t", "m"], ["n", "sub"], "  flawless"], "say cold");
    T(s, ta[0] + 8, ta[1] + 6, [["t", "m"], ["a", "sub"], "  damaged"], "say hot");
    T(s, v[0] + 5, v[1] - 6, [["v", "m"]], "sym");
    pic(s, "x.webp", 256, 24, 92);
    arrow(s, 354, 70, 382, 70, "grad");
    pic(s, "a.png", 388, 24, 88);
    T(s, 302, 136, [["x", "m"]], "cap", "middle");
    T(s, 432, 136, [["A", "m"]], "cap", "middle");
    T(s, 368, 174, "red where the answer score", "cap", "middle");
    T(s, 368, 191, "reacts to the patch", "cap", "middle");
  };

  ILL.rarity = function (p) {
    var s = sheet(p, 480, 222, "An ordinary patch has many similar patches in the same image. A patch on the defect has none, so its rarity is larger.");
    T(s, 16, 14, "patch", "cap");
    T(s, 96, 14, "its most similar patches, with cosine", "cap");
    T(s, 392, 14, [["rarity ", ""], ["κ", "m"]], "cap");
    [["nor", "ordinary", "cold", 24], ["def", "defect", "hot", 122]].forEach(function (row) {
      var d = F.nn[row[0]], y = row[3];
      pic(s, row[0] + "0.webp", 16, y, 52, row[2]);
      T(s, 42, y + 70, row[1], "cap " + row[2], "middle");
      arrow(s, 72, y + 26, 92, y + 26);
      d.cos.forEach(function (c, k) {
        pic(s, row[0] + (k + 1) + ".webp", 96 + k * 56, y, 52);
        T(s, 122 + k * 56, y + 70, c.toFixed(2), "num", "middle");
      });
      S("rect", { x: 392, y: y + 18, width: 128 * d.kappa, height: 16, rx: 2, "class": "fill " + row[2] }, s);
      T(s, 392, y + 52, d.kappa.toFixed(2), "num " + row[2]);
    });
  };

  ILL.reference = function (p) {
    var s = sheet(p, 480, 206, "Histogram of the standardized answer score on 480 natural photos. The normal hazelnut lies in the middle, the cracked hazelnut far to the right.");
    var x = function (z) { return 30 + (z + 3) * 49.4; }, base = 148;
    T(s, 30, 16, "Answer score of 480 natural photos", "cap");
    F.hist_zs.forEach(function (b) {
      if (b[1] > 0) S("rect", { x: x(b[0]) - 5.7, y: base - 104 * b[1], width: 11.4, height: 104 * b[1], fill: b[2], "class": "hbar" }, s);
    });
    S("path", { d: "M30 " + base + "H450", "class": "axis" }, s);
    S("path", { d: "M" + x(0) + " " + base + "V30", "class": "dash" }, s);
    T(s, x(0) - 6, 40, [["μ", "m"]], "sym", "end");
    arrow(s, x(0), 36, x(1), 36, "ink thin");
    T(s, x(1) + 6, 41, [["σ", "m"]], "sym");
    T(s, 30, base + 18, "ordinary", "cap cold");
    T(s, 450, base + 18, "rare", "cap hot", "end");
    [[nm.z_s, "normal hazelnut", "cold", "middle", 0], [ex.z_s, "cracked hazelnut", "hot", "end", 28]].forEach(function (m) {
      var xx = x(m[0]);
      S("path", { d: "M" + xx + " " + (base + 3) + "l-6 10h12z", "class": "tri " + m[2] }, s);
      T(s, xx + m[4], base + 44, m[1] + " " + n2(m[0]), "say " + m[2], m[3]);
    });
  };

  ILL.refine = function (p) {
    var s = sheet(p, 480, 206, "The sum of the two maps before and after affinity refinement. Each patch takes values from the patches with the most similar features.");
    pic(s, "z.png", 20, 16, 150);
    pic(s, "zt.png", 310, 16, 150);
    var c = 150 / F.grid, at = function (rc) { return [20 + (rc[1] + 0.5) * c, 16 + (rc[0] + 0.5) * c]; }, pk = at(F.peak);
    var g = S("g", { "class": "aff" }, s);
    F.aff.forEach(function (rc) { var q = at(rc); S("path", { d: "M" + pk[0] + " " + pk[1] + "L" + q[0] + " " + q[1] }, g); });
    F.aff.forEach(function (rc) { var q = at(rc); S("circle", { cx: q[0], cy: q[1], r: 2.4 }, g); });
    S("circle", { cx: pk[0], cy: pk[1], r: 5, "class": "peak" }, s);
    T(s, 240, 70, "each patch shares", "cap", "middle");
    T(s, 240, 87, "with similar patches", "cap", "middle");
    arrow(s, 186, 104, 296, 104, "role");
    T(s, 240, 126, [["features ", ""], ["f", "m"]], "cap", "middle");
    T(s, 95, 188, [["Z", "m"], "  sum of the two maps"], "cap", "middle");
    T(s, 385, 188, [["Z̃", "m"], "  refined"], "cap", "middle");
  };

  ILL.pooling = function (p) {
    var s = sheet(p, 480, 214, "The window with the largest mean for each of five window sizes on the refined map, and their standardized values.");
    pic(s, "zt.png", 16, 16, 172);
    var c = 172 / F.grid, g = S("g", { "class": "wins" }, s);
    F.windows.forEach(function (w) { S("rect", { x: 16 + w.col * c, y: 16 + w.row * c, width: w.w * c, height: w.w * c }, g); });
    var zero = 132, sc = 38, mean = zero - ex.z_L * sc;
    S("path", { d: "M228 " + zero + "H440", "class": "axis" }, s);
    F.windows.forEach(function (w, k) {
      var cx = 252 + k * 42, h = w.z * sc;
      S("rect", { x: cx - 13, y: h > 0 ? zero - h : zero, width: 26, height: Math.abs(h), rx: 2, "class": "fill role" }, s);
      T(s, cx, zero + (h > 0 ? 0 : Math.abs(h)) + 15, n2(w.z), "num", "middle");
      T(s, cx, 186, String(w.w), "cap", "middle");
    });
    S("path", { d: "M228 " + mean + "H440", "class": "dash role" }, s);
    T(s, 446, mean + 1, [["z", "m"], ["L", "sub"]], "sym role");
    T(s, 446, mean + 18, n2(ex.z_L), "num role");
    T(s, 336, 206, [["window size ", ""], ["w", "m"]], "cap", "middle");
    T(s, 102, 206, [["Z̃", "m"], "  with the best window of each size"], "cap", "middle");
  };

  ILL.probability = function (p) {
    var s = sheet(p, 480, 206, "The probability of the answer yes as a function of the answer statistic, for a presence and an absence question. The cracked hazelnut receives 0.99 and the normal hazelnut 0.00 for the presence question.");
    var x = function (u) { return 46 + (u + 3) * 50; }, y = function (q) { return 172 - q * 136; }, tau = HERO.tau;
    F.hist_u.forEach(function (b) { if (b[1] > 0) S("rect", { x: x(b[0]) - 5.8, y: 172 - 54 * b[1], width: 11.6, height: 54 * b[1], "class": "hbar mute" }, s); });
    S("path", { d: "M46 22V172H450", "class": "axis" }, s);
    [[0, "0"], [0.5, "0.5"], [1, "1"]].forEach(function (t) { S("path", { d: "M42 " + y(t[0]) + "h4", "class": "axis" }, s); T(s, 38, y(t[0]) + 4, t[1], "num", "end"); });
    S("path", { d: "M" + x(tau) + " 172V" + y(1), "class": "dash" }, s);
    T(s, x(tau), 190, [["τ", "m"]], "sym", "middle");
    T(s, 450, 190, [["u", "m"]], "sym", "end");
    T(s, 8, 14, [["P", "m"], "(yes)"], "cap");
    var up = "", down = "";
    for (var u = -3; u <= 5.001; u += 0.1) { var q = phi(u - tau); up += (up ? "L" : "M") + x(u).toFixed(1) + " " + y(q).toFixed(1); down += (down ? "L" : "M") + x(u).toFixed(1) + " " + y(1 - q).toFixed(1); }
    S("path", { d: down, "class": "curve absent" }, s);
    S("path", { d: up, "class": "curve" }, s);
    S("path", { d: "M318 112h22", "class": "curve" }, s); T(s, 346, 116, "presence question", "cap");
    S("path", { d: "M318 132h22", "class": "curve absent" }, s); T(s, 346, 136, "absence question", "cap");
    S("circle", { cx: x(ex.u), cy: y(ex.p_defect), r: 5, "class": "pt hot" }, s);
    T(s, 448, y(ex.p_defect) + 36, "cracked hazelnut " + n2(ex.p_defect), "say hot", "end");
    S("circle", { cx: x(nm.u), cy: y(nm.p_defect), r: 5, "class": "pt cold" }, s);
    T(s, 56, y(nm.p_defect) - 46, "normal hazelnut " + n2(nm.p_defect), "say cold");
    S("path", { d: "M" + x(nm.u) + " " + (y(nm.p_defect) - 7) + "v-33", "class": "lead cold" }, s);
  };

  ILL.output = function (p) {
    var s = sheet(p, 480, 196, "The image, its evidence map with the crack highlighted, and the answer yes with probability 0.99.");
    pic(s, "x.webp", 16, 20, 130);
    pic(s, "m.webp", 160, 20, 130);
    T(s, 81, 172, [["image ", ""], ["x", "m"]], "cap", "middle");
    T(s, 225, 172, [["evidence map ", ""], ["M", "m"]], "cap", "middle");
    T(s, 312, 50, [["Answer to ", "b"], ["Q", "m"]], "say");
    bars(s, 312, 66, 84, ex.p_defect);
    T(s, 312, 134, "The strongest region of", "cap");
    T(s, 312, 151, "the map raises P(yes).", "cap");
  };

  window.DAD_DRAW = { S: S, E: E, T: T, pic: pic, flake: flake, tex: tex, n2: n2, ILL: ILL, IMG: IMG };
})();
