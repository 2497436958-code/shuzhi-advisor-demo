/* me.js —— 个人信息页：称呼、企业资料、开场设置、退出登录
 * 所有数据都在本机浏览器；退出登录会清掉本站写入的全部本地数据并回到开场。
 */
(function () {
  "use strict";

  var USER_KEY = "advisor.ask.user";
  var KB_KEY = "shuzhi.kb.imported";
  var AUTO_KEY = "shuzhi.entry.auto";
  var PREFIX = /^(advisor|shuzhi)\./;

  var $ = function (id) { return document.getElementById(id); };

  function readJSON(storage, key) {
    try {
      var raw = storage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function readUser() {
    return readJSON(localStorage, USER_KEY) || readJSON(sessionStorage, USER_KEY);
  }

  function writeUser(user) {
    try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (error) { /* 隐私模式 */ }
    try { sessionStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (error) { /* 隐私模式 */ }
  }

  function formatTime(iso) {
    if (!iso) return "—";
    var date = new Date(iso);
    if (isNaN(date.getTime())) return "—";
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
      " " + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  /* ---------------- 账号 ---------------- */

  var user = readUser();
  if (!user) {
    location.replace("index.html?entry=1");
    return;
  }

  var nameInput = $("me-name");
  var saveStatus = $("me-save-status");
  nameInput.value = user.name || "";
  $("me-since").textContent = formatTime(user.at);

  function syncChip(name) {
    var chip = document.querySelector(".user-chip__name");
    if (chip) chip.textContent = name;
  }

  $("me-save").addEventListener("click", function () {
    var name = (nameInput.value || "").trim().slice(0, 24);
    if (!name) {
      saveStatus.textContent = "称呼不能为空。";
      nameInput.focus();
      return;
    }
    user.name = name;
    writeUser(user);
    syncChip(name);
    saveStatus.textContent = "已保存，问答页会显示这个称呼。";
  });

  nameInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); $("me-save").click(); }
  });

  /* ---------------- 企业资料 ---------------- */

  var kbBody = $("me-kb-body");
  var kbClear = $("me-kb-clear");
  var kbStatus = $("me-kb-status");

  function renderKb() {
    var store = readJSON(localStorage, KB_KEY) || {};
    var facts = Array.isArray(store.facts) ? store.facts : [];
    var batches = Array.isArray(store.batches) ? store.batches : [];

    if (!facts.length && !batches.length) {
      kbBody.innerHTML = '<p class="me-kb-empty">还没有导入企业资料。导入后这里会显示每次导入的文件数与入库事实数。</p>';
      kbClear.hidden = true;
      return;
    }

    var list = document.createElement("ul");
    list.className = "me-kb";
    batches.slice(-3).reverse().forEach(function (batch) {
      var item = document.createElement("li");
      var left = document.createElement("span");
      var docs = Array.isArray(batch.docs) ? batch.docs.length : 0;
      left.textContent = formatTime(batch.at) + " · " + docs + " 个文件";
      var right = document.createElement("em");
      right.textContent = (batch.count || 0) + " 条事实";
      item.appendChild(left);
      item.appendChild(right);
      list.appendChild(item);
    });

    var summary = document.createElement("p");
    summary.className = "me-meta";
    summary.textContent = "本机累计 " + facts.length + " 条事实，来自 " +
      (batches.length ? "最近 " + Math.min(3, batches.length) + " 次导入" : "历史导入") + "。";

    kbBody.innerHTML = "";
    kbBody.appendChild(summary);
    kbBody.appendChild(list);
    kbClear.hidden = false;
  }

  kbClear.addEventListener("click", function () {
    try { localStorage.removeItem(KB_KEY); } catch (error) { /* 隐私模式 */ }
    kbStatus.textContent = "已清空本机企业资料。";
    renderKb();
  });

  renderKb();

  /* ---------------- 开场设置 ---------------- */

  var animInput = $("me-anim");
  var animStatus = $("me-anim-status");

  var auto = true;
  try { auto = localStorage.getItem(AUTO_KEY) !== "0"; } catch (error) { /* 隐私模式 */ }
  animInput.checked = auto;

  animInput.addEventListener("change", function () {
    try {
      if (animInput.checked) localStorage.removeItem(AUTO_KEY);
      else localStorage.setItem(AUTO_KEY, "0");
    } catch (error) {
      animStatus.textContent = "当前浏览器不允许保存设置（隐私模式）。";
      return;
    }
    animStatus.textContent = animInput.checked ? "下次打开会播放开场动画。" : "已关闭，下次打开直接进入登录卡。";
  });

  /* ---------------- 退出登录 ---------------- */

  function purge(storage) {
    if (!storage) return;
    var keys = [];
    for (var i = 0; i < storage.length; i++) keys.push(storage.key(i));
    keys.forEach(function (key) {
      if (PREFIX.test(key)) storage.removeItem(key);
    });
  }

  $("me-logout").addEventListener("click", function () {
    try {
      purge(localStorage);
      purge(sessionStorage);
      sessionStorage.clear();
    } catch (error) { /* 隐私模式 */ }
    location.replace("index.html?entry=1");
  });
})();
