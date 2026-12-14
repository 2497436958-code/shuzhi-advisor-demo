/* 所有页面共用：滚动后给顶栏加 is-stuck（首页原本由 app.js 处理，这里兜住其余页面） */
(() => {
  const bar = document.getElementById("topbar");
  if (!bar) return;
  const sync = () => bar.classList.toggle("is-stuck", window.scrollY > 8);
  sync();
  window.addEventListener("scroll", sync, { passive: true });
})();
