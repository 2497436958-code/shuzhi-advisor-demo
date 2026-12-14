/* import.js —— 企业资料导入：抽取事实 → 归类 → 入本机知识库 → 综合分析 */
(() => {
  "use strict";

  const $ = (s, r) => (r || document).querySelector(s);
  const STORE = "shuzhi.kb.imported";

  /* 八类档案，用于把抽取出的事实归位 */
  const CATEGORIES = [
    { key: "设备", words: ["设备", "机床", "加工中心", "车床", "钻床", "冲床", "注塑机", "联网", "采集", "停机", "维修", "保养", "备件", "OEE", "稼动"] },
    { key: "生产", words: ["排产", "工单", "派工", "报工", "节拍", "换型", "换模", "产能", "插单", "在制", "交期", "班组"] },
    { key: "质量", words: ["合格率", "不良", "废品", "返工", "客诉", "投诉", "追溯", "检验", "抽检", "首件", "巡检", "超差", "色差"] },
    { key: "投入", words: ["投入", "投资", "预算", "补助", "补贴", "万元", "报销", "采购额", "回报", "回收期"] },
    { key: "系统", words: ["ERP", "MES", "WMS", "系统", "软件", "数据库", "服务器", "接口", "账号", "备份", "信息化"] },
    { key: "能耗", words: ["电费", "用电", "千瓦时", "度电", "能耗", "水费", "气费", "峰谷", "容量"] },
    { key: "组织", words: ["员工", "人员", "编制", "培训", "岗位", "专职", "离职", "招聘", "司龄"] },
    { key: "经营", words: ["营收", "营业收入", "产值", "毛利", "净利", "客户", "订单", "应收", "现金"] },
  ];

  const OFFICIAL = [
    { item: "设备数字化率", from: "设备", tip: "已采数字化设备台数 ÷ 设备总台数" },
    { item: "设备联网率", from: "设备", tip: "已联网台数 ÷ 设备总台数" },
    { item: "数据采集覆盖环节", from: "设备", tip: "自动采集覆盖了哪些业务环节" },
    { item: "信息系统覆盖", from: "系统", tip: "ERP/MES 等覆盖了哪些环节" },
    { item: "生产计划与排程", from: "生产", tip: "排产方式与及时率" },
    { item: "质量管理与追溯", from: "质量", tip: "检验记录与批次追溯能力" },
    { item: "能源管理", from: "能耗", tip: "计量粒度与用能分析" },
    { item: "投入与产出", from: "投入", tip: "改造投入与可量化收益" },
    { item: "组织与人才", from: "组织", tip: "专职岗位与培训记录" },
  ];

  const state = { docs: [], facts: [], analyzing: false };

  const NUM_RE = /\d[\d,.]*\s*(台|人|件|次|小时|天|万元|元|%|％|千瓦时|度|条|套|个|张|份|个月|年)/;

  /* ---------------- 读取文件 ---------------- */

  function readFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, text: String(reader.result || "") });
      reader.onerror = () => resolve({ name: file.name, text: "" });
      reader.readAsText(file, "utf-8");
    });
  }

  async function ingestFiles(files) {
    const rows = await Promise.all([...files].map(readFile));
    rows.forEach((row) => {
      if (row.text.trim()) state.docs.push({ name: row.name, text: row.text });
    });
    return rows.length;
  }

  /* ---------------- 抽取与归类 ---------------- */

  function splitSentences(text) {
    return String(text)
      .replace(/\r\n?/g, "\n")
      .split(/(?<=[。；！？\n])/)
      .map((s) => s.replace(/^[\s#>\-*|]+/, "").trim())
      .filter((s) => s.length >= 8 && !/^\|?[\s:-]*\|?$/.test(s));
  }

  function classify(sentence) {
    let best = "其他";
    let bestScore = 0;
    CATEGORIES.forEach((cat) => {
      let score = 0;
      cat.words.forEach((w) => { if (sentence.includes(w)) score += 1; });
      if (score > bestScore) { bestScore = score; best = cat.key; }
    });
    return best;
  }

  function extract() {
    state.facts = [];
    state.docs.forEach((doc) => {
      splitSentences(doc.text).forEach((sentence) => {
        const hasNumber = NUM_RE.test(sentence);
        if (!hasNumber && sentence.length < 26) return;
        state.facts.push({
          text: sentence.slice(0, 220),
          source: doc.name,
          cat: classify(sentence),
          numeric: hasNumber,
        });
      });
    });
    return state.facts;
  }

  function byCategory() {
    const map = new Map();
    state.facts.forEach((f) => map.set(f.cat, (map.get(f.cat) || 0) + 1));
    return map;
  }

  /* ---------------- 渲染 ---------------- */

  function render() {
    const facts = state.facts;
    const chars = state.docs.reduce((n, d) => n + d.text.replace(/\s/g, "").length, 0);
    const numeric = facts.filter((f) => f.numeric).length;

    $("#panel").hidden = false;
    $("#analysis").hidden = true;

    $("#panel-meta").textContent = `${state.docs.length} 份文件 · ${chars} 字`;
    $("#stats").innerHTML = "";
    [
      { n: state.docs.length, label: "文件" },
      { n: chars, label: "字符" },
      { n: facts.length, label: "条目" },
      { n: numeric, label: "含数字" },
    ].forEach((row) => {
      const box = document.createElement("div");
      box.className = "import-stat";
      const strong = document.createElement("strong");
      strong.textContent = row.n.toLocaleString("zh-CN");
      const span = document.createElement("span");
      span.textContent = row.label;
      box.append(strong, span);
      $("#stats").appendChild(box);
    });

    const list = $("#facts");
    list.innerHTML = "";
    const shown = facts.filter((f) => f.numeric).slice(0, 24);
    (shown.length ? shown : facts.slice(0, 16)).forEach((f) => {
      const li = document.createElement("li");
      li.textContent = f.text;
      const meta = document.createElement("em");
      meta.textContent = `${f.cat} · ${f.source}`;
      li.appendChild(meta);
      list.appendChild(li);
    });
    $("#fact-count").textContent = `（共 ${facts.length} 条，展示前 ${shown.length || 16} 条）`;

    const map = byCategory();
    const max = Math.max(1, ...map.values());
    const bars = $("#bars");
    bars.innerHTML = "";
    [...map.entries()].sort((a, b) => b[1] - a[1]).forEach(([key, count]) => {
      const row = document.createElement("div");
      row.className = "import-bar";
      const name = document.createElement("span");
      name.textContent = key;
      const track = document.createElement("div");
      track.className = "import-bar__track";
      const fill = document.createElement("div");
      fill.className = "import-bar__fill";
      fill.style.width = Math.round((count / max) * 100) + "%";
      track.appendChild(fill);
      const num = document.createElement("span");
      num.textContent = count;
      row.append(name, track, num);
      bars.appendChild(row);
    });

    renderKb();
  }

  /* ---------------- 综合分析 ---------------- */

  function ruleAnalysis() {
    const map = byCategory();
    const covered = new Set([...map.keys()]);
    const missing = OFFICIAL.filter((row) => !covered.has(row.from));
    const numericByCat = new Map();
    state.facts.filter((f) => f.numeric).forEach((f) => {
      if (!numericByCat.has(f.cat)) numericByCat.set(f.cat, []);
      numericByCat.get(f.cat).push(f);
    });

    const parts = [];
    parts.push(`本次从 ${state.docs.length} 份资料中抽取 ${state.facts.length} 条事实，其中 ${state.facts.filter((f) => f.numeric).length} 条带数字。`);

    const strongest = [...numericByCat.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    if (strongest) {
      parts.push(`证据最集中的是「${strongest[0]}」，共 ${strongest[1].length} 条带数字记录。例如：${strongest[1][0].text}`);
    }

    if (missing.length) {
      parts.push(`与官方采集项对照，以下 ${missing.length} 项在导入资料中缺少直接证据：` +
        missing.map((row) => row.item).join("、") + "。这些项需要补充资料，或按“未填报”处理，不要凭印象打分。");
    } else {
      parts.push("九类采集证据在资料中都有对应内容，可以据此逐项复核评分。");
    }

    const withNumbers = state.facts.filter((f) => f.numeric).length;
    if (withNumbers < 10) {
      parts.push("带数字的事实不足 10 条，投入产出与等级判断的支撑偏弱，建议补充设备台数与联网台数、停机次数、一次交检合格率、年度电费、历年改造投入这五组数。");
    }

    const sources = [...new Set(state.facts.map((f) => f.source))];
    parts.push(`可回查来源：${sources.slice(0, 6).join("、")}${sources.length > 6 ? " 等" : ""}。`);
    return parts;
  }

  async function llmAnalysis() {
    const rows = state.facts.filter((f) => f.numeric).slice(0, 40);
    if (!rows.length) return "";   // 没有带数字的事实就不问模型，避免它自由发挥
    const facts = rows.map((f, i) => `[${i + 1}](${f.cat}) ${f.text}`).join("\n");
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
              content: "你是中小企业数字化转型诊断顾问。只依据给定事实条目作答，用中文。" +
                "输出三段：一、资料能支持什么判断；二、还缺哪些证据；三、下一步先补什么。" +
                "每条判断后用 [n] 标注事实编号，没有依据就直说缺依据，不要编造数字。",
            },
            { role: "user", content: "事实条目：\n" + facts + "\n\n请按上述三段输出，控制在 300 字内。" },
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

  async function analyze() {
    if (state.analyzing) return;
    state.analyzing = true;
    $("#analysis").hidden = false;
    const body = $("#analysis-body");
    body.innerHTML = "";
    $("#analysis-meta").textContent = "正在分析…";
    $("#btn-analyze").disabled = true;

    try {
      const rule = ruleAnalysis();
      let llm = "";
      try { llm = await llmAnalysis(); } catch (error) { llm = ""; }

      const para = (text) => {
        const p = document.createElement("p");
        p.textContent = text;
        body.appendChild(p);
      };

      if (llm) {
        llm.split(/\n+/).filter(Boolean).forEach((line) => {
          if (/^[一二三]、/.test(line.trim())) {
            const h = document.createElement("h3");
            h.textContent = line.trim();
            body.appendChild(h);
          } else {
            para(line.replace(/^[-*]\s*/, "· "));
          }
        });
      } else {
        const h = document.createElement("h3");
        h.textContent = rowsLength() ? "按规则给出的分析（模型未返回时使用）" : "按规则给出的分析";
        body.appendChild(h);
        rule.forEach(para);
      }

      $("#analysis-meta").textContent = llm ? "模型已按导入资料作答" : "本机规则分析";
      $("#analysis").scrollIntoView({ behavior: "smooth", block: "start" });
    } finally {
      state.analyzing = false;
      $("#btn-analyze").disabled = false;
    }
  }

  function rowsLength() {
    return state.facts.filter((f) => f.numeric).length;
  }

  /* ---------------- 本机知识库 ---------------- */

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE);
      const value = JSON.parse(raw || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (error) {
      return {};
    }
  }

  function save() {
    const store = readStore();
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const batch = {
      at: stamp,
      docs: state.docs.map((d) => ({ name: d.name, chars: d.text.replace(/\s/g, "").length })),
      count: state.facts.length,
    };
    const seen = new Set((store.facts || []).map((f) => f.text + "@" + f.source));
    const fresh = state.facts
      .map((f) => ({ text: f.text, cat: f.cat, source: f.source, numeric: f.numeric }))
      .filter((f) => !seen.has(f.text + "@" + f.source));

    store.batches = (store.batches || []).concat([batch]).slice(-20);
    store.facts = (store.facts || []).concat(fresh).slice(-600);

    try {
      localStorage.setItem(STORE, JSON.stringify(store));
    } catch (error) {
      $("#status").textContent = "本机知识库已满，请先点下方「清空本机知识库」再导入。";
      return;
    }
    renderKb();
    $("#status").textContent = `已入库：新增 ${fresh.length} 条事实（去重后），累计 ${store.facts.length} 条。`;
  }

  function renderKb() {
    const store = readStore();
    const facts = store.facts || [];
    $("#kb").hidden = facts.length === 0;
    $("#kb-meta").textContent = `${facts.length} 条事实 · ${(store.batches || []).length} 次导入`;
    const list = $("#kb-list");
    list.innerHTML = "";
    (store.batches || []).slice().reverse().forEach((batch) => {
      const li = document.createElement("li");
      const time = document.createElement("time");
      time.textContent = batch.at;
      const span = document.createElement("span");
      span.textContent = `${batch.docs.map((d) => d.name).join("、")} · ${batch.facts.length} 条事实`;
      li.append(time, span);
      list.appendChild(li);
    });
  }

  /* 供其他页面检索（档案 Agent 会并进来） */
  window.ShuzhiImportedKB = {
    all() { return readStore().facts || []; },
    search(query) {
      const facts = readStore().facts || [];
      const terms = String(query).match(/[\u4e00-\u9fa5]{2}|[a-zA-Z0-9]+/g) || [];
      if (!terms.length) return [];
      return facts
        .map((f) => {
          let score = 0;
          terms.forEach((t) => { if (f.text.includes(t)) score += 1; });
          return { fact: f, score };
        })
        .filter((row) => row.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((row) => ({ id: "导入", title: row.fact.cat + " · " + row.fact.source, text: row.fact.text }));
    },
  };

  /* ---------------- 交互 ---------------- */

  const drop = $("#drop");

  ["dragenter", "dragover"].forEach((ev) => {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("is-over"); });
  });
  ["dragleave", "drop"].forEach((ev) => {
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("is-over"); });
  });
  drop.addEventListener("drop", async (e) => {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    const n = await ingestFiles(files);
    $("#status").textContent = `读取 ${n} 个文件`;
  });

  $("#pick").addEventListener("click", () => $("#file").click());
  $("#file").addEventListener("change", async (e) => {
    const n = await ingestFiles(e.target.files || []);
    $("#status").textContent = `读取 ${n} 个文件`;
    e.target.value = "";
  });

  $("#btn-extract").addEventListener("click", () => {
    const paste = $("#paste").value.trim();
    state.docs = state.docs.filter((d) => d.name !== "粘贴内容");
    if (paste) state.docs.push({ name: "粘贴内容", text: paste });
    if (!state.docs.length) {
      $("#status").textContent = "还没有读到内容：拖入文件或先粘贴一段资料。";
      return;
    }
    const facts = extract();
    $("#status").textContent = `抽取完成：${facts.length} 条条目`;
    render();
  });

  $("#btn-clear").addEventListener("click", () => {
    state.docs = [];
    state.facts = [];
    $("#paste").value = "";
    $("#file").value = "";
    $("#panel").hidden = true;
    $("#analysis").hidden = true;
    $("#status").textContent = "已清空本次导入的内容（知识库里的记录不受影响）。";
  });

  $("#btn-save").addEventListener("click", save);
  $("#btn-analyze").addEventListener("click", analyze);
  $("#btn-wipe").addEventListener("click", () => {
    localStorage.removeItem(STORE);
    renderKb();
    $("#status").textContent = "本机知识库已清空。";
  });

  renderKb();
})();
