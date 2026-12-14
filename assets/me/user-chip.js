/* user-chip.js —— 登录后在各页顶栏挂一个「个人信息」入口
 * 只在有登录态时出现；单文件离线版没有 me.html，不挂。
 */
(function () {
  "use strict";

  if (window.__ASSETS) return; // 单文件离线版

  var USER_KEY = "advisor.ask.user";
  var VERSION = "20261114e";

  function readUser() {
    try {
      var raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function ensureCss() {
    if (document.querySelector("link[data-user-chip]")) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "assets/me/user-chip.css?v=" + VERSION;
    link.setAttribute("data-user-chip", "1");
    document.head.appendChild(link);
  }

  function mount() {
    var user = readUser();
    if (!user) return;
    var bar = document.querySelector(".topbar-inner");
    if (!bar || bar.querySelector(".user-chip")) return;

    ensureCss();

    var link = document.createElement("a");
    link.className = "user-chip";
    link.href = "me.html";
    link.setAttribute("aria-label", "个人信息：" + (user.name || "访客"));

    var dot = document.createElement("span");
    dot.className = "user-chip__dot";
    dot.setAttribute("aria-hidden", "true");
    var name = document.createElement("span");
    name.className = "user-chip__name";
    name.textContent = user.name || "访客";
    link.dataset.initial = String(user.name || "访客").trim().slice(0, 1) || "访";

    link.appendChild(dot);
    link.appendChild(name);
    if (location.pathname.indexOf("me.html") >= 0) link.setAttribute("aria-current", "page");

    // 窄屏有抽屉菜单按钮时，身份入口放在按钮左边，菜单按钮保持贴右
    var toggle = bar.querySelector(".nav-toggle");
    if (toggle) bar.insertBefore(link, toggle);
    else bar.appendChild(link);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }

  // 入口页是登录之后才写入用户信息，登录完成时再挂一次
  window.addEventListener("shuzhi:entry-login", mount);
})();
