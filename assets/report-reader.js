/* report-reader.js —— 报告阅读器：深目录、段落批注、报告 Agent
   分工：政策 Agent 只读政策原文；问答 Agent 管企业现状与工具调用；
        报告 Agent 只解释"这一页为什么这么写"，不检索政策全文、不改结论。 */
(() => {
  "use strict";

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  const GROUPS = [
    { id: "sec-overview", label: "概览" },
    { id: "sec-diagnosis", label: "一 · 诊断", sub: "#out-diagnosis" },
    { id: "sec-pathway", label: "二 · 改造路径", sub: "#out-pathway" },
    { id: "sec-ranking", label: "三 · 投入产出", sub: "#out-ranking" },
    { id: "sec-policy", label: "四 · 政策依据", sub: "#out-policy" },
    { id: "sec-project-plan", label: "五 · 执行清单", sub: "#out-project-plan" },
    { id: "sec-assumptions", label: "附 · 口径与假设" },
  ];

  /* ---------------- 目录 ---------------- */

  function shortText(node, max = 20) {
    const kind = node.querySelector(".ai-card__kind");
    if (kind) {
      const title = (node.querySelector(".ai-card__conclusion") || {}).textContent || "";
      const head = kind.textContent.split("·")[0].trim();
      const tail = title.split("，")[0].replace(/\s+/g, "");
      return (head + "｜" + (tail.length > max ? tail.slice(0, max) : tail)).trim();
    }
    const strong = node.querySelector("h4, strong, b, .path-title, .rank-title");
    const text = (strong ? strong.textContent : node.textContent || "").replace(/\s+/g, " ").trim();
    return text.length > max ? text.slice(0, max) : text;
  }

  function buildToc() {
    const host = $("#report-toc");
    const counter = $("#toc-count");
    if (!host) return;
    host.textContent = "";

    let total = 0;
    GROUPS.forEach((group) => {
      const target = document.getElementById(group.id) || document.querySelector("[data-anchor='" + group.id + "']");
      if (!target) return;
      const container = group.sub ? $(group.sub) : null;
      const items = container
        ? [...container.children].filter((n) => ["ARTICLE", "DIV", "SECTION"].includes(n.tagName))
        : [];
      // 有子项时用分组标题 + 子项；没有子项时只给一条链接，避免同名重复
      if (!items.length) {
        const link = document.createElement("a");
        link.href = "#" + target.id;
        link.textContent = group.label.replace(/^.*?·\s*/, "");
        host.appendChild(link);
        total += 1;
        return;
      }
      const head = document.createElement("p");
      head.className = "reader-tree__group";
      head.textContent = group.label;
      host.appendChild(head);

      items.forEach((item, index) => {
        if (!item.id) item.id = group.id + "-" + (index + 1);
        const sub = document.createElement("a");
        sub.href = "#" + item.id;
        sub.className = "is-sub";
        const n = document.createElement("span");
        n.textContent = String(index + 1).padStart(2, "0") + " ";
        sub.appendChild(n);
        sub.appendChild(document.createTextNode(shortText(item, 20)));
        sub.title = (item.querySelector(".ai-card__conclusion") || item).textContent.trim().slice(0, 80);
        host.appendChild(sub);
        total += 1;
      });
    });

    if (counter) counter.textContent = "";

    host.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", (event) => {
        event.preventDefault();
        const target = document.querySelector(a.getAttribute("href"));
        if (!target) return;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        if (target.classList.contains("ai-card")) focusCard(target, true);
      });
    });
    bindScrollSpy();
  }

  let spyBound = false;
  function bindScrollSpy() {
    if (spyBound) return;
    spyBound = true;
    const update = () => {
      const line = window.innerHeight * 0.3;
      let active = null;
      $$("#report-toc a").forEach((a) => {
        const el = document.querySelector(a.getAttribute("href"));
        if (el && el.getBoundingClientRect().top <= line) active = a;
        a.classList.remove("is-active");
      });
      if (active) active.classList.add("is-active");
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------------- 批注浮层 ---------------- */

  const tip = $("#report-tip");

  function hideTip() { if (tip) tip.hidden = true; }

  /* 浮层贴着触发点放，靠近屏幕底部时向上翻 */
  function placeTip(x, y) {
    if (!tip) return;
    const margin = 12;
    const w = tip.offsetWidth || 340;
    const h = tip.offsetHeight || 160;
    let left = Math.min(Math.max(margin, x - w / 2), window.innerWidth - w - margin);
    let top = y + 14;
    if (top + h > window.innerHeight - margin) top = y - h - 14;
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(Math.max(margin, top)) + "px";
  }

  function showTipAt(x, y, title, body, quoteText) {
    if (!tip) return;
    tip.innerHTML = "";
    const h = document.createElement("strong");
    h.textContent = title;
    tip.appendChild(h);
    const p = document.createElement("div");
    p.textContent = body;
    tip.appendChild(p);
    if (quoteText) {
      const ask = document.createElement("a");
      ask.href = "#";
      ask.textContent = "就这段问报告 Agent →";
      ask.addEventListener("click", (event) => {
        event.preventDefault();
        hideTip();
        openAgent(quoteText, true);
      });
      tip.appendChild(ask);
    }
    tip.hidden = false;
    placeTip(x, y);
  }

  function focusCard(card, openTip, point) {
    $$(".ai-card.is-focus").forEach((n) => n.classList.remove("is-focus"));
    card.classList.add("is-focus");
    if (!openTip) return;
    const kind = (card.querySelector(".ai-card__kind") || {}).textContent || "诊断结论";
    const concl = (card.querySelector(".ai-card__conclusion") || {}).textContent || "";
    const reasons = [...card.querySelectorAll(".ai-card__reasons li")].map((li) => li.textContent).join("；");
    const rect = card.getBoundingClientRect();
    const x = point ? point.x : rect.left + Math.min(rect.width / 2, 240);
    const y = point ? point.y : rect.top + 40;
    showTipAt(x, y, kind, concl + (reasons ? "　依据：" + reasons.slice(0, 120) + "…" : ""), concl);
  }

  /* 选中一段话 → 就近浮出小按钮 → 直接问报告 Agent */
  let chip = null;

  function ensureChip() {
    if (chip) return chip;
    chip = document.createElement("button");
    chip.type = "button";
    chip.className = "sel-chip";
    chip.textContent = "就这段问报告 Agent";
    chip.hidden = true;
    chip.addEventListener("mousedown", (e) => e.preventDefault());
    chip.addEventListener("click", () => {
      const quote = chip.dataset.quote || "";
      hideChip();
      if (quote) openAgent(quote, true);
    });
    document.body.appendChild(chip);
    return chip;
  }

  function hideChip() {
    if (chip) chip.hidden = true;
  }

  function bindSelection() {
    const paper = $("#report-paper");
    if (!paper) return;
    document.addEventListener("mouseup", (event) => {
      if (chip && event.target.closest(".sel-chip")) return;
      window.setTimeout(() => {
        const sel = window.getSelection();
        const text = sel ? String(sel).trim() : "";
        if (!text || text.length < 6 || !sel.anchorNode || !paper.contains(sel.anchorNode)) {
          hideChip();
          return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const c = ensureChip();
        c.dataset.quote = text.slice(0, 300);
        c.hidden = false;
        const w = c.offsetWidth || 150;
        const left = Math.min(Math.max(8, rect.left + rect.width / 2 - w / 2), window.innerWidth - w - 8);
        let top = rect.top - 42;
        if (top < 70) top = rect.bottom + 10;
        c.style.left = Math.round(left) + "px";
        c.style.top = Math.round(top) + "px";
      }, 10);
    });
    document.addEventListener("mousedown", (event) => {
      if (!event.target.closest(".sel-chip")) hideChip();
    });
    window.addEventListener("scroll", () => { hideChip(); hideTip(); }, { passive: true });
  }

  function annotate() {
    const paper = $("#report-paper");
    if (!paper) return;
    paper.addEventListener("click", (event) => {
      const card = event.target.closest(".ai-card");
      if (card) {
        focusCard(card, true, { x: event.clientX, y: event.clientY });
        return;
      }
      hideTip();
    });
    paper.addEventListener("mouseover", (event) => {
      const dot = event.target.closest(".anchor-dot");
      if (!dot) return;
      showTipAt(event.clientX, event.clientY + 12, dot.dataset.title || "说明",
        dot.dataset.body || "", dot.dataset.quote || "");
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
    window.addEventListener("scroll", hideTip, { passive: true });
  }

  /* ---------------- 渲染完成后的处理 ---------------- */

  /* 纸面适配：把引擎生成的深色版文案改成报告口径 */
  function normalizePaper() {
    const names = window.__scenarioNames || {};

    $$("#out-pathway .step").forEach((step) => {
      const title = step.querySelector(".step-title");
      if (title) {
        title.textContent = title.textContent.replace(/（目标场景[^）]*）/g, "").trim();
      }
      $$(".pairs .pair", step).forEach((pair) => {
        const dt = (pair.querySelector("dt") || {}).textContent || "";
        if (dt.indexOf("投入区间") >= 0) { pair.remove(); return; }
        if (dt.trim() === "目标场景") {
          const dd = pair.querySelector("dd");
          if (!dd) return;
          const m = (dd.textContent || "").match(/S\d+/);
          if (m && names[m[0]] && dd.textContent.indexOf(names[m[0]]) < 0) {
            dd.textContent = dd.textContent.replace(m[0], m[0] + " " + names[m[0]]);
          }
        }
      });
    });

    // 表格表头统一居中，避免长标签挤压
    $$("#report-paper table th").forEach((th) => { th.style.textAlign = "center"; });
  }

  function onRendered() {
    const head = $("#result-head");
    const panel = $("#output-panel");
    if (!head || head.hidden) return;
    const ph = $("#report-placeholder");
    if (ph) ph.hidden = true;

    const select = $("#fixture-select");
    const opt = select && select.options[select.selectedIndex] ? select.options[select.selectedIndex].textContent : "";
    const label = (opt || "").split("（")[0].trim();
    const meta = $("#doc-meta");
    if (meta) {
      meta.textContent = label || "企业";
    }
    normalizePaper();
    buildToc();
  }

  function watch() {
    const panel = $("#output-panel");
    if (!panel) return;
    let timer = null;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onRendered, 120);
    };
    new MutationObserver(schedule).observe(panel, { childList: true, subtree: true });
    const head = $("#result-head");
    if (head) new MutationObserver(schedule).observe(head, { attributes: true, attributeFilter: ["hidden"] });
    schedule();
  }

  /* ---------------- 报告 Agent ---------------- */

  const agent = $("#report-agent");
  const fab = $("#report-agent-fab");
  const log = $("#report-log");
  const busy = { on: false };

  function openAgent(quote, autoAsk) {
    if (!agent) return;
    agent.hidden = false;
    if (fab) fab.hidden = true;
    const box = $("#report-quote");
    if (quote) { box.hidden = false; box.textContent = "「" + quote.slice(0, 160) + "」"; }
    else { box.hidden = true; box.textContent = ""; }
    window.__reportPendingQuote = quote || "";
    $("#report-input").focus({ preventScroll: true });
    if (autoAsk && quote) ask("这一段在报告里起什么作用？", quote);
  }

  function closeAgent() {
    agent.hidden = true;
    if (fab) fab.hidden = false;
    window.__reportPendingQuote = "";
  }

  function say(role, text) {
    const node = document.createElement("div");
    node.className = "mini-msg mini-msg--" + role;
    node.textContent = text;
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }

  function sayAnswer(text) {
    const node = document.createElement("div");
    node.className = "mini-msg mini-msg--bot";
    text.split(/\n+/).filter(Boolean).forEach((line) => {
      const p = document.createElement("p");
      p.textContent = line.replace(/^[-*]\s*/, "· ");
      node.appendChild(p);
    });
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
  }

  function paperChunks() {
    const paper = $("#report-paper");
    if (!paper) return [];
    const out = [];
    $$("h3, h4, .ai-card__conclusion, .ai-card__quote, .ai-card__reasons li, p, td", paper).forEach((node) => {
      const text = (node.textContent || "").replace(/\s+/g, " ").trim();
      if (text.length < 12) return;
      const section = node.closest(".out-section");
      out.push({
        text,
        section: section ? (section.querySelector("h3") || {}).textContent || "" : "概览",
      });
    });
    return out;
  }

  function grams(text) {
    const out = [];
    (String(text).match(/[\u4e00-\u9fa5]+/g) || []).forEach((run) => {
      if (run.length === 1) out.push(run);
      for (let i = 0; i < run.length - 1; i += 1) out.push(run.slice(i, i + 2));
    });
    (String(text).match(/[a-zA-Z0-9]+/g) || []).forEach((t) => out.push(t.toLowerCase()));
    return out;
  }

  function retrieve(query, k) {
    const chunks = paperChunks();
    const terms = [...new Set(grams(query))];
    if (!terms.length || !chunks.length) return [];
    return chunks
      .map((c) => {
        const set = new Set(grams(c.text));
        let score = 0;
        terms.forEach((t) => { if (set.has(t)) score += 1; });
        return { c, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map((r) => r.c);
  }

  function overviewFacts() {
    const score = ($("#score-value") || {}).textContent || "—";
    const level = ($("#level-value") || {}).textContent || "—";
    const gap = ($("#gap-line") || {}).textContent || "";
    const diag = $$("#out-diagnosis .ai-card").length;
    return `当前报告：得分 ${score} / 100，等级「${level}」。${gap} 诊断结论 ${diag} 条。`;
  }

  async function callLLM(question, quote, hits) {
    const context = hits.map((h, i) => `[${i + 1}]（${h.section}）${h.text}`).join("\n");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 26000);
    try {
      const res = await fetch("/api/llm/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer server-side" },
        signal: controller.signal,
        body: JSON.stringify({
          model: "deepseek-chat",
          temperature: 0.2,
          messages: [
            {
              role: "system",
              content: "你是这份诊断报告的解释员，不是顾问也不是政策检索器。只依据给定的报告段落回答：" +
                "解释这条结论卡在哪条判据、排序为什么这样、数字从哪来。用中文，3 到 5 句，" +
                "引用段落时标编号如 [2]。报告里没有的内容不要补充；需要政策原文或企业档案时，" +
                "说明「请到政策坐标或智能问答页查」。不要给出新的改造建议。",
            },
            {
              role: "user",
              content: (quote ? "用户选中的报告段落：" + quote + "\n\n" : "") +
                "问题：" + question + "\n\n报告段落：\n" + context,
            },
          ],
        }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const text = data && data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content.trim() : "";
      if (!text) throw new Error("empty");
      return text;
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function ask(question, quote) {
    if (busy.on || !question) return;
    busy.on = true;
    say("user", (quote ? "（选中报告段落）" : "") + question);
    const pending = say("bot", "正在翻这一页…");
    try {
      const hits = retrieve(quote ? quote + " " + question : question, 4);
      const facts = overviewFacts();
      let answer = "";
      try {
        answer = await callLLM(question, quote, hits);
      } catch (error) {
        answer = "";
      }
      pending.remove();
      if (!answer) {
        sayAnswer(facts);
        if (hits.length) {
          sayAnswer("报告里相关的段落：");
          hits.slice(0, 3).forEach((h, i) => sayAnswer(`[${i + 1}] ${h.text.slice(0, 110)}…（${h.section}）`));
        } else {
          sayAnswer("这一页没有直接对应的段落。换个问法，或去政策坐标查原文、去智能问答查企业现状。");
        }
      } else {
        sayAnswer(answer);
      }
    } finally {
      busy.on = false;
    }
  }

  /* ---------------- 绑定 ---------------- */

  function bind() {
    if (fab) fab.addEventListener("click", () => openAgent(""));
    const close = $("#report-agent-close");
    if (close) close.addEventListener("click", closeAgent);
    const form = $("#report-form");
    if (form) {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const input = $("#report-input");
        const q = input.value.trim();
        if (!q) return;
        input.value = "";
        const quote = window.__reportPendingQuote || "";
        ask(q, quote);
      });
    }
    $$(".report-agent .mini-agent__chips button").forEach((btn) => {
      btn.addEventListener("click", () => ask(btn.dataset.q, window.__reportPendingQuote || ""));
    });
    const openForm = $("#btn-open-form");
    if (openForm) {
      openForm.addEventListener("click", () => {
        const panel = $("#panel-input");
        if (!panel) return;
        panel.hidden = !panel.hidden;
        if (!panel.hidden) panel.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    annotate();
    bindSelection();
    watch();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
