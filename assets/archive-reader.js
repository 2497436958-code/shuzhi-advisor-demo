/* archive-reader.js —— 企业档案阅读器：目录树 + 信纸正文 + 选中即问
 * 数据：data/archives/{slug}/index.json，正文为 Markdown（标题／段落／列表／表格）
 */
(() => {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const state = { index: null, current: null, cache: new Map() };
  let seq = 0;

  function param(name, fallback) {
    const v = new URLSearchParams(location.search).get(name);
    return v || fallback;
  }

  /* ---------------- 载入 ---------------- */

  async function boot() {
    const slug = param("company", "jiuhe");
    let index;
    try {
      const res = await fetch(`data/archives/${slug}/index.json`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      index = await res.json();
    } catch (error) {
      $("#reader-doc").textContent = "档案目录读取失败：" + String(error.message || error) + "。请返回智能问答重试。";
      return;
    }
    state.index = index;
    if (!Array.isArray(index.groups) || !index.groups.length ||
        !index.groups.some((g) => Array.isArray(g.docs) && g.docs.length)) {
      $("#toc-count").textContent = "0 份";
      $("#reader-doc").textContent = "该企业暂无档案。";
      return;
    }
    const total = index.groups.reduce((n, g) => n + (Array.isArray(g.docs) ? g.docs.length : 0), 0);
    $("#toc-count").textContent = total + " 份";
    $("#archive-lead").textContent =
      `${index.company} · 档案 ${total} 份 · 更新 ${index.updated}。${index.note || ""}`;
    renderToc();
    const wanted = param("doc", "");
    selectDoc(docExists(wanted) ? wanted : index.groups[0].docs[0].id, { push: false });
  }

  function flatDocs() {
    if (!state.index || !Array.isArray(state.index.groups)) return [];
    return state.index.groups.flatMap((g) => (Array.isArray(g.docs) ? g.docs : []).map((d) => ({ ...d, group: g.name })));
  }

  function docExists(id) {
    return flatDocs().some((d) => d.id === id);
  }

  /* ---------------- 目录 ---------------- */

  function renderToc() {
    const host = $("#toc");
    host.textContent = "";
    state.index.groups.forEach((group) => {
      const label = document.createElement("p");
      label.className = "reader-tree__year";
      const docsInGroup = (group.docs || []).length;
      label.textContent = group.name;
      const badge = document.createElement("em");
      badge.textContent = docsInGroup + " 份";
      label.appendChild(badge);
      host.appendChild(label);
      group.docs.forEach((doc) => {
        const link = document.createElement("a");
        link.href = "?company=" + encodeURIComponent(state.index.slug) + "&doc=" + encodeURIComponent(doc.id);
        link.dataset.doc = doc.id;
        const tag = document.createElement("span");
        tag.textContent = doc.id;
        link.appendChild(tag);
        link.appendChild(document.createTextNode(doc.title));
        link.addEventListener("click", (event) => {
          event.preventDefault();
          selectDoc(doc.id);
        });
        host.appendChild(link);
      });
    });
  }

  /* ---------------- 正文 ---------------- */

  async function selectDoc(id, options) {
    const doc = flatDocs().find((d) => d.id === id);
    if (!doc) return;
    state.current = doc;
    const token = ++seq;

    $("#doc-id").textContent = doc.id;
    $("#doc-meta").textContent = `${state.index.company} · 更新 ${state.index.updated}`;
    $("#doc-download").href = doc.file;
    document.title = doc.title + " · 企业档案 · 数改指导智能体";

    const paper = $("#reader-doc");
    paper.textContent = "";
    const loading = document.createElement("p");
    loading.className = "paper-note";
    loading.textContent = "载入中…";
    paper.appendChild(loading);

    let text = state.cache.get(doc.file);
    if (text == null) {
      try {
        const res = await fetch(doc.file);
        if (!res.ok) throw new Error("HTTP " + res.status);
        text = await res.text();
        state.cache.set(doc.file, text);
      } catch (error) {
        if (token === seq) paper.textContent = "正文载入失败，请刷新重试。";
        return;
      }
    }
    if (token !== seq) return;           // 期间又点了别的档案，丢弃这次结果
    renderMarkdown(paper, text, doc);

    document.querySelectorAll(".reader-tree a").forEach((a) => {
      a.classList.toggle("is-active", a.dataset.doc === doc.id);
    });
    if (!options || options.push !== false) {
      history.replaceState(null, "", "?company=" + encodeURIComponent(state.index.slug) +
        "&doc=" + encodeURIComponent(doc.id));
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- Markdown ---------------- */

  function escapeHTML(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function splitRow(line) {
    return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((s) => s.trim());
  }

  function renderMarkdown(host, text, doc) {
    host.textContent = "";
    const h1 = document.createElement("h1");
    h1.textContent = doc.title;
    host.appendChild(h1);

    const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
    const isSep = (line) => /^\s*\|[\s:|-]+\|\s*$/.test(line);
    const isRow = (line) => /^\s*\|/.test(line);
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i += 1; continue; }

      if (isRow(line) && isSep(lines[i + 1] || "")) {
        const head = splitRow(line);
        const rows = [];
        i += 2;
        while (i < lines.length && isRow(lines[i])) { rows.push(splitRow(lines[i])); i += 1; }
        host.appendChild(buildTable(head, rows));
        continue;
      }

      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        if (heading[1].length > 1) {
          const h2 = document.createElement("h2");
          h2.textContent = heading[2].trim();
          host.appendChild(h2);
        }
        i += 1;
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        const ul = document.createElement("ul");
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          const li = document.createElement("li");
          li.textContent = lines[i].replace(/^\s*[-*]\s+/, "");
          ul.appendChild(li);
          i += 1;
        }
        host.appendChild(ul);
        continue;
      }

      if (/^\s*\d+[.、]\s+/.test(line)) {
        const ol = document.createElement("ol");
        while (i < lines.length && /^\s*\d+[.、]\s+/.test(lines[i])) {
          const li = document.createElement("li");
          li.textContent = lines[i].replace(/^\s*\d+[.、]\s+/, "");
          ol.appendChild(li);
          i += 1;
        }
        host.appendChild(ol);
        continue;
      }

      const buf = [];
      while (i < lines.length && lines[i].trim()) {
        if (isRow(lines[i]) && isSep(lines[i + 1] || "")) break;
        if (/^#{1,6}\s+/.test(lines[i])) break;
        if (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+[.、]\s+/.test(lines[i])) break;
        buf.push(lines[i].trim());
        i += 1;
      }
      if (buf.length) {
        const p = document.createElement("p");
        buf.forEach((seg, idx) => {
          if (idx) p.appendChild(document.createElement("br"));
          p.appendChild(document.createTextNode(seg));
        });
        host.appendChild(p);
      } else i += 1;
    }

    const note = document.createElement("p");
    note.className = "paper-note";
    note.textContent = "模拟企业档案，用于演示诊断流程，不作工商或财务凭证。";
    host.appendChild(note);
  }

  function buildTable(head, rows) {
    const table = document.createElement("table");
    table.className = "paper-table";
    const thead = document.createElement("thead");
    const trh = document.createElement("tr");
    head.forEach((cell) => {
      const th = document.createElement("th");
      th.textContent = cell;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    rows.forEach((cells) => {
      const tr = document.createElement("tr");
      cells.forEach((cell) => {
        const td = document.createElement("td");
        td.textContent = cell;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  /* ---------------- 选中即问 ---------------- */

  const chip = $("#sel-chip");

  function hideChip() { chip.hidden = true; }

  document.addEventListener("mouseup", (event) => {
    if (event.target.closest("#sel-chip")) return;
    window.setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? String(sel).trim() : "";
      const paper = $("#reader-doc");
      if (!text || text.length < 8 || !sel.anchorNode || !paper.contains(sel.anchorNode)) {
        hideChip();
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      chip.style.left = Math.max(12, Math.min(rect.left + rect.width / 2 - 70, window.innerWidth - 160)) + "px";
      chip.style.top = rect.bottom + window.scrollY + 10 + "px";
      chip.dataset.quote = text;
      chip.hidden = false;
    }, 10);
  });

  document.addEventListener("mousedown", (event) => {
    if (!event.target.closest("#sel-chip")) hideChip();
  });
  window.addEventListener("scroll", hideChip, { passive: true });

  chip.addEventListener("click", () => {
    const quote = chip.dataset.quote || "";
    hideChip();
    openAgent(quote);
  });

  /* ---------------- 档案 Agent：本地检索 + 政策库联动 ---------------- */

  const agent = $("#mini-agent");
  const fab = $("#mini-fab");
  const log = $("#mini-log");
  const busy = { on: false };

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
      line.textContent = "[" + (index + 1) + "] " + source.id + " " + source.title.slice(0, 24);
      node.appendChild(line);
    });
    log.appendChild(node);
    log.scrollTop = log.scrollHeight;
  }

  /* 把 12 份档案切成段落级检索单元，只切一次 */
  let chunksPromise = null;

  function loadChunks() {
    if (chunksPromise) return chunksPromise;
    if (!state.index || !Array.isArray(state.index.groups)) return Promise.resolve([]);
    chunksPromise = (async () => {
      const docs = flatDocs();
      const chunks = [];
      await Promise.all(docs.map(async (doc) => {
        let text = state.cache.get(doc.file);
        if (text == null) {
          try {
            const res = await fetch(doc.file);
            if (!res.ok) return;
            text = await res.text();
            state.cache.set(doc.file, text);
          } catch (error) {
            return;
          }
        }
        let heading = "";
        String(text).split(/\r?\n/).forEach((line) => {
          const t = line.trim();
          if (!t || /^\|/.test(t)) return;
          if (/^#{2,6}\s+/.test(t)) { heading = t.replace(/^#+\s*/, ""); return; }
          if (t.length < 24) return;
          chunks.push({
            id: doc.id, title: doc.title, heading, text: t,
            norm: t.replace(/\s/g, ""),
          });
        });
      }));
      const df = new Map();
      chunks.forEach((c) => {
        new Set(grams(c.norm)).forEach((g) => df.set(g, (df.get(g) || 0) + 1));
      });
      const total = chunks.length || 1;
      chunks.forEach((c) => { c.dfRef = df; c.idfTotal = total; });
      return chunks;
    })().catch(() => {
      chunksPromise = null;
      return [];
    });
    return chunksPromise;
  }

  function grams(text) {
    const out = [];
    const cjk = String(text).match(/[\u4e00-\u9fa5]+/g) || [];
    cjk.forEach((run) => {
      if (run.length === 1) out.push(run);
      for (let i = 0; i < run.length - 1; i += 1) out.push(run.slice(i, i + 2));
    });
    (String(text).match(/[a-zA-Z0-9]+/g) || []).forEach((t) => out.push(t.toLowerCase()));
    return out;
  }

  /* 口语问题补上档案里的术语，避免「先改哪一块」这类问法检索不到东西 */
  const INTENTS = [
    { match: /先改|先动|优先级|排序|从哪开始|第一步/, words: "改造优先级 瓶颈 停机 合格率 投入产出 预算" },
    { match: /等级|几级|评级|分数|达标/, words: "评测指标 等级 采集项 场景 得分" },
    { match: /政策|依据|补贴|补助|申报/, words: "补助 试点 申报 验收 资金 政策" },
    { match: /投入产出|回报|值不值|回本/, words: "投入 产出 电费 成本 营收 万元" },
    { match: /设备|联网|采集/, words: "设备 联网 采集 点位 停机 维修" },
    { match: /质量|不良|废品|客诉|退货/, words: "合格率 不合格 客诉 追溯 检验" },
    { match: /人|组织|谁|培训|能力/, words: "人员 培训 岗位 专职 IT" },
    { match: /数据|系统|信息化|软件/, words: "系统 ERP MES 数据 台账 备份" },
  ];

  function expandQuery(query) {
    const extra = INTENTS.filter((row) => row.match.test(query)).map((row) => row.words);
    return query + (extra.length ? " " + extra.join(" ") : "");
  }

  async function retrieve(query, k) {
    const chunks = await loadChunks();
    const terms = [...new Set(grams(expandQuery(query)))];
    if (!terms.length || !chunks.length) return [];
    const df = chunks[0].dfRef;
    const total = chunks[0].idfTotal;
    return chunks
      .map((c) => {
        const set = new Set(grams(c.norm));
        let score = 0;
        terms.forEach((t) => {
          if (!set.has(t)) return;
          const d = df.get(t) || 0;
          score += Math.log(1 + total / (d + 1));
        });
        return { chunk: c, score };
      })
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map((row) => row.chunk);
  }

  async function kbLookup(query) {
    if (!window.AdvisorKB) return [];
    try {
      const [policies, cases, curated] = await Promise.all([
        window.AdvisorKB.search("policy", query, { k: 2 }).catch(() => []),
        window.AdvisorKB.search("cases", query, { k: 2 }).catch(() => []),
        window.AdvisorKB.search("curated", query, { k: 1 }).catch(() => []),
      ]);
      return [...policies, ...cases, ...curated].map((row) => ({
        id: row.doc.id || "KB",
        title: row.doc.title || "",
        text: (row.doc.text || "").slice(0, 260),
      }));
    } catch (error) {
      return [];
    }
  }

  async function ask(question, quote) {
    if (busy.on) return;
    say("user", (quote ? "（选中原文）" : "") + question);
    busy.on = true;
    const pending = say("bot", "正在检索本地档案与政策库…");
    try {
      const hits = await retrieve(quote ? quote + " " + question : question, 4);
      const kb = await kbLookup(question);
      const sources = [
        ...hits.map((c) => ({ id: c.id, title: c.title + (c.heading ? " · " + c.heading : ""), text: c.text })),
        ...kb,
      ];
      if (!sources.length) {
        pending.remove();
        sayAnswer("这家企业的档案里没有检索到相关段落，可以换一种问法，或换一份档案看看。");
        return;
      }
      let answer = "";
      try {
        answer = await callLLM(question, quote, sources);
      } catch (error) {
        answer = "";
      }
      pending.remove();
      if (!answer) {
        sayAnswer("模型暂时没有返回，先把档案里的相关段落放在这里：");
        sources.slice(0, 2).forEach((source, index) => {
          sayAnswer("[" + (index + 1) + "] " + source.text);
        });
      } else {
        sayAnswer(answer);
      }
      sayCitations(sources.slice(0, 4));
    } catch (error) {
      pending.remove();
      sayAnswer("检索出错，请刷新页面重试。");
    } finally {
      busy.on = false;
    }
  }

  async function callLLM(question, quote, sources) {
    const context = sources.slice(0, 6).map((source, index) =>
      "[" + (index + 1) + "] " + source.id + "《" + source.title + "》\n" + source.text
    ).join("\n\n");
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
              content: "你是企业数字化转型诊断助手。只依据给定档案片段与政策片段作答，用中文，3 到 5 句，" +
                "引用时在句末标注编号如 [2]。片段里没有的不补充，缺依据就说“档案未记载”。" +
                "涉及金额、次数、比例时必须用片段里的原数，不要估算。",
            },
            {
              role: "user",
              content: (quote ? "选中的档案原文：" + quote + "\n\n" : "") +
                "问题：" + question + "\n\n档案与政策片段：\n" + context,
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

  $("#mini-close").addEventListener("click", closeAgent);
  fab.addEventListener("click", () => openAgent(""));
  $("#mini-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#mini-input");
    const question = input.value.trim();
    if (!question) return;
    input.value = "";
    ask(question, "");
  });
  document.querySelectorAll(".mini-agent__chips button").forEach((btn) => {
    btn.addEventListener("click", () => ask(btn.dataset.q, ""));
  });

  function toast(text) {
    let node = $("#archive-toast");
    if (!node) {
      node = document.createElement("div");
      node.id = "archive-toast";
      node.className = "archive-toast";
      document.body.appendChild(node);
    }
    node.textContent = text;
    node.classList.add("is-on");
    window.setTimeout(() => node.classList.remove("is-on"), 2200);
  }

  boot().catch((error) => {
    const paper = $("#reader-doc");
    if (paper) paper.textContent = "档案页初始化失败：" + String(error && error.message ? error.message : error);
  });
})();
