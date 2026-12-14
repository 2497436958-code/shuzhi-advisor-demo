/* 政策原文阅读器：目录树 + 纸张正文 + 选中即问（RAG） */
(() => {
  "use strict";

  const state = { docs: [], chunks: [], current: null, busy: false };
  const $ = (sel, root) => (root || document).querySelector(sel);

  /* ---------------- 数据 ---------------- */

  async function boot() {
    let docs = [];
    try {
      const [docsRes, attachRes, textRes] = await Promise.all([
        fetch("data/policy_docs.json", { headers: { Accept: "application/json" } }),
        fetch("data/policy_attachments.json", { headers: { Accept: "application/json" } }).catch(() => null),
        fetch("data/policy_attachments_text.json", { headers: { Accept: "application/json" } }).catch(() => null),
      ]);
      if (!docsRes.ok) throw new Error("HTTP " + docsRes.status);
      docs = await docsRes.json();
      state.attachments = attachRes && attachRes.ok ? await attachRes.json() : {};
      state.attachText = textRes && textRes.ok ? await textRes.json() : {};
    } catch (error) {
      document.title = "政策正文未能载入 · 数改指导智能体";
      $("#reader-doc").innerHTML =
        '<p class="paper-note">正文数据读取失败（' + String(error.message || error) +
        "）。可直接打开原文页查看，或返回政策坐标重试。</p>";
      return;
    }
    state.docs = docs;
    buildChunks();
    renderToc();
    $("#toc-count").textContent = docs.length + " 篇";
    const wanted = new URLSearchParams(location.search).get("doc");
    selectDoc(docs.some((d) => d.id === wanted) ? wanted : docs[0].id, { push: false });
  }

  function buildChunks() {
    const chunks = [];
    state.docs.forEach((doc) => {
      doc.sections.forEach((sec) => {
        (sec.ps || []).forEach((text) => {
          if (text.length < 18) return;
          chunks.push({
            docId: doc.id,
            title: doc.title,
            date: doc.date,
            publisher: doc.publisher,
            heading: sec.h || "",
            text,
            norm: normalize(text),
            docNorm: normalize(doc.title + (doc.publisher || "")),
          });
        });
      });
    });
    state.chunks = chunks;

    // 附件正文也进检索：同一份文件下的附件段落与正文共用引用编号
    Object.entries(state.attachText || {}).forEach(([docId, rows]) => {
      const doc = state.docs.find((d) => d.id === docId);
      if (!doc) return;
      rows.forEach((row) => {
        String(row.text || "").split(/\n+/).forEach((para) => {
          const text = para.trim();
          if (text.length < 18) return;
          chunks.push({
            docId,
            title: doc.title + " · 附件：" + row.title,
            date: doc.date,
            publisher: doc.publisher,
            heading: row.title,
            text,
            norm: normalize(text),
            docNorm: normalize(doc.title + (doc.publisher || "") + row.title),
          });
        });
      });
    });

    // 逆文档频率：让「三级」「补贴」这类少见词比「企业」「数字化」更有区分度
    const df = new Map();
    chunks.forEach((chunk) => {
      grams(chunk.text).forEach((g) => df.set(g, (df.get(g) || 0) + 1));
    });
    const total = chunks.length || 1;
    state.idf = new Map();
    df.forEach((count, g) => state.idf.set(g, Math.log(1 + total / count)));
  }

  /* ---------------- 目录与正文 ---------------- */

  function renderAttachments(paper, doc) {
    const rows = (state.attachments || {})[doc.id] || [];
    if (!rows.length) return;

    const block = document.createElement("section");
    block.className = "attach-block";
    const head = document.createElement("h2");
    head.className = "attach-title";
    head.textContent = "附件（" + rows.length + " 份）";
    block.appendChild(head);

    rows.forEach((row, index) => {
      const item = document.createElement("article");
      item.className = "attach-item";

      const bar = document.createElement("div");
      bar.className = "attach-bar";

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "attach-toggle";
      toggle.innerHTML = '<span class="attach-no">' + (index + 1) + "</span>" +
        '<span class="attach-name">' + escapeHTML(row.title) + "</span>" +
        '<span class="attach-kind">' + escapeHTML((row.kind || "").toUpperCase()) + " · " +
        Math.max(1, Math.round((row.bytes || 0) / 1024)) + " KB</span>";
      toggle.setAttribute("aria-expanded", "false");

      const dl = document.createElement("a");
      dl.className = "attach-dl";
      dl.href = row.file;
      dl.setAttribute("download", "");
      dl.textContent = "下载原文件";

      bar.appendChild(toggle);
      bar.appendChild(dl);
      item.appendChild(bar);

      const body = document.createElement("div");
      body.className = "attach-body";
      body.hidden = true;
      item.appendChild(body);

      toggle.addEventListener("click", async () => {
        const open = body.hidden;
        body.hidden = !open;
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        item.classList.toggle("is-open", open);
        if (!open || body.dataset.loaded) return;
        if (!row.html) {
          body.innerHTML = '<p class="attach-empty">这份附件是 WPS 原文件，站内暂不解析，请下载后用 WPS 或 Word 打开。</p>';
          body.dataset.loaded = "1";
          return;
        }
        body.innerHTML = '<p class="attach-empty">正在载入附件正文…</p>';
        try {
          const res = await fetch(row.html);
          if (!res.ok) throw new Error("HTTP " + res.status);
          body.innerHTML = await res.text();
        } catch (error) {
          body.innerHTML = '<p class="attach-empty">附件正文载入失败，请下载原文件查看。</p>';
        }
        body.dataset.loaded = "1";
      });

      block.appendChild(item);
    });

    paper.appendChild(block);
  }

  function renderToc() {
    const host = $("#toc");
    host.textContent = "";
    const years = new Map();
    state.docs.forEach((doc) => {
      const year = (doc.date || "").slice(0, 4) || "其他";
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(doc);
    });
    [...years.keys()].sort().reverse().forEach((year) => {
      const label = document.createElement("p");
      label.className = "reader-tree__year";
      label.textContent = year + " 年";
      host.appendChild(label);
      years.get(year).forEach((doc) => {
        const link = document.createElement("a");
        link.href = "?doc=" + encodeURIComponent(doc.id);
        link.dataset.doc = doc.id;
        link.innerHTML = "<span>" + doc.id + "</span>" + escapeHTML(doc.title);
        link.addEventListener("click", (event) => {
          event.preventDefault();
          selectDoc(doc.id);
        });
        host.appendChild(link);
      });
    });
  }

  function selectDoc(id, options) {
    const doc = state.docs.find((d) => d.id === id);
    if (!doc) return;
    state.current = doc;

    $("#doc-id").textContent = doc.id;
    document.title = doc.title + " · 数改指导智能体";
    $("#doc-meta").textContent = [doc.publisher, doc.date].filter(Boolean).join(" · ");
    $("#doc-download").href = doc.snapshot;
    $("#doc-source").href = doc.url;

    const paper = $("#reader-doc");
    paper.textContent = "";
    const h1 = document.createElement("h1");
    h1.textContent = doc.title;
    paper.appendChild(h1);

    const meta = document.createElement("div");
    meta.className = "paper-meta";
    meta.innerHTML =
      "<span>发布机关：" + escapeHTML(doc.publisher || "—") + "</span>" +
      "<span>发布日期：" + escapeHTML(doc.date || "—") + "</span>" +
      '<span>原文地址：' + escapeHTML(doc.url) + "</span>";
    paper.appendChild(meta);

    const hasAttach = (((state.attachments || {})[doc.id]) || []).length > 0;
    if (!doc.sections.length) {
      const empty = document.createElement("p");
      empty.textContent = hasAttach
        ? "该页正文以附件形式发布，下面列出附件全文，可展开阅读或下载原文件。"
        : "该页正文以在线文档形式发布，站内快照未取到原文，请点右上角「打开原文页」查看。";
      paper.appendChild(empty);
    } else if ((doc.chars || 0) < 900) {
      const thin = document.createElement("p");
      thin.className = "paper-warn";
      thin.textContent = hasAttach
        ? "这份文件的具体条款在附件里，下面已把附件全文搬上来，可展开阅读或下载原文件。"
        : "这份文件的部分内容在原文页或附件里，站内快照只保留了通知部分，具体条款请打开原文页核对。";
      paper.appendChild(thin);
    }
    doc.sections.forEach((sec) => {
      if (sec.h) {
        const h2 = document.createElement("h2");
        h2.textContent = sec.h;
        paper.appendChild(h2);
      }
      (sec.ps || []).forEach((text) => {
        const p = document.createElement("p");
        p.textContent = text;
        paper.appendChild(p);
      });
    });

    const note = document.createElement("p");
    note.className = "paper-note";
    note.textContent = "站内快照用于阅读与检索，条款措辞以原文页为准。";
    paper.appendChild(note);

    renderAttachments(paper, doc);

    document.querySelectorAll(".reader-tree a").forEach((a) => {
      a.classList.toggle("is-active", a.dataset.doc === doc.id);
    });
    if (!options || options.push !== false) {
      history.replaceState(null, "", "?doc=" + encodeURIComponent(doc.id));
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- 检索 ---------------- */

  function normalize(text) {
    return String(text).toLowerCase().replace(/[\s\u3000]+/g, "");
  }

  function grams(text) {
    const out = new Set();
    const t = normalize(text);
    for (let i = 0; i < t.length - 1; i += 1) {
      const pair = t.slice(i, i + 2);
      if (/^[\u4e00-\u9fa5]{2}$/.test(pair)) out.add(pair);
    }
    (text.toLowerCase().match(/[a-z0-9]{3,}/g) || []).forEach((w) => out.add(w));
    return out;
  }

  function retrieve(query, limit) {
    const q = grams(query);
    if (!q.size) return [];
    const wantsNumber = /多少|几[个家项条]|上限|最高|最低|规模|目标/.test(query);
    const scored = [];
    state.chunks.forEach((chunk) => {
      let score = 0;
      let meta = 0;
      q.forEach((g) => {
        if (chunk.norm.indexOf(g) >= 0) score += state.idf.get(g) || 1;
        if (chunk.docNorm.indexOf(g) >= 0) meta += 1;
      });
      score += Math.min(3, meta * 0.7);
      if (wantsNumber && /\d+(\.\d+)?\s*(家|个|项|万元|亿元|%|台|条|人|倍)/.test(chunk.text)) score += 1.6;
      if (score < 2) return;
      if (state.current && chunk.docId === state.current.id) score += 0.8;
      scored.push({ chunk, score });
    });
    scored.sort((a, b) => b.score - a.score);
    const picked = [];
    const seen = new Set();
    for (const row of scored) {
      if (picked.length >= (limit || 6)) break;
      const key = row.chunk.text.slice(0, 24);
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(row.chunk);
    }
    return picked;
  }

  /* ---------------- 小智能体 ---------------- */

  const agent = $("#mini-agent");
  const fab = $("#mini-fab");
  const log = $("#mini-log");

  function openAgent(quote) {
    agent.hidden = false;
    fab.hidden = true;
    const box = $("#mini-quote");
    if (quote) {
      box.hidden = false;
      box.textContent = "「" + quote + "」";
    } else {
      box.hidden = true;
      box.textContent = "";
    }
    $("#mini-input").focus({ preventScroll: true });
  }

  function closeAgent() {
    agent.hidden = true;
    fab.hidden = false;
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

  function sayCitations(sources) {
    const node = document.createElement("div");
    node.className = "mini-msg mini-msg--bot";
    sources.forEach((source, index) => {
      const line = document.createElement("span");
      line.className = "mini-cite";
      line.innerHTML = "<b>[" + (index + 1) + "] " + escapeHTML(source.docId) + "</b> " +
        escapeHTML(source.title.slice(0, 26)) + " · " + escapeHTML(source.date || "");
      node.appendChild(line);
    });
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
  }

  async function ask(question, quote) {
    if (state.busy) return;
    const query = (quote ? quote + " " : "") + question;
    say("user", (quote ? "（选中原文）" : "") + question);
    const hits = (() => {
      const direct = retrieve(question, 30);
      if (direct.length >= 2) return direct;
      return retrieve(question + " " + quote, 30);
    })();
    if (!hits.length) {
      sayAnswer("站内这 17 篇正文里没有检索到相关段落。可以换一种问法，或直接打开原文页核对。");
      return;
    }
    const sources = groupByDoc(hits, 3);
    state.busy = true;
    const pending = say("bot", "正在检索并回答…");
    try {
      const answer = await callLLM(question, quote, sources);
      pending.remove();
      sayAnswer(answer);
      sayCitations(sources);
    } catch (error) {
      pending.remove();
      sayAnswer("模型暂时没有返回，先把检索到的原文放在这里：");
      sources.slice(0, 2).forEach((source, index) => {
        sayAnswer("[" + (index + 1) + "] " + source.text);
      });
      sayCitations(sources.slice(0, 2));
    } finally {
      state.busy = false;
    }
  }

  // 按文件归并命中片段：同一份文件只占一个引用编号，最多取 max 份
  function groupByDoc(hits, max) {
    const map = new Map();
    hits.forEach((hit) => {
      if (!map.has(hit.docId)) {
        map.set(hit.docId, { docId: hit.docId, title: hit.title, date: hit.date,
          publisher: hit.publisher, parts: [] });
      }
      const entry = map.get(hit.docId);
      if (entry.parts.length < 8 && entry.parts.indexOf(hit.text) < 0) entry.parts.push(hit.text);
    });
    return [...map.values()].slice(0, max || 3).map((entry) => ({
      docId: entry.docId, title: entry.title, date: entry.date, publisher: entry.publisher,
      text: entry.parts.join("\n"),
    }));
  }

  async function callLLM(question, quote, sources) {
    const context = sources.map((source, index) =>
      "[" + (index + 1) + "] " + source.docId + "《" + source.title + "》(" + source.date + ")\n" + source.text
    ).join("\n\n");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 26000);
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
              content: "你是中小企业数字化转型政策助手。只依据给定的政策原文片段作答，用中文，" +
                "回答控制在 3 到 5 句，引用时在句末标注文件编号，如 [2]。原文没有写的不要补充，" +
                "缺依据就直接说“站内原文未写明”。",
            },
            {
              role: "user",
              content: (quote ? "选中的原文：" + quote + "\n\n" : "") +
                "问题：" + question + "\n\n政策原文片段：\n" + context,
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
      clearTimeout(timer);
    }
  }

  /* ---------------- 选区 ---------------- */

  const chip = $("#sel-chip");
  let pendingQuote = "";

  function hideChip() { chip.hidden = true; }

  document.addEventListener("mouseup", (event) => {
    if (event.target.closest(".mini-agent") || event.target.closest(".sel-chip")) return;
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) { hideChip(); return; }
      const text = sel.toString().trim();
      const anchor = sel.anchorNode && (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
      if (!text || text.length < 4 || !anchor || !anchor.closest("#reader-doc")) { hideChip(); return; }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      pendingQuote = text.replace(/\s+/g, " ").slice(0, 320);
      chip.style.left = Math.min(window.innerWidth - 90, Math.max(90, rect.left + rect.width / 2)) + "px";
      chip.style.top = Math.min(window.innerHeight - 60, Math.max(70, rect.top)) + "px";
      chip.hidden = false;
    }, 10);
  });

  document.addEventListener("mousedown", (event) => {
    if (event.target.closest(".sel-chip")) return;
    hideChip();
  });
  window.addEventListener("scroll", hideChip, { passive: true });

  chip.addEventListener("click", () => {
    hideChip();
    openAgent(pendingQuote);
  });

  fab.addEventListener("click", () => openAgent(""));
  $("#mini-close").addEventListener("click", closeAgent);

  $("#mini-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#mini-input");
    const text = input.value.trim();
    if (!text) return;
    const quote = $("#mini-quote").hidden ? "" : $("#mini-quote").textContent.replace(/^「|」$/g, "");
    input.value = "";
    ask(text, quote);
  });

  agent.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-q]");
    if (!btn) return;
    const quote = $("#mini-quote").hidden ? "" : $("#mini-quote").textContent.replace(/^「|」$/g, "");
    ask(btn.dataset.q, quote);
  });

  function escapeHTML(text) {
    return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  boot();
})();
