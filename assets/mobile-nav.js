/*
 * 移动端抽屉导航。
 * 复用页面已有的 .topnav 链接，不新增导航配置；
 * 只在 ≤899px 构建，桌面端不生成任何节点。
 */
(() => {
  const topbar = document.querySelector(".topbar-inner");
  const nav = document.querySelector(".topnav");
  if (!topbar || !nav) return;
  if (!window.matchMedia("(max-width: 899px)").matches) return;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "nav-toggle";
  toggle.setAttribute("aria-label", "打开导航菜单");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "m-drawer");
  toggle.innerHTML = "<span></span><span></span><span></span>";

  const drawer = document.createElement("div");
  drawer.className = "m-drawer";
  drawer.id = "m-drawer";
  drawer.innerHTML = `
    <div class="m-drawer__panel" role="dialog" aria-modal="true" aria-label="页面导航">
      <button type="button" class="m-drawer__close" aria-label="关闭导航菜单">×</button>
      <p class="m-drawer__title">页面导航</p>
      <nav class="m-drawer__links"></nav>
    </div>`;

  const panel = drawer.querySelector(".m-drawer__panel");
  const links = drawer.querySelector(".m-drawer__links");
  const closeBtn = drawer.querySelector(".m-drawer__close");

  nav.querySelectorAll("a").forEach((link) => {
    const item = link.cloneNode(true);
    if (link.getAttribute("aria-current") === "page") {
      item.setAttribute("aria-current", "page");
    }
    item.addEventListener("click", () => setOpen(false));
    links.appendChild(item);
  });

  // 补一条「首页」：顶部导航里只有章节链接
  const home = document.createElement("a");
  home.href = "index.html";
  home.textContent = "首页";
  const currentFile = (location.pathname.split("/").pop() || "index.html");
  if (currentFile === "index.html" || currentFile === "") home.setAttribute("aria-current", "page");
  home.addEventListener("click", () => setOpen(false));
  links.insertBefore(home, links.firstChild);

  // 登录后把「个人信息」也放进抽屉，窄屏时入口更明确
  try {
    const raw = localStorage.getItem("advisor.ask.user") || sessionStorage.getItem("advisor.ask.user");
    if (raw) {
      const me = document.createElement("a");
      me.href = "me.html";
      me.textContent = "个人信息";
      me.addEventListener("click", () => setOpen(false));
      if (currentFile === "me.html") me.setAttribute("aria-current", "page");
      links.insertBefore(me, home.nextSibling);
    }
  } catch (error) { /* 隐私模式忽略 */ }

  topbar.appendChild(toggle);
  document.body.appendChild(drawer);

  let lastFocus = null;

  function setOpen(open) {
    drawer.classList.toggle("is-open", open);
    document.body.classList.toggle("m-nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "关闭导航菜单" : "打开导航菜单");
    if (open) {
      lastFocus = document.activeElement;
      const first = links.querySelector("a");
      window.setTimeout(() => (first || closeBtn).focus(), 120);
    } else if (lastFocus && typeof lastFocus.focus === "function") {
      lastFocus.focus();
    }
  }

  toggle.addEventListener("click", () => {
    setOpen(!drawer.classList.contains("is-open"));
  });

  closeBtn.addEventListener("click", () => setOpen(false));

  drawer.addEventListener("click", (event) => {
    if (!panel.contains(event.target)) setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("is-open")) setOpen(false);
  });

  const desktop = window.matchMedia("(min-width: 900px)");
  desktop.addEventListener?.("change", (event) => {
    if (event.matches) setOpen(false);
  });
})();
