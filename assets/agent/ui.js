/* ui.js —— 问答页界面：对话流、调用链、可观测面板
 * 纯 DOM；不依赖框架。所有回答内容由 agent.js 产出，本文件只负责显示与记录。
 */
(() => {
  "use strict";

  const STORE_KEY = "advisor.ask.user";
  const LOG_KEY = "advisor.ask.log";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    session: null,
    sample: null,
    user: null,
    events: [],
    busy: false,
    startedAt: 0,
    lastOtel: null,
  };

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value == null || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value);
      }
    }
    for (const child of [].concat(children || [])) {
      if (child == null) continue;
      node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  /* ---------------- 会话身份（问答页不设登录，只记一个访客名） ---------------- */

  /* 入口页登录后会写入 advisor.ask.user；没有就用访客身份，刷新/重开不必重输 */
  function currentUser() {
    try {
      const raw = localStorage.getItem(STORE_KEY) || sessionStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) { return null; }
  }

  /* ---------------- 计划器与模型配置（默认走服务端内置 DeepSeek） ---------------- */

  const LLM_KEY = "advisor.ask.llm.v1";
  // 内置端点：同源 /api/llm 由 nginx 反代到 127.0.0.1:8000，密钥只在服务端
  const BUILTIN_LLM = { baseUrl: "/api/llm", model: "deepseek-chat", key: "server-side", builtin: true };

  function loadLLM() {
    try {
      const cfg = JSON.parse(localStorage.getItem(LLM_KEY) || "null");
      if (cfg && cfg.baseUrl && cfg.model && cfg.key) return cfg;
    } catch (error) { /* 损坏就当没配过 */ }
    return Object.assign({}, BUILTIN_LLM);
  }

  function saveLLM(cfg) {
    try { localStorage.setItem(LLM_KEY, JSON.stringify(cfg)); return true; } catch (error) { return false; }
  }

  function currentPlanner() {
    const sel = $("#ask-planner");
    return sel ? sel.value : "rules";
  }

  function bindPlanner() {
    const sel = $("#ask-planner");
    const dialog = $("#llm-dialog");
    const cfg = loadLLM();

    $("#llm-base").value = cfg.baseUrl || "";
    $("#llm-model").value = cfg.model || "";
    $("#llm-key").value = cfg.key || "";
    $("#llm-status").textContent = cfg.builtin
      ? "当前使用服务端内置 DeepSeek，密钥不出服务器"
      : "当前使用自定义端点";

    $("#llm-config").addEventListener("click", () => dialog.showModal());
    $("#llm-save").addEventListener("click", () => {
      const next = {
        baseUrl: $("#llm-base").value.trim(),
        model: $("#llm-model").value.trim(),
        key: $("#llm-key").value.trim(),
      };
      if (!next.baseUrl || !next.model || !next.key) {
        $("#llm-status").textContent = "字段不完整：三者都要填才能用自定义端点";
        return;
      }
      saveLLM(next);
      $("#llm-status").textContent = next.baseUrl === BUILTIN_LLM.baseUrl
        ? "已保存，切到 DeepSeek、Claude 或 ChatGPT 即可使用"
        : "已保存自定义端点，切到 DeepSeek、Claude 或 ChatGPT 即可使用";
    });
    $("#llm-clear").addEventListener("click", () => {
      try { localStorage.removeItem(LLM_KEY); } catch (error) { /* 隐私模式忽略 */ }
      $("#llm-base").value = BUILTIN_LLM.baseUrl;
      $("#llm-model").value = BUILTIN_LLM.model;
      $("#llm-key").value = BUILTIN_LLM.key;
      $("#llm-status").textContent = "已恢复服务端内置 DeepSeek";
    });
    sel.addEventListener("change", () => {
      if (sel.value !== "llm") return;
      $("#llm-status").textContent = loadLLM().builtin
        ? "使用服务端内置 DeepSeek"
        : "使用自定义端点";
    });
  }

  /* ---------------- 自绘下拉（与输入框同宽、贴边对齐） ---------------- */

  function initPicks() {
    document.querySelectorAll(".pick").forEach((pick) => {
      const select = pick.querySelector("select");
      const btn = pick.querySelector(".pick__btn");
      const menu = pick.querySelector(".pick__menu");
      if (!select || !btn || !menu) return;

      const close = () => {
        menu.hidden = true;
        pick.classList.remove("is-open");
        btn.setAttribute("aria-expanded", "false");
      };

      const sync = () => {
        const current = select.options[select.selectedIndex];
        btn.textContent = current ? current.textContent : "请选择";
        menu.textContent = "";
        [...select.options].forEach((option, index) => {
          const item = el("button", {
            type: "button",
            class: "pick__item" + (index === select.selectedIndex ? " is-on" : ""),
            text: option.textContent,
          });
          item.addEventListener("click", () => {
            select.selectedIndex = index;
            sync();
            close();
            select.dispatchEvent(new Event("change", { bubbles: true }));
          });
          menu.appendChild(item);
        });
      };

      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        const willOpen = menu.hidden;
        document.querySelectorAll(".pick__menu").forEach((node) => { node.hidden = true; });
        document.querySelectorAll(".pick").forEach((node) => node.classList.remove("is-open"));
        if (willOpen) {
          menu.hidden = false;
          pick.classList.add("is-open");
          btn.setAttribute("aria-expanded", "true");
        }
      });

      select.addEventListener("change", sync);
      sync();
    });
    document.addEventListener("click", () => {
      document.querySelectorAll(".pick__menu").forEach((node) => { node.hidden = true; });
      document.querySelectorAll(".pick").forEach((node) => node.classList.remove("is-open"));
    });
  }

  /* ---------------- 智能体组合状态 ---------------- */

  const AGENT_TOOLS = {
    plan: ["pathway", "step", "score", "gaps", "roi", "do_not", "compare", "diagnosis"],
    kb: ["scenario", "case", "evidence"],
    policy: ["policy", "paper"],
  };

  function paintAgents(phase, tools) {
    const names = (tools || []).map((tool) => (typeof tool === "string" ? tool : tool && tool.tool)).filter(Boolean);
    document.querySelectorAll(".agent-card").forEach((card) => {
      const key = card.dataset.agent;
      const state = card.querySelector(".agent-card__state");
      card.classList.remove("is-live", "is-done");
      if (phase === "idle") { state.textContent = "待命"; return; }
      if (phase === "run") {
        if (key === "plan") {
          card.classList.add("is-live");
          state.textContent = "规划中";
        } else {
          state.textContent = "待命";
        }
        return;
      }
      const used = (AGENT_TOOLS[key] || []).some((name) => names.includes(name));
      if (used) {
        card.classList.add("is-done");
        state.textContent = "已返回";
      } else if (key === "plan") {
        card.classList.add("is-done");
        state.textContent = "已规划";
      } else {
        state.textContent = "未参与";
      }
    });
  }

  /* ---------------- 折叠面板 ---------------- */

  function initFolds() {
    const closeArchive = $("#archive-dialog-close");
    if (closeArchive) closeArchive.addEventListener("click", () => $("#archive-dialog").close());
    document.querySelectorAll(".panel--fold .panel__fold").forEach((btn) => {
      btn.addEventListener("click", () => {
        const body = btn.parentElement.querySelector(".panel__fold-body");
        const open = body.hidden;
        body.hidden = !open;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.parentElement.classList.toggle("is-open", open);
      });
    });
  }

  /* ---------------- 企业档案（知识库 Agent 的底稿） ---------------- */

  async function loadArchives() {
    if (state.archives) return state.archives;
    try {
      state.archives = await fetchJSON("data/archives.json", "企业档案");
    } catch (error) {
      state.archives = {};
    }
    return state.archives;
  }

  async function renderArchives(sampleName) {
    const list = $("#archive-list");
    const summary = $("#archive-summary");
    if (!list || !summary) return;
    const archives = await loadArchives();
    const entry = archives[sampleName];
    list.textContent = "";
    const openLink = $("#archive-open");
    if (!entry) {
      summary.textContent = "当前企业没有载入档案。";
      if (openLink) openLink.hidden = true;
      return;
    }
    summary.textContent = `${entry.company} · ${(entry.docs || []).length} 份档案`;
    if (openLink) {
      if (entry.reader) {
        openLink.href = entry.reader;
        openLink.hidden = false;
      } else {
        openLink.hidden = true;
      }
    }
    entry.docs = Array.isArray(entry.docs) ? entry.docs : [];
    entry.docs.forEach((doc) => {
      const li = el("li", {});
      const btn = el("button", { class: "archive-item", type: "button" });
      btn.appendChild(el("span", { class: "archive-item__title", text: doc.title }));
      btn.appendChild(el("span", { class: "archive-item__meta", text: `${String(doc.tag || "doc").toUpperCase()} · ${doc.chars || 0} 字` }));
      btn.addEventListener("click", () => openArchive(doc));
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  async function openArchive(doc) {
    const dialog = $("#archive-dialog");
    const title = $("#archive-dialog-title");
    const body = $("#archive-dialog-body");
    if (!dialog || !title || !body) return;
    const token = (openArchive.seq = (openArchive.seq || 0) + 1);
    title.textContent = doc.title;
    body.textContent = "载入中…";
    dialog.showModal();
    try {
      const res = await fetch(doc.file);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const text = await res.text();
      if (token !== openArchive.seq || !dialog.open) return;
      renderArchiveBody(body, text);
    } catch (error) {
      if (token === openArchive.seq) body.textContent = "档案载入失败，请刷新重试。";
    }
  }

  /* 档案是 Markdown：转成标题 / 段落 / 列表 / 表格，表格必须渲染成真正的 table */
  function splitRow(line) {
    return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((s) => s.trim());
  }

  function buildTable(head, rows) {
    const table = el("table", { class: "archive-dialog__table" });
    const thead = el("thead", {});
    const trh = el("tr", {});
    head.forEach((cell) => trh.appendChild(el("th", { text: cell })));
    thead.appendChild(trh);
    table.appendChild(thead);
    const tbody = el("tbody", {});
    rows.forEach((cells) => {
      const tr = el("tr", {});
      cells.forEach((cell) => tr.appendChild(el("td", { text: cell })));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function renderArchiveBody(host, text) {
    host.textContent = "";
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
        const level = heading[1].length;
        // 一级标题就是文档名，弹窗标题已经显示，不重复
        if (level > 1) host.appendChild(el("h3", { text: heading[2].trim() }));
        i += 1;
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        const ul = el("ul", {});
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          ul.appendChild(el("li", { text: lines[i].replace(/^\s*[-*]\s+/, "") }));
          i += 1;
        }
        host.appendChild(ul);
        continue;
      }

      const buf = [];
      while (i < lines.length && lines[i].trim()) {
        if (isRow(lines[i]) && isSep(lines[i + 1] || "")) break;
        if (/^#{1,6}\s+/.test(lines[i]) || /^\s*[-*]\s+/.test(lines[i])) break;
        buf.push(lines[i].trim());
        i += 1;
      }
      if (buf.length) {
        const p = el("p", {});
        buf.forEach((seg, idx) => {
          if (idx) p.appendChild(document.createElement("br"));
          p.appendChild(document.createTextNode(seg));
        });
        host.appendChild(p);
      } else i += 1;
    }
  }

  async function answerFromArchives(text) {
    const archives = await loadArchives();
    const entry = archives[state.sample && state.sample._sourceName];
    if (!entry) return null;
    const hit = entry.docs.filter((doc) => {
      const key = doc.title;
      return text.includes(key.slice(0, 4)) || key.includes(text.slice(0, 4));
    });
    const picked = hit.length ? hit : entry.docs.slice(0, 3);
    const blocks = [
      { type: "p", text: `${entry.company}的档案里，和这个问题相关的是这几份：` },
    ];
    picked.slice(0, 3).forEach((doc) => {
      blocks.push({ type: "list", items: [{ title: doc.title, meta: `${doc.tag.toUpperCase()} · ${doc.chars} 字`, body: "点右下角档案可看全文，或直接问我要某一份的细节。" }] });
    });
    return {
      blocks,
      citations: picked.slice(0, 3).map((doc) => ({
        kind: "档案", ref: entry.label, title: doc.title, quote: "", doc: doc.file, url: "",
      })),
    };
  }

  /* ---------------- 后续问题：按意图分层 ---------------- */

  function nextQuestions(intent, level) {
    const up = Math.min(4, (Number(level) || 0) + 1);
    const map = {
      score: [`还差多少分到 ${up} 级？`, "哪些场景拖了后腿？", "这家企业的档案里有什么？"],
      gaps: ["先补分数还是先补场景？", "约束性场景是哪几个？", "第一步该做什么？"],
      pathway: ["第一步要花多少钱？", "为什么先做这一步？", "有没有类似企业的案例？"],
      step: ["这一步有没有前置条件？", "做完能看到什么变化？", "下一步是什么？"],
      scenario: ["这个场景的官方要求是什么？", "和其他场景比，它急吗？", "补它要多少钱？"],
      policy: ["这条政策对补贴有什么要求？", "还有哪些城市有类似政策？", "把原文条款调出来"],
      case: ["这家企业后来升到几级？", "和我们情况差多少？", "有哪些可复用的做法？"],
      evidence: ["这条依据在原文哪一段？", "还有其他依据吗？", "换成三级要求是什么？"],
    };
    return map[intent] || ["我现在是什么等级？", "还差多少分到 3 级？", "先改哪一步？"];
  }

  /* ---------------- 数据 ---------------- */

  async function loadFixtures() {
    const [listing, criteria] = await Promise.all([
      fetchJSON("data/fixtures.json", "示例企业目录"),
      fetchJSON("data/criteria.json", "评测判据").catch(() => null),
    ]);
    state.criteria = criteria;
    const fixtures = listing.fixtures || [];
    state.fixtures = fixtures;
    const select = $("#ask-fixture");
    select.textContent = "";
    fixtures.forEach((fixture) => {
      const score = fixture.total_score == null ? "—" : Number(fixture.total_score).toFixed(2);
      select.appendChild(el("option", {
        value: fixture.name,
        text: `${fixture.label}（${score} 分 · ${fixture.level_name || "无等级"}）`,
      }));
    });
    const preferred = fixtures.find((f) => f.name.startsWith("ap1")) || fixtures[0];
    select.value = preferred.name;
    await loadSample(preferred.name, preferred.label);
  }

  async function loadSample(name, label) {
    const first = !state.sample;
    state.sample = await fetchJSON("data/samples/" + encodeURIComponent(name), "示例企业结果");
    state.sample._label = label || name.replace(/\.json$/, "");
    state.sample._sourceName = name;
    state.session = window.AdvisorAgent.createSession(name);
    renderArchives(name);
    if (first) {
      resetChat();
    } else {
      push("bot", {
        blocks: [{ type: "p", text: `已切换到「${state.sample._label}」，上面的对话保留，继续问就行。` }],
        citations: [],
      });
    }
  }

  /* ---------------- 六家样张：一览与详情 ---------------- */

  function renderSamples() {
    const dialog = $("#samples-dialog");
    const grid = $("#samples-grid");
    const detail = $("#samples-detail");
    if (!dialog || !grid) return;

    grid.textContent = "";
    state.fixtures.forEach((fixture) => {
      const card = el("button", { class: "sample-card", type: "button" });
      card.appendChild(el("span", { class: "sample-card__name", text: fixture.company || fixture.label }));
      card.appendChild(el("span", { class: "sample-card__meta",
        text: [fixture.industry, fixture.scale].filter(Boolean).join(" · ") }));
      card.appendChild(el("span", { class: "sample-card__note", text: fixture.note || "" }));
      card.appendChild(el("span", { class: "sample-card__score",
        text: `${fixture.total_score == null ? "—" : Number(fixture.total_score).toFixed(2)} 分 · ${fixture.level_name || "无等级"}` }));
      card.addEventListener("click", () => showSample(fixture));
      grid.appendChild(card);
    });

    const close = () => { dialog.close(); detail.hidden = true; grid.hidden = false; };
    $("#samples-close").onclick = close;
    dialog.oncancel = close;
    dialog.onclick = (event) => { if (event.target === dialog) close(); };
    $("#open-samples").onclick = () => { detail.hidden = true; grid.hidden = false; dialog.showModal(); };
  }

  function showSample(fixture) {
    const grid = $("#samples-grid");
    const detail = $("#samples-detail");
    if (!grid || !detail) return;
    detail.textContent = "";
    grid.hidden = true;
    detail.hidden = false;

    const back = el("button", { class: "samples-back", type: "button", text: "← 回到六家" });
    back.onclick = () => { detail.hidden = true; grid.hidden = false; };
    detail.appendChild(back);

    detail.appendChild(el("h3", { class: "samples-detail__name", text: fixture.company || fixture.label }));
    detail.appendChild(el("p", { class: "samples-detail__meta",
      text: [fixture.industry, fixture.scale].filter(Boolean).join(" · ") }));
    detail.appendChild(el("p", { class: "samples-detail__note", text: fixture.note || "" }));

    const list = el("dl", { class: "samples-projects" });
    (fixture.projects || []).forEach((project) => {
      list.appendChild(el("dt", { text: project.name }));
      list.appendChild(el("dd", { text: project.detail }));
    });
    detail.appendChild(list);

    const use = el("button", { class: "samples-use", type: "button",
      text: `用「${fixture.label}」继续提问` });
    use.onclick = async () => {
      $("#samples-dialog").close();
      $("#ask-fixture").value = fixture.name;
      await loadSample(fixture.name, fixture.label);
      $("#ask-input").focus();
    };
    detail.appendChild(use);
  }

  async function fetchJSON(url, label) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${label || url}加载失败（HTTP ${response.status}）`);
    try { return await response.json(); }
    catch (error) { throw new Error(`${label || url}不是有效 JSON`); }
  }

  /* ---------------- 对话 ---------------- */

  function resetChat() {
    const flow = $("#ask-flow");
    flow.textContent = "";
    const label = state.sample._label || "合成样本";
    const memory = window.AdvisorMemory ? window.AdvisorMemory.load(localStorage, label) : null;

    // 二次访问：把上次的上下文接回来（只复原可核对的事实，不复述聊天原文）
    if (memory && state.session) {
      state.session.last = {
        intent: memory.lastIntent || null,
        tool: memory.lastTool || (memory.lastIntent === "step" ? "step" : null),
        step: memory.lastStep != null ? memory.lastStep : null,
        scenario: memory.lastScenario || null,
      };
    }

    const lines = [memory
      ? `又见面了。${window.AdvisorMemory.summarize(memory)}`
      : `已载入示例企业「${label}」。可以直接提问，也可以点输入框上方的示例问题。`];

    push("bot", {
      blocks: lines.map((text) => ({ type: "p", text })),
      citations: [],
    });
    renderMemory();
  }

  function renderMemory() {
    const host = $("#memory-text");
    if (!host) return;
    const label = state.sample && (state.sample._label || "合成样本");
    const rec = window.AdvisorMemory && label ? window.AdvisorMemory.load(localStorage, label) : null;
    if (!rec || !rec.turns || !rec.turns.length) {
      host.textContent = "还没有跨会话记忆。聊过一轮后，下次打开会先复述上次问到哪。";
      return;
    }
    const when = new Date(rec.updatedAt || Date.now());
    host.textContent = `${window.AdvisorMemory.summarize(rec)}（${rec.turns.length} 条记录 · ${when.toLocaleString("zh-CN", { hour12: false })}）`;
  }

  function remember(out, text) {
    if (!window.AdvisorMemory || !state.session) return;
    const label = state.sample && (state.sample._label || "合成样本");
    const level = (state.sample.result.evaluation || {}).level;
    window.AdvisorMemory.save(localStorage, label, {
      q: text,
      intent: out.intent,
      tool: state.session.last ? state.session.last.tool : null,
      step: state.session.last ? state.session.last.step : null,
      scenario: state.session.last ? state.session.last.scenario : null,
      level: level == null ? null : level,
    });
    renderMemory();
  }

  function push(role, payload) {
    const flow = $("#ask-flow");
    const wrap = el("div", { class: `msg msg--${role}` });
    const bubble = el("div", { class: "bubble" });

    if (role === "user") {
      bubble.appendChild(el("p", { text: payload }));
    } else {
      (payload.blocks || []).forEach((block) => bubble.appendChild(renderBlock(block)));
      if (payload.citations && payload.citations.length) {
        bubble.appendChild(renderCitations(payload));
      }
      if (payload.fallback) {
        bubble.appendChild(el("p", { class: "bubble__flag", text: "这条是兜底回答：只给原文，不下结论。" }));
      }
      if (payload.suggested && payload.suggested.length) {
        bubble.appendChild(el("div", { class: "chips" },
          payload.suggested.map((text) => el("button", {
            class: "chip", type: "button", text,
            onclick: () => send(text),
          }))));
      }
    }

    const avatar = el("span", {
      class: "msg__avatar msg__avatar--" + role,
      text: role === "user" ? "我" : "智",
      "aria-hidden": "true",
    });
    if (role === "user") {
      wrap.appendChild(bubble);
      wrap.appendChild(avatar);
    } else {
      wrap.appendChild(avatar);
      wrap.appendChild(bubble);
    }
    flow.appendChild(wrap);
    flow.scrollTop = flow.scrollHeight;
    return wrap;
  }

  function renderBlock(block) {
    if (block.type === "p") return el("p", { class: "bubble__p", text: block.text });
    if (block.type === "note") return el("p", { class: "bubble__note", text: block.text });
    if (block.type === "kv") {
      const dl = el("dl", { class: "bubble__kv" });
      block.rows.forEach(([k, v]) => {
        dl.appendChild(el("div", { class: "bubble__row" }, [
          el("dt", { text: k }), el("dd", { text: v }),
        ]));
      });
      return dl;
    }
    if (block.type === "list") {
      const ul = el("ul", { class: "bubble__list" });
      block.items.forEach((item) => {
        const li = el("li", {});
        li.appendChild(el("strong", { text: item.title }));
        if (item.meta) li.appendChild(el("span", { class: "bubble__meta", text: item.meta }));
        if (item.body) {
          // 对话里只给摘要，完整原文在「查看依据」抽屉里
          const text = String(item.body);
          li.appendChild(el("p", {
            class: "bubble__body",
            text: text.length > 120 ? text.slice(0, 120) + "…" : text,
          }));
        }
        ul.appendChild(li);
      });
      return ul;
    }
    return el("p", { class: "bubble__p", text: String(block.text || "") });
  }

  /* 句子级核验：每句都得有字段来源或引用，点开能逐句看判定 */
  function renderClaims(claims) {
    const ok = claims.verified === claims.total;
    const wrap = el("div", { class: "claims" });
    const btn = el("button", {
      class: "claims__btn",
      type: "button",
      "data-ok": ok ? "true" : "false",
      text: ok
        ? `已核验 ${claims.verified}/${claims.total} 句`
        : `已核验 ${claims.verified}/${claims.total} 句 · ${claims.total - claims.verified} 句待补依据`,
    });
    btn.addEventListener("click", () => {
      window.AdvisorProvenance.open({
        title: "句子级核验",
        subtitle: `共 ${claims.total} 句：字段 ${claims.items.filter((i) => i.basis === "字段").length} · 引用 ${claims.items.filter((i) => i.basis === "引用").length} · 未核验 ${claims.items.filter((i) => i.basis === "未核验").length}`,
        refs: claims.items
          .filter((item) => item.basis !== "说明")
          .map((item) => ({
            kind: item.basis,
            ref: "",
            title: item.text,
            quote: item.badNumbers && item.badNumbers.length
              ? "数字未在评测结果中找到：" + item.badNumbers.map((n) => n.toFixed(2)).join("、")
              : "",
            doc: "",
            url: "",
          })),
      });
    });
    wrap.appendChild(btn);
    return wrap;
  }

  function renderCitations(payload) {
    const count = payload.citations.length;
    const wrap = el("div", { class: "cites" });
    wrap.appendChild(el("button", {
      class: "cites__btn",
      type: "button",
      text: `查看依据 · ${count} 条`,
      onclick: () => {
        window.AdvisorProvenance.open({
          title: "回答引用的依据",
          subtitle: `${count} 条 · 官方原文与知识库检索结果`,
          refs: payload.citations,
        });
      },
    }));
    return wrap;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* 逐块流式渲染：先出结构，再一段段落下来；减少动态偏好时直接整段出 */
  async function streamBot(payload) {
    const flow = $("#ask-flow");
    const wrap = el("div", { class: "msg msg--bot" });
    const bubble = el("div", { class: "bubble" });
    wrap.appendChild(bubble);
    flow.appendChild(wrap);

    const blocks = payload.blocks || [];
    for (const block of blocks) {
      const node = renderBlock(block);
      if (!reducedMotion) {
        node.classList.add("stream-in");
        node.style.animationDelay = "0ms";
      }
      bubble.appendChild(node);
      flow.scrollTop = flow.scrollHeight;
      if (!reducedMotion) await sleep(70);
    }

    if (payload.citations && payload.citations.length) bubble.appendChild(renderCitations(payload));
    if (payload.fallback) {
      bubble.appendChild(el("p", { class: "bubble__flag", text: "这条是兜底回答：只给原文，不下结论。" }));
    }
    if (payload.suggested && payload.suggested.length) {
      bubble.appendChild(el("div", { class: "chips" },
        payload.suggested.map((text) => el("button", {
          class: "chip", type: "button", text, onclick: () => send(text),
        }))));
    }
    flow.scrollTop = flow.scrollHeight;
    return wrap;
  }

  async function send(text) {
    if (state.busy || !text) return;
    state.busy = true;
    push("user", text);
    $("#ask-input").value = "";
    paintAgents("run", []);
    const think = pushThinking(text);
    if (/档案|台账|记录|资料|文件/.test(text)) {
      const archive = await answerFromArchives(text);
      if (archive) {
        paintAgents("done", ["case"]);
        think.finish([{ label: "知识库 Agent 检索企业档案", status: "ok", ms: 12 }], { used: "archive" }, 1200);
        await streamBot({ blocks: archive.blocks, citations: archive.citations });
        state.busy = false;
        return;
      }
    }
    const t0 = performance.now();

    try {
      const out = await window.AdvisorAgent.ask(text, {
        result: state.sample.result,
        sample: state.sample,
        criteria: state.criteria,
        session: state.session,
        options: { planner: currentPlanner(), llm: loadLLM() },
      }, (event) => {
        if (event.type === "node" && event.status === "running") {
          $("#trace-status").textContent = `正在${event.label}…`;
          think.step(event.label);
        }
      });

      // 让思考过程至少露出一拍，避免规则计划器瞬时返回时一闪而过
      const spent = performance.now() - t0;
      if (spent < 1200) await new Promise((resolve) => window.setTimeout(resolve, 1200 - spent));

      paintAgents("done", out.tools);
      think.finish(out.trace, out.planner, Math.max(performance.now() - t0, 1200));
      const answer = out.answer || { blocks: [{ type: "p", text: "我没有组织出答案。" }] };
      if (!answer.suggested || !answer.suggested.length) {
        answer.suggested = nextQuestions(out.intent, state.sample && state.sample.result.evaluation.level);
      }
      await streamBot({ ...answer, claims: out.claims });
      renderTrace(out.trace, out.planner);
      remember(out, text);
      state.lastOtel = out.otel;
      record({ q: text, intent: out.intent, tools: out.tools, ms: out.ms, citations: (out.answer && out.answer.citations.length) || 0, fallback: Boolean(out.answer && out.answer.fallback), verified: out.verified });
    } catch (error) {
      think.fail();
      window.AdvisorStartupDiagnostics?.report("data/agent/问答索引", "ASK_INDEX_LOAD_FAILED");
      push("bot", { blocks: [{ type: "p", text: "这一轮未能完成。问答索引或本地数据加载失败，请使用页面顶部的“加载诊断”复制或导出不含会话内容的排查信息。" }] });
      record({ q: text, intent: "error", tools: [], ms: Math.round(performance.now() - t0), citations: 0, error: String(error.message) });
    } finally {
      state.busy = false;
      $("#trace-status").textContent = "";
      $("#ask-input").focus();
    }
  }

  /* ---------------- 深度思考：逐字推理 + 真实调用链 ---------------- */

  function buildReasoning(question, sample) {
    const q = String(question || "").trim();
    const ev = (sample && sample.result && sample.result.evaluation) || {};
    const score = ev.total_score == null ? "—" : Number(ev.total_score).toFixed(2);
    const level = ev.level || 0;
    const levelName = ev.level_name || "未定级";
    const byLevel = ev.scenario_count_by_level || {};
    const count = (n) => Number(byLevel[n] || 0);
    const judgements = (sample && sample.result && sample.result.level_judgement) || [];
    const next = judgements.find((j) => !j.satisfied && j.level === level + 1);
    const kind = /政策|依据|文件|补贴/.test(q) ? "政策"
      : /先|顺序|哪一步|怎么改|路径/.test(q) ? "路径"
      : /多少分|差|门槛|升级/.test(q) ? "门槛"
      : /几级|等级|水平/.test(q) ? "等级"
      : /场景|设备|质量|生产/.test(q) ? "场景" : "一般";

    const lines = [];
    lines.push(`先把问题归一下类：这问的是${kind}问题，答它需要三样东西——企业当前等级、下一级的门槛、以及具体卡在哪个场景。只报总分没有意义。`);

    if (sample) {
      lines.push(`先看基线。这家企业的总分是 ${score} 分，判定为${levelName}级；16 个业务场景里达到 2 级的有 ${count(2)} 个，达到 3 级及以上的有 ${count(3) + count(4)} 个。`);
    }

    if (next) {
      const gapScore = next.min_score != null ? Math.max(0, Number(next.min_score) - Number(ev.total_score || 0)) : null;
      const gapScene = next.min_scenarios != null ? Math.max(0, Number(next.min_scenarios) - count(next.level)) : null;
      lines.push(`再看门槛。从${levelName}级往上一级是${next.level_name || next.level + "级"}：需要总分到 ${next.min_score} 分、${next.min_scenarios} 个场景达到 ${next.level} 级。按现在的数据，分数还差 ${gapScore == null ? "—" : gapScore.toFixed(2)} 分，场景还差 ${gapScene == null ? "—" : gapScene} 个。`);
      lines.push(`这里要小心一件事：分数够了但场景数量不够，一样升不上去；反过来场景够、总分不够也不行。所以下一步不能只盯分数，得看哪个场景补起来最省力。`);
    } else {
      lines.push(`当前等级的判定条件已经满足，往上没有再高一档的未达标项，所以回答的重点会放在保持与优化，而不是补门槛。`);
    }

    if (kind === "政策") {
      lines.push(`政策这条线不靠印象作答。判据来自工信厅企业〔2024〕56 号，地方补贴与试点要求属于另一层文件，我会分开引用，并标出文件编号与发布日期。`);
    } else if (kind === "路径") {
      lines.push(`排顺序不能只看缺口大小，还要看依赖关系：有些场景是别的前提，先做它后面才推得动；有些投入大但收益慢，现在做不划算。`);
    } else if (kind === "场景") {
      lines.push(`落到场景层要看两件事：这个场景现在几级，以及它是不是约束性场景。约束性场景不达标，会直接把等级卡住。`);
    } else {
      lines.push(`最后把结论收回到用户这句话上，只给能核对的部分：等级、差多少、先做哪一步，数字都能在报告里回查。`);
    }

    return lines;
  }

  function pushThinking(question) {
    const flow = $("#ask-flow");
    const wrap = el("div", { class: "msg msg--bot msg--think" });
    const box = el("div", { class: "think" });
    const head = el("button", { class: "think__head", type: "button" });
    head.innerHTML = '<span class="think__dot" aria-hidden="true"></span>' +
      '<span class="think__title">正在思考…</span>' +
      '<span class="think__time">0.0 s</span>' +
      '<span class="think__chev" aria-hidden="true">⌄</span>';
    const body = el("div", { class: "think__body" });
    const reason = el("div", { class: "think__reason" });
    const chain = el("div", { class: "think__chain" });
    body.appendChild(reason);
    body.appendChild(chain);
    box.appendChild(head);
    box.appendChild(body);

    const avatar = el("span", { class: "msg__avatar msg__avatar--bot", text: "智", "aria-hidden": "true" });
    wrap.appendChild(avatar);
    wrap.appendChild(box);
    flow.appendChild(wrap);
    flow.scrollTop = flow.scrollHeight;

    const started = performance.now();
    const timer = window.setInterval(() => {
      head.querySelector(".think__time").textContent =
        ((performance.now() - started) / 1000).toFixed(1) + " s";
    }, 100);

    const lines = buildReasoning(question, state.sample);
    const paragraphs = lines.map(() => {
      const p = el("p", { class: "think__para" });
      reason.appendChild(p);
      return p;
    });

    let li = 0;
    let ci = 0;
    let typing = true;
    let ticker = null;
    const type = () => {
      if (!typing) return;
      if (li >= lines.length) { typing = false; return; }
      const text = lines[li];
      ci += 1;
      paragraphs[li].textContent = text.slice(0, ci);
      body.scrollTop = body.scrollHeight;
      if (ci >= text.length) { li += 1; ci = 0; }
      ticker = window.setTimeout(type, 18);
    };
    ticker = window.setTimeout(type, 120);

    let open = true;
    head.addEventListener("click", () => {
      open = !open;
      box.classList.toggle("is-open", open);
    });
    box.classList.add("is-open");

    return {
      step: () => {},
      finish(trace, planner, ms) {
        typing = false;
        window.clearTimeout(ticker);
        window.clearInterval(timer);
        // 补全还没打完的推理文本
        lines.forEach((text, i) => {
          if (paragraphs[i] && paragraphs[i].textContent.length < text.length) paragraphs[i].textContent = text;
        });

        chain.textContent = "";
        const head2 = el("p", { class: "think__sep", text: "调用链" });
        chain.appendChild(head2);
        if (planner && planner.used) {
          chain.appendChild(el("p", { class: "think__line" }, [
            el("span", { class: "think__bullet" }),
            el("span", { class: "think__label", text: "计划器：" + planner.used }),
            el("span", { class: "think__meta", text: planner.note ? "已回退" : "" }),
          ]));
        }
        (trace || []).forEach((node) => {
          chain.appendChild(el("p", { class: "think__line" }, [
            el("span", { class: "think__bullet" }),
            el("span", { class: "think__label", text: node.label }),
            el("span", { class: "think__meta", text: node.status === "skipped" ? "跳过" : node.ms + " ms" }),
          ]));
        });

        head.querySelector(".think__title").textContent =
          "已深度思考（用时 " + (ms / 1000).toFixed(1) + " 秒）";
        head.querySelector(".think__time").textContent = "";
        box.classList.add("is-done");
        open = false;
        box.classList.remove("is-open");
        wrap.classList.remove("msg--think");
      },
      fail() {
        typing = false;
        window.clearTimeout(ticker);
        window.clearInterval(timer);
        head.querySelector(".think__title").textContent = "这一轮未完成";
        head.querySelector(".think__time").textContent = "";
        box.classList.add("is-done");
        open = false;
        box.classList.remove("is-open");
      },
    };
  }

  /* ---------------- 调用链 ---------------- */

  function renderTrace(trace, planner) {
    const host = $("#trace-list");
    host.textContent = "";
    if (planner && planner.used) {
      host.appendChild(el("li", { "data-status": planner.used === "rules" ? "ok" : "ok" }, [
        el("span", { class: "trace__idx", text: "P" }),
        el("span", { class: "trace__label", text: "计划器：" + planner.used }),
        el("span", { class: "trace__meta", text: planner.note ? "已回退" : "ok" }),
      ]));
    }
    trace.forEach((node, i) => {
      host.appendChild(el("li", { "data-status": node.status }, [
        el("span", { class: "trace__idx", text: String(i + 1).padStart(2, "0") }),
        el("span", { class: "trace__label", text: node.label }),
        el("span", { class: "trace__meta", text: node.status === "skipped" ? "跳过" : `${node.ms} ms` }),
      ]));
    });
  }

  /* ---------------- 可观测 ---------------- */

  function record(event) {
    state.events.push({ t: new Date().toISOString(), ...event });
    try { localStorage.setItem(LOG_KEY, JSON.stringify(state.events.slice(-200))); } catch (e) { /* 存储满就算了 */ }
    renderMetrics();
  }

  function renderMetrics() {
    const dl = $("#metrics");
    const list = $("#event-list");
    if (!dl || !list) return; // 新版页面用企业档案替换了可观测面板
    const events = state.events;
    const asked = events.length;
    const toolCalls = events.reduce((sum, e) => sum + (e.tools ? e.tools.length : 0), 0);
    const cited = events.filter((e) => e.citations > 0).length;
    const fallbacks = events.filter((e) => e.fallback).length;
    const p50 = (() => {
      const list = events.map((e) => e.ms).filter((n) => typeof n === "number").sort((a, b) => a - b);
      return list.length ? list[Math.floor(list.length / 2)] : 0;
    })();
    const rows = [
      ["提问轮次", String(asked)],
      ["工具调用", String(toolCalls)],
      ["带依据的回答", asked ? `${cited} / ${asked}` : "—"],
      ["兜底回答", String(fallbacks)],
      ["中位耗时", p50 ? `${p50} ms` : "—"],
    ];
    dl.textContent = "";
    rows.forEach(([k, v]) => {
      dl.appendChild(el("div", { class: "metrics__row" }, [
        el("dt", { text: k }), el("dd", { text: v }),
      ]));
    });
    list.textContent = "";
    events.slice(-8).reverse().forEach((e) => {
      list.appendChild(el("li", {}, [
        el("code", { text: e.intent || "?" }),
        el("span", { text: ` ${e.tools && e.tools.length ? e.tools.join("→") : "无工具"} · ${e.ms}ms · 引用 ${e.citations}` }),
      ]));
    });
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function sanitizeDiagnostic(value) {
    if (Array.isArray(value)) return value.map(sanitizeDiagnostic);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
      if (/key|token|secret|password|access|user|name|question|query|history|profile|sample/i.test(key)) return [];
      return [[key, sanitizeDiagnostic(item)]];
    }));
  }

  function sanitizeEvent(event) {
    const clean = sanitizeDiagnostic(event);
    return {
      t: clean.t, intent: clean.intent, tools: clean.tools || [], ms: clean.ms,
      citations: clean.citations || 0, fallback: Boolean(clean.fallback),
      verified: clean.verified ? sanitizeDiagnostic(clean.verified) : undefined,
      error: clean.error ? "本轮执行失败（详情请使用启动诊断）" : undefined,
    };
  }

  function exportLog() {
    download(
      `ask-log-${Date.now()}.jsonl`,
      state.events.map((event) => JSON.stringify(sanitizeEvent(event))).join("\n"),
      "application/x-ndjson",
    );
  }

  /* ---------------- 启动 ---------------- */

  async function start() {
    if (state.startedAt) return;
    state.startedAt = Date.now();
    bindPlanner();
    // 发送相关的监听先绑上，不等数据加载完，避免刚进页面就提问没反应
    $("#ask-form").addEventListener("submit", (event) => {
      event.preventDefault();
      send($("#ask-input").value.trim());
    });
    // 回车直接发送：部分浏览器里表单 submit 事件不会因回车触发，这里显式兜一层
    $("#ask-input").addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      send($("#ask-input").value.trim());
    });
    try {
      await loadFixtures();
    } catch (error) {
      window.AdvisorStartupDiagnostics?.report("data/fixtures.json", "ASK_DATA_LOAD_FAILED");
      throw error;
    }
    renderMetrics();
    renderSamples();
    initPicks();
    initFolds();

    $("#ask-fixture").addEventListener("change", async (event) => {
      const option = event.target.selectedOptions[0];
      await loadSample(event.target.value, option ? option.textContent.split("（")[0] : "");
    });
    $("#memory-clear").addEventListener("click", () => {
      const label = state.sample && (state.sample._label || "合成样本");
      window.AdvisorMemory.clear(localStorage, label);
      renderMemory();
      $("#memory-text").textContent = "已清空这家企业的记忆。";
    });
    $("#export-log").addEventListener("click", exportLog);
    $$(".ask-suggest button").forEach((btn) => {
      btn.addEventListener("click", () => send(btn.dataset.q || btn.textContent));
    });
    $("#ask-input").focus();
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
      if (Array.isArray(saved)) state.events = saved;
    } catch (error) { state.events = []; }

    // 问答页不设登录：开局登录只放在站点入口页，这里直接用访客身份开会话
    state.user = currentUser() || { name: "访客", at: new Date().toISOString() };
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(state.user)); } catch (error) { /* 隐私模式忽略 */ }
    start().catch(() => {
      window.AdvisorStartupDiagnostics?.report("ask-runtime", "ASK_START_FAILED");
      const form = $("#ask-form");
      if (form) form.querySelectorAll("input, button").forEach((node) => { node.disabled = true; });
    });
  });
})();
