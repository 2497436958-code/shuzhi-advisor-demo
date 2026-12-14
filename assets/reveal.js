/*
 * 滚动进入：给 .reveal 元素加 .in。
 * - 桌面与移动同一套；prefers-reduced-motion 时直接显示。
 * - MutationObserver 覆盖动态插入的卡片（报告结果、问答消息）。
 */
(() => {
  if (!("IntersectionObserver" in window)) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      }
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

  function show(node) {
    if (reduced.matches) node.classList.add("in");
    else io.observe(node);
  }

  function observe(root) {
    const scope = root || document;
    if (scope.nodeType === 1 && scope.classList.contains("reveal") && !scope.classList.contains("in")) {
      show(scope);
    }
    scope.querySelectorAll?.(".reveal:not(.in)").forEach(show);
  }

  observe(document);

  new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) observe(node);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });

  window.AdvisorReveal = { observe };
})();
