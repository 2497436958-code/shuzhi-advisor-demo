/* entry.js —— 开局动画（Three.js）+ 登录门
 *
 * 四段镜头，约 10 秒，可跳过：
 *   1. 深蓝节点网络，金光沿主路前进，经过的节点依次亮起，旁支压暗
 *   2. 从触发点推出三层球面波（首层金、后两层深蓝），波前扫亮星粒，波过即暗
 *   3. 金光沿弧线飞入倾斜星云，贴旋臂绕向云核
 *   4. 星云外圈先碎，沿两臂向内回卷；金色汇成太阳，深蓝在下方勾出两道山线
 *
 * 设计来源：Word Atlas（designfuchen/word-atlas）的开场粒子 + 星系配色，
 * 这里改成 Three.js 的立体版本，并用本站的深蓝 / 琥珀色。
 * 任何一步失败都退回纯 CSS 的登录卡，不阻塞进入站点。
 */
(function () {
  "use strict";

  if (window.__shuzhiEntryLoaded) return;
  window.__shuzhiEntryLoaded = true;

  var PASSWORD = "shuzhi-2026";
  var PASS_KEY = "shuzhi.entry.passed";
  var USER_KEY = "advisor.ask.user";

  var params = new URLSearchParams(location.search);
  var mode = params.get("entry"); // "1" 重播整段；"0" 直接进站
  if (mode === "0") return;
  if (!document.body || document.body.getAttribute("data-entry") !== "1") return;

  var passed = false;
  try { passed = sessionStorage.getItem(PASS_KEY) === "1"; } catch (e) { /* 隐私模式 */ }
  if (passed && mode !== "1") return;

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 「个人信息」里可以关掉开场动画：关掉后直接进登录卡
  var autoPlay = true;
  try { autoPlay = localStorage.getItem("shuzhi.entry.auto") !== "0"; } catch (e) { /* 隐私模式 */ }

  var CAPTIONS = [
    "设备、工序、订单，本来就连在同一张网里",
    "判断落下，整条产线跟着动",
    "改造不是全做，是先走那条能带动全局的路",
    "散落的投入，最后收成一条路径",
    "从等级诊断开始，先改最该改的那一步"
  ];

  /* ---------------------------------------------------------------- DOM */

  var LOGO = (window.__ASSETS && window.__ASSETS["assets/logo-mark-small.svg"]) || "assets/logo-mark-small.svg";

  var root = document.createElement("div");
  root.className = "entry";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "进入数改指导智能体");
  root.innerHTML =
    '<canvas class="entry__canvas" aria-hidden="true"></canvas>' +
    '<div class="entry__veil" aria-hidden="true"></div>' +
    '<div class="entry__flash" aria-hidden="true"></div>' +
    '<div class="entry__top"><img src="' + LOGO + '" alt="" width="30" height="30"><span>数改指导智能体</span></div>' +
    '<button class="entry__skip" type="button">跳过动画</button>' +
    '<p class="entry__caption"><b>设备、工序、订单，本来就连在同一张网里</b></p>' +
    '<div class="entry__card" hidden>' +
    "  <div class=\"entry__head\">" +
    '    <img src="' + LOGO + '" alt="" width="42" height="42">' +
    "    <div><strong>数改指导智能体</strong><span>Digital Transformation Advisory Agent</span></div>" +
    "  </div>" +
    '  <p class="entry__lead">公开演示入口。账号只用来标识本次访问会话，不做权限隔离，也不是安全边界。</p>' +
    '  <form id="entry-form" autocomplete="off" novalidate>' +
    '    <label class="entry__field">账号<input id="entry-name" name="name" type="text" placeholder="judge" autocomplete="username"></label>' +
    '    <label class="entry__field">密码<input id="entry-pass" name="pass" type="password" placeholder="请输入演示密码" autocomplete="current-password"></label>' +
    '    <p class="entry__error" id="entry-error" role="alert"></p>' +
    '    <button class="entry__submit" type="submit">进 入</button>' +
    "  </form>" +
    '  <p class="entry__hint">演示账号 <b>judge</b> · 密码 <b>' + PASSWORD + "</b></p>" +
    '  <p class="entry__note">提问内容只在浏览器内检索本地判据库；点亮「大模型」时才把问题发到本站服务端。首次进入后，本标签页内不再重复校验。</p>' +
    "</div>";

  document.body.appendChild(root);
  document.body.classList.add("entry-lock");
  document.documentElement.classList.add("entry-lock");

  var canvas = root.querySelector(".entry__canvas");
  var card = root.querySelector(".entry__card");
  var skip = root.querySelector(".entry__skip");
  var flash = root.querySelector(".entry__flash");
  var caption = root.querySelector(".entry__caption");
  var captionText = caption.querySelector("b");
  var form = root.querySelector("#entry-form");
  var nameInput = root.querySelector("#entry-name");
  var passInput = root.querySelector("#entry-pass");
  var errorLine = root.querySelector("#entry-error");

  var savedUser = readUser();
  if (savedUser && savedUser.name) nameInput.value = savedUser.name;

  var finished = false;
  var scene = null;

  /* ------------------------------------------------------------ 登录逻辑 */

  function readUser() {
    try {
      var raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function submit(event) {
    event.preventDefault();
    var name = (nameInput.value || "").trim() || "judge";
    var pass = (passInput.value || "").trim();
    if (pass !== PASSWORD) {
      errorLine.textContent = "密码不匹配。演示密码见卡片底部。";
      passInput.select();
      return;
    }
    var user = { name: name, at: new Date().toISOString() };
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) { /* 隐私模式 */ }
    try { sessionStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) { /* 隐私模式 */ }
    try { sessionStorage.setItem(PASS_KEY, "1"); } catch (e) { /* 隐私模式 */ }
    try {
      window.dispatchEvent(new CustomEvent("shuzhi:entry-login", { detail: user }));
    } catch (e) { /* 老浏览器忽略 */ }
    close();
  }

  form.addEventListener("submit", submit);

  function close() {
    if (finished) return;
    finished = true;
    if (scene) scene.dispose();
    root.classList.add("is-leaving");
    document.body.classList.remove("entry-lock");
    document.documentElement.classList.remove("entry-lock");
    window.setTimeout(function () {
      root.classList.add("is-gone");
      root.remove();
    }, 700);
  }

  /* ------------------------------------------------------------ 画面节奏 */

  var doneAt = 0;

  function showCard() {
    if (card.hidden) {
      card.hidden = false;
      skip.hidden = true;
      caption.style.opacity = "0";
      // 下一帧再加 is-in，保证过渡生效
      requestAnimationFrame(function () { requestAnimationFrame(function () { card.classList.add("is-in"); }); });
      window.setTimeout(function () { passInput.focus(); }, 420);
    }
  }

  function onPhase(index) {
    var text = CAPTIONS[index];
    if (!text) return;
    window.clearTimeout(captionTimer);
    caption.style.opacity = "0";
    captionTimer = window.setTimeout(function () {
      captionText.textContent = text;
      caption.style.opacity = "";
    }, 240);
  }

  var captionTimer = 0;

  /* 光爆：波前推出与太阳点火时各闪一次，给慢镜头一个落点 */
  function pulse(t, at, peak, decay) {
    var d = t - at;
    return d < 0 ? 0 : peak * Math.exp(-d / decay);
  }

  function onTime(t) {
    var amount = pulse(t, 1.9, 0.34, 0.2) + pulse(t, 3.9, 0.18, 0.16) + pulse(t, 6.0, 0.5, 0.2);
    flash.style.opacity = Math.min(0.55, amount).toFixed(3);
  }

  function onFinish() {
    root.classList.add("is-done"); // 画面压暗留在卡片后面
    showCard();
  }

  skip.addEventListener("click", function () {
    if (scene) scene.dispose();
    root.classList.add("is-done");
    showCard();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !card.hidden) return; // 登录卡不允许 Esc 关掉
    if (event.key === "Escape" && card.hidden) skip.click();
  });

  /* --------------------------------------------------------- 加载 Three.js */

  if (reduced || !autoPlay) {
    root.classList.add("is-live");
    onPhase(0);
    showCard();
    return;
  }

  loadThree(function (THREE) {
    if (!THREE) { showCard(); return; }
    try {
      root.classList.add("is-live");
      scene = runIntro(THREE, canvas, { onFinish: onFinish, onPhase: onPhase, onTime: onTime });
      scene.start();
      if (params.get("entryDebug") === "1") {
        window.__entrySeek = function (seconds) { scene.seek(seconds); };
      }
    } catch (error) {
      if (window.console) console.error("[entry] intro failed:", error && error.stack ? error.stack : error);
      showCard();
    }
  });

  function loadThree(callback) {
    if (window.THREE) { callback(window.THREE); return; }
    // 单文件版把 three.js 内联进 __ASSETS，这里优先用它
    var inline = window.__ASSETS && window.__ASSETS["assets/vendor/three.min.js"];
    var script = document.createElement("script");
    script.src = inline || "assets/vendor/three.min.js?v=20261110entry";
    script.async = true;
    var settled = false;
    var finish = function (value) {
      if (settled) return;
      settled = true;
      callback(value);
    };
    script.onload = function () { finish(window.THREE || null); };
    script.onerror = function () { finish(null); };
    window.setTimeout(function () { if (!settled) finish(window.THREE || null); }, 8000);
    document.head.appendChild(script);
  }

  /* ================================================================ 场景 */

  function runIntro(THREE, canvas, hooks) {
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(52, 1, 0.1, 120);

    var small = Math.min(window.innerWidth, window.innerHeight) < 640;
    var lowPower = (navigator.hardwareConcurrency || 8) <= 4;
    var scale = small || lowPower ? 0.55 : 1;

    // 时间线（秒）：约 9.4 秒走完四幕
    var TL = { graph: 2.0, wave: 1.92, waveLen: 1.45, neb: 3.55, streak: 3.95, assemble: 5.95, assembleLen: 3.9, end: 9.8 };

    var start = performance.now();
    var raf = 0;
    var running = true;
    var finished = false;
    var phase = -1;
    var uScale = 800;
    var frozen = null;
    var fit = 1;

    var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
    var smooth = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    var easeOut = function (t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); };

    function rng(seed) {
      var s = seed >>> 0;
      return function () {
        s = (s + 0x6d2b79f5) >>> 0;
        var t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    /* ---- 贴图 ---- */

    function glowTexture(stops) {
      var size = 128;
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d");
      var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      var tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    }

    var goldTex = glowTexture([
      [0, "rgba(255,246,231,1)"],
      [0.14, "rgba(255,214,158,0.92)"],
      [0.36, "rgba(237,168,90,0.34)"],
      [0.72, "rgba(237,168,90,0.06)"],
      [1, "rgba(237,168,90,0)"]
    ]);

    // 冲击环与光芒：太阳点火时用
    function ringTexture() {
      var size = 256;
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d");
      g.translate(size / 2, size / 2);
      g.strokeStyle = "rgba(255,238,210,1)";
      g.shadowColor = "rgba(255,196,132,0.95)";
      g.shadowBlur = 20;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(0, 0, size * 0.37, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.55;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, size * 0.43, 0, Math.PI * 2);
      g.stroke();
      var tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    }

    function rayTexture() {
      var size = 512;
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d");
      g.translate(size / 2, size / 2);
      g.globalCompositeOperation = "lighter";
      var r = rng(20261112);
      for (var i = 0; i < 64; i++) {
        var a = (i / 64) * Math.PI * 2 + r() * 0.07;
        var len = size * (0.2 + r() * 0.28);
        var grad = g.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
        grad.addColorStop(0, "rgba(255,246,228,0.5)");
        grad.addColorStop(0.55, "rgba(255,214,160,0.16)");
        grad.addColorStop(1, "rgba(255,214,160,0)");
        g.strokeStyle = grad;
        g.lineWidth = 1 + r() * 3;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        g.stroke();
      }
      var tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    }
    var blueTex = glowTexture([
      [0, "rgba(226,242,255,1)"],
      [0.18, "rgba(150,198,232,0.7)"],
      [0.5, "rgba(70,130,178,0.18)"],
      [1, "rgba(40,90,130,0)"]
    ]);

    /* ---- 背景尘 ---- */

    var dustCount = Math.round(520 * scale);
    var dustPos = new Float32Array(dustCount * 3);
    var dustSeed = new Float32Array(dustCount);
    var dustRand = rng(90210);
    for (var i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (dustRand() - 0.5) * 26;
      dustPos[i * 3 + 1] = (dustRand() - 0.5) * 18;
      dustPos[i * 3 + 2] = -12 + dustRand() * 14;
      dustSeed[i] = dustRand();
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeed, 1));
    var dustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uOpacity: { value: 0.5 } },
      vertexShader: [
        "attribute float aSeed;",
        "uniform float uTime, uScale, uOpacity;",
        "varying float vA;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float tw = 0.45 + 0.55 * sin(uTime * 0.9 + aSeed * 31.0);",
        "  gl_PointSize = max(1.0, (0.012 + aSeed * 0.022) * uScale / -mv.z);",
        "  vA = uOpacity * (0.22 + 0.42 * tw);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying float vA;",
        "void main(){",
        "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
        "  float d = dot(c, c);",
        "  if (d > 1.0) discard;",
        "  float a = exp(-d * 3.0) * vA;",
        "  gl_FragColor = vec4(vec3(0.62, 0.78, 0.92) * a, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    scene.add(new THREE.Points(dustGeo, dustMat));

    /* ---- 第 1 幕：节点网络 ---- */

    var PATH = [
      [-5.2, -2.15, 1.4], [-4.2, -1.45, 1.0], [-3.25, -1.05, 0.7],
      [-2.35, -0.35, 0.4], [-1.45, -0.62, 0.1], [-0.62, 0.18, -0.1],
      [0.25, -0.22, 0.2], [0.92, 0.42, 0.0]
    ];

    var gRand = rng(20261110);
    var nodes = [];   // { p:[x,y,z], pathT:number|-1, size, seed }
    PATH.forEach(function (p, index) {
      nodes.push({ p: p, pathT: index / (PATH.length - 1), size: 0.03 + gRand() * 0.012, seed: gRand() });
    });

    // 分支：每个主路节点伸出几条短链，越往外越细
    for (var b = 0; b < PATH.length - 1; b++) {
      var anchor = PATH[b];
      var branches = 5 + Math.floor(gRand() * 4);
      for (var k = 0; k < branches; k++) {
        var angle = gRand() * Math.PI * 2;
        var dirX = Math.cos(angle);
        var dirY = Math.sin(angle) * 0.75 + (gRand() < 0.5 ? 0.35 : -0.35);
        var px = anchor[0], py = anchor[1], pz = anchor[2];
        var len = 2 + 3;
        var steps = 2 + Math.floor(gRand() * 2);
        for (var s = 0; s < steps; s++) {
          var reach = 0.7 + gRand() * 0.9;
          px += dirX * reach;
          py += dirY * reach;
          pz += (gRand() - 0.5) * 0.5;
          nodes.push({ p: [px, py, pz], pathT: -1, size: 0.022 + gRand() * 0.024, seed: gRand() });
        }
      }
    }
    // 少量浮点，把网络撑满画面
    var floaters = Math.round(90 * scale) + 40;
    for (var f = 0; f < floaters; f++) {
      nodes.push({
        p: [-6 + gRand() * 11, -3 + gRand() * 6.6, -2.6 + gRand() * 4.6],
        pathT: -1,
        size: 0.013 + gRand() * 0.016,
        seed: gRand()
      });
    }

    // 边：主路首尾相连；其余点连最近点，隔点再连一次主路，形成骨架
    var edges = [];
    for (var e = 0; e < PATH.length - 1; e++) edges.push([e, e + 1, true]);
    var pathCount = PATH.length;
    for (var n = pathCount; n < nodes.length; n++) {
      var best = -1;
      var bestD = 1e9;
      for (var m = 0; m < nodes.length; m++) {
        if (m === n) continue;
        var dd = dist2(nodes[n].p, nodes[m].p);
        if (dd < bestD) { bestD = dd; best = m; }
      }
      if (best >= 0 && bestD < 4.6) edges.push([n, best, false]);
      if (gRand() < 0.18) {
        var bp = -1;
        var bpd = 1e9;
        for (var p2 = 0; p2 < pathCount; p2++) {
          var d2 = dist2(nodes[n].p, nodes[p2].p);
          if (d2 < bpd) { bpd = d2; bp = p2; }
        }
        if (bp >= 0 && bpd < 9 && bpd > 0.4) edges.push([n, bp, false]);
      }
    }

    function dist2(a, b) {
      var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz;
    }

    var nodeGeo = new THREE.BufferGeometry();
    var nodePos = new Float32Array(nodes.length * 3);
    var nodePath = new Float32Array(nodes.length);
    var nodeSize = new Float32Array(nodes.length);
    var nodeSeed = new Float32Array(nodes.length);
    nodes.forEach(function (node, index) {
      nodePos[index * 3] = node.p[0];
      nodePos[index * 3 + 1] = node.p[1];
      nodePos[index * 3 + 2] = node.p[2];
      nodePath[index] = node.pathT;
      nodeSize[index] = node.size;
      nodeSeed[index] = node.seed;
    });
    nodeGeo.setAttribute("position", new THREE.BufferAttribute(nodePos, 3));
    nodeGeo.setAttribute("aPath", new THREE.BufferAttribute(nodePath, 1));
    nodeGeo.setAttribute("aSize", new THREE.BufferAttribute(nodeSize, 1));
    nodeGeo.setAttribute("aSeed", new THREE.BufferAttribute(nodeSeed, 1));

    var nodeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 800 }, uLit: { value: 0 }, uOpacity: { value: 1 }
      },
      vertexShader: [
        "attribute float aPath; attribute float aSize; attribute float aSeed;",
        "uniform float uTime, uScale, uLit, uOpacity;",
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float lit = aPath < 0.0 ? 0.0 : smoothstep(aPath - 0.16, aPath - 0.01, uLit);",
        "  float tw = 0.84 + 0.16 * sin(uTime * 1.7 + aSeed * 43.0);",
        "  float size = aSize * (1.0 + 3.0 * lit);",
        "  gl_PointSize = max(1.0, size * uScale / -mv.z) * tw;",
        "  vec3 blue = vec3(0.30, 0.58, 0.84);",
        "  vec3 gold = vec3(1.0, 0.71, 0.37);",
        "  vColor = mix(blue, gold, lit);",
        "  vAlpha = uOpacity * (aPath < 0.0 ? 0.92 : mix(0.55, 1.0, lit));",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){",
        "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
        "  float d = dot(c, c);",
        "  if (d > 1.0) discard;",
        "  float a = (exp(-d * 4.0) + exp(-d * 1.6) * 0.22) * vAlpha;",
        "  gl_FragColor = vec4(vColor * a, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var nodePoints = new THREE.Points(nodeGeo, nodeMat);
    scene.add(nodePoints);

    var edgeGeo = new THREE.BufferGeometry();
    var edgePos = new Float32Array(edges.length * 6);
    var edgeT = new Float32Array(edges.length * 2);
    edges.forEach(function (edge, index) {
      var a = nodes[edge[0]].p;
      var b = nodes[edge[1]].p;
      edgePos.set(a, index * 6);
      edgePos.set(b, index * 6 + 3);
      edgeT[index * 2] = edge[2] ? nodes[edge[0]].pathT : -1;
      edgeT[index * 2 + 1] = edge[2] ? nodes[edge[1]].pathT : -1;
    });
    edgeGeo.setAttribute("position", new THREE.BufferAttribute(edgePos, 3));
    edgeGeo.setAttribute("aPathT", new THREE.BufferAttribute(edgeT, 1));

    var edgeMat = new THREE.ShaderMaterial({
      uniforms: { uLit: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: [
        "attribute float aPathT;",
        "uniform float uLit, uOpacity;",
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float lit = aPathT < 0.0 ? 0.0 : smoothstep(aPathT - 0.18, aPathT - 0.02, uLit);",
        "  vColor = mix(vec3(0.26, 0.52, 0.78), vec3(1.0, 0.70, 0.36), lit);",
        "  vAlpha = uOpacity * (aPathT < 0.0 ? 0.30 : mix(0.30, 1.0, lit));",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){ gl_FragColor = vec4(vColor * vAlpha, vAlpha); }"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    scene.add(new THREE.LineSegments(edgeGeo, edgeMat));

    // 金光：沿主路的彗星
    var pathCurve = new THREE.CatmullRomCurve3(PATH.map(function (p) {
      return new THREE.Vector3(p[0], p[1], p[2]);
    }));
    var comet = [];
    for (var ci = 0; ci < 5; ci++) {
      var mat = new THREE.SpriteMaterial({
        map: goldTex,
        color: ci === 0 ? 0xffffff : 0xeda85a,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      });
      var sprite = new THREE.Sprite(mat);
      var sc = 0.95 - ci * 0.15;
      sprite.scale.set(sc, sc, 1);
      scene.add(sprite);
      comet.push(sprite);
    }

    /* ---- 第 2 幕：球面波 ---- */

    var waveOrigin = new THREE.Vector3(PATH[PATH.length - 1][0], PATH[PATH.length - 1][1], PATH[PATH.length - 1][2]);

    var shells = [];
    [[0xffd9a0, 1.0], [0x3f7fae, 0.55], [0x2a5c85, 0.42]].forEach(function (cfg) {
      var geo = new THREE.SphereGeometry(1, 40, 26);
      var shader = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(cfg[0]) },
          uOpacity: { value: 0 }
        },
        vertexShader: [
          "varying vec3 vN; varying vec3 vV;",
          "void main(){",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  vN = normalize(normalMatrix * normal);",
          "  vV = normalize(-mv.xyz);",
          "  gl_Position = projectionMatrix * mv;",
          "}"
        ].join("\n"),
        fragmentShader: [
          "uniform vec3 uColor; uniform float uOpacity;",
          "varying vec3 vN; varying vec3 vV;",
          "void main(){",
          "  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.1);",
          "  float a = (rim * 0.92 + 0.05) * uOpacity;",
          "  gl_FragColor = vec4(uColor * a * 1.35, a);",
          "}"
        ].join("\n"),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
      });
      var mesh = new THREE.Mesh(geo, shader);
      mesh.position.copy(waveOrigin);
      mesh.scale.setScalar(0.001);
      mesh.material.uniforms.uOpacity.value = cfg[1];
      mesh.visible = false;
      scene.add(mesh);
      shells.push(mesh);
    });

    var moteCount = Math.round(1500 * scale);
    var motePos = new Float32Array(moteCount * 3);
    var moteSeed = new Float32Array(moteCount);
    var moteSize = new Float32Array(moteCount);
    var mRand = rng(4471);
    for (var mi = 0; mi < moteCount; mi++) {
      var u = mRand() * 2 - 1;
      var theta = mRand() * Math.PI * 2;
      var rr = 0.9 + Math.pow(mRand(), 0.55) * 4.6;
      var sq = Math.sqrt(1 - u * u);
      motePos[mi * 3] = waveOrigin.x + Math.cos(theta) * sq * rr;
      motePos[mi * 3 + 1] = waveOrigin.y + u * rr * 0.85;
      motePos[mi * 3 + 2] = waveOrigin.z + Math.sin(theta) * sq * rr;
      moteSeed[mi] = mRand();
      moteSize[mi] = 0.010 + mRand() * 0.016;
    }
    var moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    moteGeo.setAttribute("aSeed", new THREE.BufferAttribute(moteSeed, 1));
    moteGeo.setAttribute("aSize", new THREE.BufferAttribute(moteSize, 1));

    var moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 800 }, uOpacity: { value: 0 },
        uR1: { value: 0 }, uR2: { value: 0 }, uR3: { value: 0 },
        uO: { value: new THREE.Vector3(waveOrigin.x, waveOrigin.y, waveOrigin.z) }
      },
      vertexShader: [
        "attribute float aSeed; attribute float aSize;",
        "uniform float uTime, uScale, uOpacity, uR1, uR2, uR3;",
        "uniform vec3 uO;",
        "varying float vA; varying float vB;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float len = length(position - uO);",
        "  float w = 0.62;",
        "  float b = exp(-pow((len - uR1) / w, 2.0))",
        "          + exp(-pow((len - uR2) / w, 2.0)) * 0.72",
        "          + exp(-pow((len - uR3) / w, 2.0)) * 0.58;",
        "  float tw = 0.05 + 0.045 * sin(uTime * 2.1 + aSeed * 27.0);",
        "  gl_PointSize = max(1.0, aSize * uScale / -mv.z) * (1.0 + b * 1.7);",
        "  vA = (tw + b) * uOpacity;",
        "  vB = b;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying float vA; varying float vB;",
        "void main(){",
        "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
        "  float d = dot(c, c);",
        "  if (d > 1.0) discard;",
        "  vec3 col = mix(vec3(0.55, 0.74, 0.92), vec3(1.0, 0.82, 0.55), clamp(vB, 0.0, 1.0));",
        "  float a = exp(-d * 3.2) * vA;",
        "  gl_FragColor = vec4(col * a, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    var spark = new THREE.Sprite(new THREE.SpriteMaterial({
      map: goldTex, color: 0xffffff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0
    }));
    spark.scale.set(1.4, 1.4, 1);
    scene.add(spark);
    var sparkTrail = [];
    for (var si = 0; si < 3; si++) {
      var tm = new THREE.SpriteMaterial({
        map: goldTex, color: 0xeda85a, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0
      });
      var ts = new THREE.Sprite(tm);
      ts.scale.setScalar(0.9 - si * 0.22);
      scene.add(ts);
      sparkTrail.push(ts);
    }

    /* ---- 第 3 幕：星云 ---- */

    var nebula = new THREE.Group();
    nebula.position.set(0.1, 1.25, -1.9);
    nebula.rotation.set(-1.04, 0.22, 0.3);
    scene.add(nebula);

    var nebCount = Math.round(11200 * scale);
    var nebPos = new Float32Array(nebCount * 3);
    var nebColor = new Float32Array(nebCount * 3);
    var nebSeed = new Float32Array(nebCount);
    var nebSize = new Float32Array(nebCount);
    var nebR = new Float32Array(nebCount);
    var nRand = rng(77113);
    var cAmber = new THREE.Color(0xffc98a);
    var cGold = new THREE.Color(0xeda85a);
    var cBlue = new THREE.Color(0x4f86ad);
    var cDust = new THREE.Color(0x2f5f86);
    var tmpColor = new THREE.Color();

    for (var ni = 0; ni < nebCount; ni++) {
      var v = Math.pow(nRand(), 0.62);
      var radius = 0.22 + v * 3.6;
      var arm = ni % 2;
      var spread = (nRand() - 0.5) * (0.34 + 0.5 * radius * 0.25);
      var ang = radius * 2.3 + arm * Math.PI + spread;
      var jitter = (nRand() - 0.5) * 0.28;
      nebPos[ni * 3] = Math.cos(ang) * radius + jitter;
      nebPos[ni * 3 + 1] = (nRand() - 0.5) * (0.34 - 0.16 * v);
      nebPos[ni * 3 + 2] = Math.sin(ang) * radius + jitter;
      nebR[ni] = clamp(radius / 3.8, 0, 1);
      nebSeed[ni] = nRand();
      nebSize[ni] = 0.011 + nRand() * 0.02 + (radius < 0.9 ? 0.012 : 0);

      if (radius < 0.95) tmpColor.copy(cAmber).lerp(cGold, radius / 0.95);
      else tmpColor.copy(cGold).lerp(cBlue, clamp((radius - 0.95) / 2.4, 0, 1));
      // 外缘铺一层蓝灰尘带
      if (radius > 2.5 && nRand() < 0.45) tmpColor.lerp(cDust, 0.55);
      nebColor[ni * 3] = tmpColor.r;
      nebColor[ni * 3 + 1] = tmpColor.g;
      nebColor[ni * 3 + 2] = tmpColor.b;
    }

    var nebGeo = new THREE.BufferGeometry();
    nebGeo.setAttribute("position", new THREE.BufferAttribute(nebPos, 3));
    nebGeo.setAttribute("aColor", new THREE.BufferAttribute(nebColor, 3));
    nebGeo.setAttribute("aSeed", new THREE.BufferAttribute(nebSeed, 1));
    nebGeo.setAttribute("aSize", new THREE.BufferAttribute(nebSize, 1));
    nebGeo.setAttribute("aR", new THREE.BufferAttribute(nebR, 1));

    var nebMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 800 }, uReveal: { value: -0.2 }, uOpacity: { value: 0 }
      },
      vertexShader: [
        "attribute vec3 aColor; attribute float aSeed; attribute float aSize; attribute float aR;",
        "uniform float uTime, uScale, uReveal, uOpacity;",
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float show = smoothstep(aR - 0.10, aR + 0.06, uReveal);",
        "  float tw = 0.80 + 0.20 * sin(uTime * 1.4 + aSeed * 38.0);",
        "  gl_PointSize = max(1.0, aSize * uScale / -mv.z) * (0.85 + show * 0.4);",
        "  vColor = aColor;",
        "  vAlpha = uOpacity * show * tw;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vColor; varying float vAlpha;",
        "void main(){",
        "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
        "  float d = dot(c, c);",
        "  if (d > 1.0) discard;",
        "  float a = (exp(-d * 4.5) + exp(-d * 1.5) * 0.3) * vAlpha;",
        "  gl_FragColor = vec4(vColor * a, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var nebPoints = new THREE.Points(nebGeo, nebMat);
    nebula.add(nebPoints);

    // 尘埃光晕：大颗粒、低亮度，让旋臂有体积而不是一圈虚线
    var hazeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 800 }, uReveal: { value: -0.2 }, uOpacity: { value: 0 }
      },
      vertexShader: [
        "attribute float aSeed; attribute float aSize; attribute float aR;",
        "uniform float uTime, uScale, uReveal, uOpacity;",
        "varying float vAlpha;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  float show = smoothstep(aR - 0.10, aR + 0.06, uReveal);",
        "  gl_PointSize = max(1.0, aSize * 6.0 * uScale / -mv.z);",
        "  vAlpha = uOpacity * show * 0.30;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying float vAlpha;",
        "void main(){",
        "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
        "  float d = dot(c, c);",
        "  if (d > 1.0) discard;",
        "  float a = exp(-d * 2.2) * vAlpha;",
        "  gl_FragColor = vec4(vec3(0.72, 0.62, 0.52) * a, a);",
        "}"
      ].join("\n"),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    nebula.add(new THREE.Points(nebGeo, hazeMat));

    // 云核
    var core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture([
        [0, "rgba(255,250,238,1)"],
        [0.12, "rgba(255,219,166,0.95)"],
        [0.34, "rgba(237,168,90,0.42)"],
        [0.68, "rgba(237,168,90,0.10)"],
        [1, "rgba(237,168,90,0)"]
      ]),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    core.scale.setScalar(1.2);
    nebula.add(core);

    nebula.updateMatrixWorld(true);

    // 飞入星云的金光：先走弧线，再贴一条旋臂绕向中心
    var entryFrom = new THREE.Vector3(waveOrigin.x, waveOrigin.y + 1.0, waveOrigin.z + 0.6);
    var rimLocal = new THREE.Vector3(Math.cos(0.6) * 3.3, 0, Math.sin(0.6) * 3.3);
    var rimWorld = rimLocal.clone().applyMatrix4(nebula.matrixWorld);
    var arcMid = entryFrom.clone().lerp(rimWorld, 0.5);
    arcMid.y += 1.6;
    arcMid.z -= 0.6;
    var arc = new THREE.QuadraticBezierCurve3(entryFrom, arcMid, rimWorld);
    var streak = new THREE.Sprite(new THREE.SpriteMaterial({
      map: goldTex, color: 0xfff2dc, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0
    }));
    streak.scale.setScalar(1.05);
    scene.add(streak);
    var streakTail = [];
    for (var ti = 0; ti < 6; ti++) {
      var tmat = new THREE.SpriteMaterial({
        map: goldTex, color: 0xf5c98a, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0
      });
      var tsp = new THREE.Sprite(tmat);
      tsp.scale.setScalar(0.8 - ti * 0.1);
      scene.add(tsp);
      streakTail.push(tsp);
    }

    function streakPos(u, out) {
      // u: 0→1 全程；0.62 之前走弧线，之后贴旋臂
      if (u < 0.62) {
        arc.getPoint(u / 0.62, out);
        return out;
      }
      var t2 = (u - 0.62) / 0.38;
      var ang = 0.6 + t2 * Math.PI * 3.1;
      var radius = 3.3 * Math.pow(1 - t2, 1.35) + 0.06;
      out.set(Math.cos(ang) * radius, Math.sin(t2 * 6.0) * 0.05 * (1 - t2), Math.sin(ang) * radius);
      out.applyMatrix4(nebula.matrixWorld);
      return out;
    }

    /* ---- 第 4 幕：回卷成日与山 ---- */

    var morph = null;
    var trail = null;
    var sun = null;
    var sunShock = null;
    var sunRays = null;
    var ridges = [];

    function buildMorph() {
      var world = new THREE.Matrix4();
      world.copy(nebula.matrixWorld);
      var count = nebCount;
      var mPos = new Float32Array(count * 3);
      var mStart = new Float32Array(count * 3);
      var mTarget = new Float32Array(count * 3);
      var mColor = new Float32Array(count * 3);
      var mSize = new Float32Array(count);
      var mDelay = new Float32Array(count);
      var mKind = new Uint8Array(count);
      var mPolar = new Float32Array(count * 4); // rs, ts, rd, td
      var mBaseColor = new Float32Array(nebColor);
      var sunCenter = new THREE.Vector3(0.0, 0.55, 0.35);
      var v3 = new THREE.Vector3();
      var mr = rng(31337);

      function ridgeY(x, which) {
        var base = which === 0 ? -1.62 : -2.24;
        return base + 0.3 * Math.sin(x * 1.05 + 0.7 + which) + 0.15 * Math.sin(x * 2.6 + 2.1) + 0.06 * Math.sin(x * 5.1 + which * 3.0);
      }

      for (var k = 0; k < count; k++) {
        v3.set(nebPos[k * 3], nebPos[k * 3 + 1], nebPos[k * 3 + 2]).applyMatrix4(world);
        mStart[k * 3] = v3.x;
        mStart[k * 3 + 1] = v3.y;
        mStart[k * 3 + 2] = v3.z;
        mPos.set([v3.x, v3.y, v3.z], k * 3);
        mSize[k] = nebSize[k];
        mBaseColor[k * 3] = nebColor[k * 3];
        mBaseColor[k * 3 + 1] = nebColor[k * 3 + 1];
        mBaseColor[k * 3 + 2] = nebColor[k * 3 + 2];

        var isGold = mBaseColor[k * 3] > 0.55 && mBaseColor[k * 3 + 1] > 0.42;
        var rOuter = nebR[k];
        // 外圈先碎：外圈延迟小，内圈稍晚
        var delay = 0.02 + (1 - rOuter) * 0.22 + mr() * 0.10;

        if (isGold) {
          mKind[k] = 1;
          var u1 = mr() * 2 - 1;
          var th1 = mr() * Math.PI * 2;
          var rad = 0.32 + Math.pow(mr(), 0.5) * 0.42;
          var sq1 = Math.sqrt(1 - u1 * u1);
          var tx = sunCenter.x + Math.cos(th1) * sq1 * rad;
          var ty = sunCenter.y + u1 * rad * 0.92;
          var tz = sunCenter.z + Math.sin(th1) * sq1 * rad;
          var rs = Math.hypot(v3.x - sunCenter.x, v3.z - sunCenter.z);
          var ts = Math.atan2(v3.z - sunCenter.z, v3.x - sunCenter.x);
          var rd = Math.hypot(tx - sunCenter.x, tz - sunCenter.z);
          var td = Math.atan2(tz - sunCenter.z, tx - sunCenter.x);
          mPolar[k * 4] = rs; mPolar[k * 4 + 1] = ts; mPolar[k * 4 + 2] = rd; mPolar[k * 4 + 3] = td;
          mPos[k * 3] = tx; mPos[k * 3 + 1] = ty; mPos[k * 3 + 2] = tz;
          mTarget[k * 3] = tx; mTarget[k * 3 + 1] = ty; mTarget[k * 3 + 2] = tz;
        } else {
          mKind[k] = 2;
          var which = k % 2;
          var ux = mr();
          var x = -4.6 + ux * 9.2;
          var y = ridgeY(x, which) + (mr() - 0.5) * 0.06;
          var z = 0.15 + which * 0.22 + mr() * 0.5;
          var rs2 = Math.hypot(v3.x, v3.z + 1.2);
          var ts2 = Math.atan2(v3.z + 1.2, v3.x);
          var rd2 = Math.hypot(x, z + 1.2);
          var td2 = Math.atan2(z + 1.2, x);
          mPolar[k * 4] = rs2; mPolar[k * 4 + 1] = ts2; mPolar[k * 4 + 2] = rd2; mPolar[k * 4 + 3] = td2;
          mPos[k * 3] = x; mPos[k * 3 + 1] = y; mPos[k * 3 + 2] = z;
          mTarget[k * 3] = x; mTarget[k * 3 + 1] = y; mTarget[k * 3 + 2] = z;
        }
        mDelay[k] = clamp(delay, 0.02, 0.42);
        mColor[k * 3] = mBaseColor[k * 3];
        mColor[k * 3 + 1] = mBaseColor[k * 3 + 1];
        mColor[k * 3 + 2] = mBaseColor[k * 3 + 2];
      }

      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
      geo.setAttribute("aColor", new THREE.BufferAttribute(mColor, 3));
      geo.setAttribute("aSize", new THREE.BufferAttribute(mSize, 1));
      var mat = new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 800 }, uOpacity: { value: 1 } },
        vertexShader: [
          "attribute vec3 aColor; attribute float aSize;",
          "uniform float uScale, uOpacity;",
          "varying vec3 vColor;",
          "void main(){",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  gl_PointSize = max(1.0, aSize * uScale / -mv.z);",
          "  gl_Position = projectionMatrix * mv;",
          "  vColor = aColor * uOpacity;",
          "}"
        ].join("\n"),
        fragmentShader: [
          "varying vec3 vColor;",
          "void main(){",
          "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
          "  float d = dot(c, c);",
          "  if (d > 1.0) discard;",
          "  float a = (exp(-d * 4.0) + exp(-d * 1.6) * 0.28);",
          "  gl_FragColor = vec4(vColor * a, a);",
          "}"
        ].join("\n"),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      var points = new THREE.Points(geo, mat);
      scene.add(points);

      // 太阳
      sun = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture([
          [0, "rgba(255,252,244,1)"],
          [0.16, "rgba(255,227,178,0.98)"],
          [0.38, "rgba(247,183,110,0.5)"],
          [0.7, "rgba(237,168,90,0.12)"],
          [1, "rgba(237,168,90,0)"]
        ]),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      }));
      sun.position.copy(sunCenter);
      sun.scale.setScalar(0.01);
      scene.add(sun);

      // 点火：冲击环 + 旋转光芒
      var shock = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ringTexture(),
        color: 0xffe9c9,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      }));
      shock.position.copy(sunCenter);
      scene.add(shock);
      sunShock = shock;

      var rays = new THREE.Sprite(new THREE.SpriteMaterial({
        map: rayTexture(),
        color: 0xffd9a6,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      }));
      rays.position.copy(sunCenter);
      rays.scale.setScalar(4);
      scene.add(rays);
      sunRays = rays;

      // 两道山线
      ridges = [0, 1].map(function (which) {
        var pts = [];
        for (var s = 0; s <= 120; s++) {
          var x = -4.6 + (s / 120) * 9.2;
          pts.push(new THREE.Vector3(x, ridgeY(x, which), 0.2 + which * 0.22));
        }
        var lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        var line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
          color: which === 0 ? 0x86b6d6 : 0x4f86ad,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        }));
        scene.add(line);
        return line;
      });

      // 尾迹
      var trailCount = Math.round(count * 0.035);
      var trailSeg = 3;
      var trailPos = new Float32Array(trailCount * trailSeg * 6);
      var trailColor = new Float32Array(trailCount * trailSeg * 6);
      var trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
      trailGeo.setAttribute("color", new THREE.BufferAttribute(trailColor, 3));
      var trailLine = new THREE.LineSegments(trailGeo, new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      scene.add(trailLine);

      morph = {
        geo: geo,
        points: points,
        pos: mPos,
        start: mStart,
        target: mTarget,
        color: mColor,
        base: mBaseColor,
        size: mSize,
        delay: mDelay,
        kind: mKind,
        polar: mPolar,
        count: count,
        sunCenter: sunCenter,
        material: mat,
        trail: {
          count: trailCount,
          seg: trailSeg,
          pos: trailPos,
          color: trailColor,
          geo: trailGeo,
          line: trailLine,
          history: new Float32Array(trailCount * (trailSeg + 1) * 3),
          init: false
        }
      };

      nebula.visible = false;
    }

    function updateMorph(p, time) {
      if (!morph) return;
      var pos = morph.pos;
      var target = morph.target;
      var start = morph.start;
      var col = morph.color;
      var base = morph.base;
      var polar = morph.polar;
      var delay = morph.delay;
      var kind = morph.kind;
      var count = morph.count;
      var sc = morph.sunCenter;
      var elapsed = p * TL.assembleLen;
      var rise = smooth(1.7, 2.9, elapsed);

      for (var k = 0; k < count; k++) {
        var e = clamp((elapsed - 0.15 - delay[k] * 1.2) / 1.9, 0, 1);
        e = e * e * (3 - 2 * e);
        var rs = polar[k * 4];
        var ts = polar[k * 4 + 1];
        var rd = polar[k * 4 + 2];
        var td = polar[k * 4 + 3];
        var radius = rs + (rd - rs) * e;
        var angle = ts + (td - ts) * e + (1 - e) * 2.4;
        var y = start[k * 3 + 1] + (target[k * 3 + 1] - start[k * 3 + 1]) * e;
        if (kind[k] === 1) {
          pos[k * 3] = sc.x + Math.cos(angle) * radius;
          pos[k * 3 + 2] = sc.z + Math.sin(angle) * radius;
        } else {
          pos[k * 3] = Math.cos(angle) * radius;
          pos[k * 3 + 2] = -1.2 + Math.sin(angle) * radius;
        }
        pos[k * 3 + 1] = y;

        // 亮度：碎片阶段保留本色，落位后太阳更亮、山线更冷
        var glow = 1;
        if (kind[k] === 1) glow = 0.9 + e * 0.5 + Math.sin(time * 3 + k) * 0.06 * e;
        else glow = 0.55 + e * 0.25;
        col[k * 3] = base[k * 3] * glow;
        col[k * 3 + 1] = base[k * 3 + 1] * glow;
        col[k * 3 + 2] = base[k * 3 + 2] * glow * (kind[k] === 2 ? 1.25 : 1);
      }
      morph.geo.attributes.position.needsUpdate = true;
      morph.geo.attributes.aColor.needsUpdate = true;

      if (sun) {
        var sunIn = smooth(0.25, 1.9, elapsed);
        sun.material.opacity = sunIn;
        sun.scale.setScalar(0.4 + sunIn * 3.1 + Math.sin(time * 2.4) * 0.08 * sunIn);
        var ignite = elapsed - 1.1;
        if (sunShock) {
          if (ignite > 0 && ignite < 1.5) {
            var ks = ignite / 1.5;
            sunShock.scale.setScalar(0.5 + ks * 8.4);
            sunShock.material.opacity = (1 - ks) * (1 - ks) * 1.1;
          } else {
            sunShock.material.opacity = 0;
          }
        }
        if (sunRays) {
          sunRays.material.opacity = sunIn * 0.6;
          sunRays.scale.setScalar(3.4 + sunIn * 4.6 + Math.sin(time * 1.6) * 0.18);
          sunRays.material.rotation += 0.0018;
        }
      }
      for (var r = 0; r < ridges.length; r++) {
        ridges[r].material.opacity = rise * (0.85 - r * 0.2);
      }

      // 尾迹
      var tr = morph.trail;
      var hist = tr.history;
      if (!tr.init) {
        for (var h = 0; h < tr.count; h++) {
          for (var hs = 0; hs <= tr.seg; hs++) {
            var hi = (h * (tr.seg + 1) + hs) * 3;
            hist[hi] = pos[h * 3];
            hist[hi + 1] = pos[h * 3 + 1];
            hist[hi + 2] = pos[h * 3 + 2];
          }
        }
        tr.init = true;
      }
      var tp = tr.pos;
      var tc = tr.color;
      var stride = tr.seg + 1;
      for (var t = 0; t < tr.count; t++) {
        // 由后向前搬运历史
        for (var s = tr.seg; s > 0; s--) {
          hist[(t * stride + s) * 3] = hist[(t * stride + s - 1) * 3];
          hist[(t * stride + s) * 3 + 1] = hist[(t * stride + s - 1) * 3 + 1];
          hist[(t * stride + s) * 3 + 2] = hist[(t * stride + s - 1) * 3 + 2];
        }
        hist[t * stride * 3] = pos[t * 3];
        hist[t * stride * 3 + 1] = pos[t * 3 + 1];
        hist[t * stride * 3 + 2] = pos[t * 3 + 2];

        for (var seg = 0; seg < tr.seg; seg++) {
          var a = (t * stride + seg) * 3;
          var b2 = (t * stride + seg + 1) * 3;
          var o = (t * tr.seg + seg) * 6;
          tp[o] = hist[a]; tp[o + 1] = hist[a + 1]; tp[o + 2] = hist[a + 2];
          tp[o + 3] = hist[b2]; tp[o + 4] = hist[b2 + 1]; tp[o + 5] = hist[b2 + 2];
          var fade = (1 - seg / tr.seg) * 0.9;
          var c = t * 3;
          tc[o] = base[c] * fade; tc[o + 1] = base[c + 1] * fade; tc[o + 2] = base[c + 2] * fade;
          tc[o + 3] = base[c] * fade * 0.3; tc[o + 4] = base[c + 1] * fade * 0.3; tc[o + 5] = base[c + 2] * fade * 0.3;
        }
      }
      tr.geo.attributes.position.needsUpdate = true;
      tr.geo.attributes.color.needsUpdate = true;
      tr.line.material.opacity = clamp(1 - smooth(2.6, 3.4, elapsed), 0, 1) * 0.55;
    }

    /* ---- 相机 ---- */

    var KEYS = [
      { t: 0.0, pos: [0.0, 0.55, 9.0], look: [0.0, 0.0, 0.2] },
      { t: 2.3, pos: [0.55, 1.15, 9.7], look: [0.55, 0.2, 0.2] },
      { t: 4.1, pos: [2.35, 2.95, 8.4], look: [0.1, 1.05, -1.3] },
      { t: 6.3, pos: [2.75, 3.45, 7.6], look: [0.05, 1.15, -1.6] },
      { t: 8.2, pos: [0.0, 0.95, 8.0], look: [0.0, -0.15, 0.0] },
      { t: 10.2, pos: [0.0, 0.7, 7.5], look: [0.0, -0.3, 0.0] }
    ];
    var camPos = new THREE.Vector3();
    var camLook = new THREE.Vector3();
    var vec = new THREE.Vector3();
    var dir = new THREE.Vector3(PATH[7][0] - PATH[6][0], PATH[7][1] - PATH[6][1], PATH[7][2] - PATH[6][2]).normalize();

    function updateCamera(t) {
      var index = 0;
      while (index < KEYS.length - 2 && t > KEYS[index + 1].t) index++;
      var a = KEYS[index];
      var b = KEYS[index + 1];
      var k = smooth(a.t, b.t, Math.min(t, b.t));
      camPos.set(
        a.pos[0] + (b.pos[0] - a.pos[0]) * k,
        a.pos[1] + (b.pos[1] - a.pos[1]) * k,
        a.pos[2] + (b.pos[2] - a.pos[2]) * k
      );
      camLook.set(
        a.look[0] + (b.look[0] - a.look[0]) * k,
        a.look[1] + (b.look[1] - a.look[1]) * k,
        a.look[2] + (b.look[2] - a.look[2]) * k
      );
      camPos.x += Math.sin(t * 0.24) * 0.09;
      camPos.y += Math.cos(t * 0.19) * 0.05;
      camera.position.copy(camPos).multiplyScalar(fit);
      camera.lookAt(camLook);
    }

    /* ---- 时间线 ---- */

    function resize() {
      var w = Math.max(1, canvas.clientWidth || window.innerWidth);
      var h = Math.max(1, canvas.clientHeight || window.innerHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = 52;
      camera.updateProjectionMatrix();
      // 竖屏把镜头往后挪一点，避免主路和山线被裁掉
      fit = camera.aspect < 0.85 ? Math.min(1.55, 0.72 / Math.max(0.46, camera.aspect)) : 1;
      uScale = (h * renderer.getPixelRatio()) * 0.5 / Math.tan((camera.fov * Math.PI / 180) / 2);
      [dustMat, nodeMat, edgeMat, moteMat, nebMat, hazeMat].forEach(function (m) {
        if (m.uniforms && m.uniforms.uScale) m.uniforms.uScale.value = uScale;
      });
      if (morph) morph.material.uniforms.uScale.value = uScale;
    }

    function frame(now) {
      if (!running) return;
      var t = frozen !== null ? frozen : (now - start) / 1000;

      updateCamera(t);
      dustMat.uniforms.uTime.value = t;
      dustMat.uniforms.uOpacity.value = 0.5 - smooth(TL.end - 0.9, TL.end, t) * 0.32;

      // 第 1 幕：节点网络
      var lit = easeOut(clamp(t / TL.graph, 0, 1)) * 1.2;
      nodeMat.uniforms.uLit.value = lit;
      edgeMat.uniforms.uLit.value = lit;
      nodeMat.uniforms.uTime.value = t;
      var graphFade = 1 - smooth(TL.graph + 1.25, TL.graph + 2.45, t);
      nodeMat.uniforms.uOpacity.value = graphFade;
      edgeMat.uniforms.uOpacity.value = graphFade;

      if (t < TL.graph + 0.3) {
        var cu = clamp(t / (TL.graph - 0.05), 0, 1);
        for (var c = 0; c < comet.length; c++) {
          var uu = clamp(cu - c * 0.022, 0, 1);
          pathCurve.getPoint(uu, vec);
          comet[c].position.copy(vec);
          var appear = c === 0 ? smooth(0.02, 0.16, cu) : 0.55 - c * 0.09;
          comet[c].material.opacity = Math.max(0, appear) * (1 - smooth(TL.graph + 0.1, TL.graph + 0.3, t));
        }
      } else {
        comet.forEach(function (sp) { sp.material.opacity = 0; });
      }

      // 第 2 幕：三层球面波
      var waveEnd = TL.wave + TL.waveLen;
      if (t > TL.wave - 0.05 && t < waveEnd + 1.9) {
        var starts = [TL.wave, TL.wave + 0.2, TL.wave + 0.4];
        for (var s = 0; s < shells.length; s++) {
          var wv = clamp((t - starts[s]) / TL.waveLen, 0, 1);
          var radius = 0.35 + easeOut(wv) * 5.4;
          shells[s].visible = wv > 0 && wv < 1;
          shells[s].scale.setScalar(radius);
          shells[s].material.uniforms.uOpacity.value = (1 - wv) * (s === 0 ? 0.8 : 0.48);
        }
        moteMat.uniforms.uR1.value = 0.35 + easeOut(clamp((t - starts[0]) / TL.waveLen, 0, 1)) * 5.4;
        moteMat.uniforms.uR2.value = 0.35 + easeOut(clamp((t - starts[1]) / TL.waveLen, 0, 1)) * 5.4;
        moteMat.uniforms.uR3.value = 0.35 + easeOut(clamp((t - starts[2]) / TL.waveLen, 0, 1)) * 5.4;
        moteMat.uniforms.uTime.value = t;
        moteMat.uniforms.uOpacity.value = smooth(TL.wave - 0.08, TL.wave + 0.24, t) *
          (1 - smooth(waveEnd + 0.45, waveEnd + 1.15, t));
        motes.visible = true;

        // 金光继续向外走
        var out = clamp((t - (TL.wave + 0.22)) / 1.4, 0, 1);
        spark.position.copy(waveOrigin).addScaledVector(dir, easeOut(out) * 4.6);
        spark.material.opacity = smooth(TL.wave + 0.12, TL.wave + 0.36, t) * (1 - smooth(3.35, 3.8, t));
        spark.scale.setScalar(1.1 + out * 0.5);
        for (var st = 0; st < sparkTrail.length; st++) {
          var ub = clamp(out - (st + 1) * 0.045, 0, 1);
          sparkTrail[st].position.copy(waveOrigin).addScaledVector(dir, easeOut(ub) * 4.6);
          sparkTrail[st].material.opacity = spark.material.opacity * (0.34 - st * 0.09);
        }
      } else {
        shells.forEach(function (m) { m.visible = false; });
        motes.visible = false;
        spark.material.opacity = 0;
        sparkTrail.forEach(function (sp) { sp.material.opacity = 0; });
      }

      // 第 3 幕：倾斜星云
      var nebOut = 1 - smooth(TL.assemble - 0.08, TL.assemble + 0.1, t);
      nebMat.uniforms.uTime.value = t;
      nebMat.uniforms.uReveal.value = 0.02 + smooth(TL.neb, TL.neb + 1.4, t) * 1.25;
      nebMat.uniforms.uOpacity.value = smooth(TL.neb - 0.06, TL.neb + 0.7, t) * nebOut;
      hazeMat.uniforms.uTime.value = t;
      hazeMat.uniforms.uReveal.value = nebMat.uniforms.uReveal.value;
      hazeMat.uniforms.uOpacity.value = nebMat.uniforms.uOpacity.value;
      core.material.opacity = smooth(TL.neb + 0.6, TL.neb + 1.5, t) * nebOut;
      core.scale.setScalar(1.0 + smooth(TL.neb + 1.3, TL.assemble, t) * 0.6);
      if (!morph) nebula.rotation.y = 0.22 + Math.sin(t * 0.35) * 0.06;

      if (t > TL.streak - 0.1 && t < TL.assemble + 0.3) {
        var su = clamp((t - TL.streak) / (TL.assemble - TL.streak - 0.12), 0, 1);
        streakPos(su, vec);
        streak.position.copy(vec);
        streak.material.opacity = smooth(TL.streak, TL.streak + 0.24, t) * (1 - smooth(TL.assemble - 0.2, TL.assemble + 0.05, t));
        streak.scale.setScalar(0.85 + (1 - Math.abs(su - 0.5) * 2) * 0.4);
        for (var q = 0; q < streakTail.length; q++) {
          streakPos(clamp(su - 0.016 * (q + 1), 0, 1), vec);
          streakTail[q].position.copy(vec);
          streakTail[q].material.opacity = streak.material.opacity * (0.42 - q * 0.06);
        }
      } else {
        streak.material.opacity = 0;
        streakTail.forEach(function (sp) { sp.material.opacity = 0; });
      }

      // 第 4 幕：回卷成日与山
      if (t > TL.assemble && !morph) buildMorph();
      if (morph) {
        var mp = clamp((t - TL.assemble) / TL.assembleLen, 0, 1);
        updateMorph(mp, t);
      }

      // 字幕
      var idx = t < TL.graph + 0.25 ? 0 : t < TL.neb + 0.2 ? 1 : t < TL.assemble + 0.2 ? 2 : t < 8.45 ? 3 : 4;
      if (idx !== phase && !finished) {
        phase = idx;
        hooks.onPhase(idx);
      }

      if (hooks.onTime) hooks.onTime(t);
      renderer.render(scene, camera);

      if (t >= TL.end - 0.06 && !finished) {
        finished = true;
        hooks.onFinish();
      }
      if (t < TL.end + 2.8) raf = requestAnimationFrame(frame);
      else stop();
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    resize();
    window.addEventListener("resize", resize);

    return {
      start: function () {
        start = performance.now();
        resize();
        raf = requestAnimationFrame(frame);
      },
      dispose: function () {
        stop();
        window.removeEventListener("resize", resize);
        try { renderer.dispose(); } catch (e) { /* 忽略 */ }
      },
      seek: function (seconds) { frozen = seconds; }
    };
  }
})();
