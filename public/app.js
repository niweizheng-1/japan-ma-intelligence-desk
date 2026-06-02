const state = {
  payload: null,
  selectedId: null
};

const els = {
  maSignals: document.getElementById("maSignals"),
  businessSignals: document.getElementById("businessSignals"),
  tobSignals: document.getElementById("tobSignals"),
  officialFilings: document.getElementById("officialFilings"),
  itemCount: document.getElementById("itemCount"),
  itemTable: document.getElementById("itemTable"),
  detailPanel: document.getElementById("detailPanel"),
  detailType: document.getElementById("detailType"),
  channelPanel: document.getElementById("channelPanel"),
  freeQueue: document.getElementById("freeQueue"),
  paidQueue: document.getElementById("paidQueue"),
  statusText: document.getElementById("statusText"),
  daysSelect: document.getElementById("daysSelect"),
  queryInput: document.getElementById("queryInput"),
  sourceSelect: document.getElementById("sourceSelect"),
  refreshButton: document.getElementById("refreshButton"),
  watchlist: document.getElementById("watchlist"),
  exportFreeButton: document.getElementById("exportFreeButton"),
  exportPaidButton: document.getElementById("exportPaidButton"),
  urlInput: document.getElementById("urlInput"),
  analyzeButton: document.getElementById("analyzeButton"),
  urlResult: document.getElementById("urlResult"),
  contentModeSelect: document.getElementById("contentModeSelect"),
  copyContentButton: document.getElementById("copyContentButton"),
  contentOutput: document.getElementById("contentOutput")
};

function formatDate(value) {
  if (!value) return "未知时间";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function renderWatchlist(items) {
  els.watchlist.innerHTML = items.length
    ? items.map((item) => `<li>${item}</li>`).join("")
    : "<li>可在 config/watchlist.json 里添加</li>";
}

function renderStats(stats) {
  els.maSignals.textContent = stats.maSignals;
  els.businessSignals.textContent = stats.businessSignals;
  els.tobSignals.textContent = stats.tobSignals;
  els.officialFilings.textContent = stats.officialFilings;
}

function renderItems(items) {
  els.itemCount.textContent = `${items.length} 条`;
  if (!items.length) {
    els.itemTable.innerHTML = '<div class="detail-panel empty-state">当前条件下没有结果。</div>';
    return;
  }

  els.itemTable.innerHTML = items
    .map((item) => {
      const active = item.id === state.selectedId ? " active" : "";
      return `
        <article class="item-row${active}" data-id="${item.id}">
          <h4>${item.title}</h4>
          <div class="meta-line">
            <span>${item.source}</span>
            <span>${formatDate(item.publishedAt)}</span>
            <span>评分 ${item.score}</span>
            ${item.watchlistHit ? "<span>命中观察名单</span>" : ""}
          </div>
          <div class="tag-line">
            ${item.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}
          </div>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll(".item-row").forEach((row) => {
    row.addEventListener("click", () => {
      state.selectedId = row.dataset.id;
      renderSelection();
      renderGeneratedContent();
      renderItems(state.payload.items);
    });
  });
}

function getSelectedItem() {
  if (!state.payload?.items?.length) return null;
  return state.payload.items.find((item) => item.id === state.selectedId) || state.payload.items[0];
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCompanyText(item) {
  return item.companies?.length ? item.companies.join(" / ") : item.filerName || item.title;
}

function buildSourceLine(item) {
  const tags = item.tags?.length ? item.tags.join(" / ") : item.category;
  return `${item.source} | ${formatDate(item.publishedAt)} | ${tags}`;
}

function buildFreeDraft(item) {
  const company = getCompanyText(item);
  const isTob = item.category === "tob";
  const title = isTob ? `${company} 出现 TOB 官方开示，先看这 3 个点` : `${company} 的日本商业/M&A 信号`;

  return `# ${title}

来源：${buildSourceLine(item)}

今天值得看的是：${item.title}

一句话摘要：
${item.chineseSummary}

免费版重点：
1. 这是一条${isTob ? "公开买付/TOB" : "日本商业或并购"}信号，先确认交易主体、对象公司和披露时间。
2. 如果后续出现价格、比例、董事会意见、反对意见或修正公告，需要继续追踪。
3. 这类信息适合先做快讯，再根据金额、行业和控制权变化决定是否做深度分析。

读者可以先关注：
交易是否涉及控制权变化、是否可能私有化、行业里是否还有类似案例。

原始线索：
${item.url}`;
}

function buildPaidDraft(item) {
  const company = getCompanyText(item);

  return `# 付费分析提纲：${company}

核心判断：
${item.paidAngle}

1. 交易事实
- 标题：${item.title}
- 来源：${buildSourceLine(item)}
- 涉及公司：${company}
- 初步分类：${item.category.toUpperCase()}

2. 为什么值得跟
- 是否涉及控制权变化
- 是否涉及子公司化、非公开化、资本业务提携或事业转让
- 是否反映行业整合、退出压力、估值修复或战略转向

3. 需要补充核对的原始文件
- 公開買付届出書 / 意見表明報告書
- 决议公告、补充说明资料、修正公告
- 买付价格、买付期间、买付比例、资金来源、特别委员会意见

4. 可转化成付费内容的角度
- 交易结构图：谁买谁、买多少、用什么价格
- 买方逻辑：为什么现在买
- 卖方或对象公司逻辑：为什么接受
- 后续风险：价格修正、少数股东、监管、融资、整合

5. 付费结论写法
这条信息的价值不在“发生了一起交易”，而在于它可能揭示日本上市公司在控制权、退出路径和行业再编中的新变化。后续应重点跟踪公告修正、董事会意见和同业案例。`;
}

function buildSocialDraft(item) {
  const company = getCompanyText(item);

  return `# X 快讯
【日本 M&A 快讯】${item.title}
来源：${item.source}
时间：${formatDate(item.publishedAt)}
看点：${item.freeAngle}
原文：${item.url}

# 小红书卡片文案
标题：日本公司又有新交易：${company} 这条信号值得看

卡片 1：发生了什么
${item.title}

卡片 2：为什么重要
这不是普通新闻，而是来自${item.source}的交易/商业信号，适合追踪控制权、行业整合和资本动作。

卡片 3：普通读者怎么看
先看三件事：谁买谁、买多少、为什么现在买。

卡片 4：付费版会继续拆
交易结构、价格逻辑、同业案例、后续风险。`;
}

function buildGeneratedContent(item, mode) {
  if (!item) return "";
  if (mode === "paid") return buildPaidDraft(item);
  if (mode === "social") return buildSocialDraft(item);
  return buildFreeDraft(item);
}

function renderGeneratedContent() {
  const item = getSelectedItem();
  if (!els.contentOutput) return;
  if (!item) {
    els.contentOutput.className = "content-output empty-state";
    els.contentOutput.textContent = "选择左侧条目后，这里会生成可直接用于公众号、小红书、X 和付费周报的中文内容。";
    return;
  }

  const content = buildGeneratedContent(item, els.contentModeSelect?.value || "free");
  els.contentOutput.className = "content-output";
  els.contentOutput.innerHTML = `<pre>${escapeHtml(content)}</pre>`;
}

function renderSelection() {
  const item = getSelectedItem();
  if (!item) {
    els.detailType.textContent = "未选择";
    els.detailPanel.className = "detail-panel empty-state";
    els.detailPanel.textContent = "没有可显示的条目。";
    return;
  }

  state.selectedId = item.id;
  els.detailType.textContent = item.category.toUpperCase();
  els.detailPanel.className = "detail-panel";
  els.detailPanel.innerHTML = `
    <div class="detail-summary">
      <div>
        <h4>${item.title}</h4>
        <p><a href="${item.url}" target="_blank" rel="noreferrer">打开原文</a> · ${item.source} · ${formatDate(item.publishedAt)}</p>
      </div>
      <div class="detail-card">
        <strong>中文摘要</strong>
        <p>${item.chineseSummary}</p>
      </div>
      <div class="detail-card">
        <strong>涉及公司</strong>
        <p>${item.companies.length ? item.companies.join("、") : "暂未自动识别"}</p>
      </div>
      <div class="detail-card">
        <strong>免费内容角度</strong>
        <p>${item.freeAngle}</p>
      </div>
      <div class="detail-card">
        <strong>付费内容角度</strong>
        <p>${item.paidAngle}</p>
      </div>
    </div>
  `;

  els.channelPanel.innerHTML = `
    <div class="channel-card">
      <span>公众号</span>
      <p>${item.channels.wechat}</p>
    </div>
    <div class="channel-card">
      <span>小红书</span>
      <p>${item.channels.xiaohongshu}</p>
    </div>
    <div class="channel-card">
      <span>X</span>
      <p>${item.channels.x}</p>
    </div>
  `;
}

function renderQueue(target, items, label) {
  if (!items.length) {
    target.innerHTML = `<div class="empty-state">${label}暂时为空。</div>`;
    return;
  }
  target.innerHTML = items
    .map(
      (item) => `
        <article class="queue-item">
          <h4>${item.title}</h4>
          <p>${item.angle}</p>
          <div class="meta-line"><span>${item.channel || item.gate}</span></div>
        </article>
      `
    )
    .join("");
}

function buildMarkdown(queue, title) {
  const lines = [`# ${title}`, ""];
  queue.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.title}`);
    lines.push(`   - 角度：${item.angle}`);
    lines.push(`   - 分发：${item.channel || item.gate}`);
  });
  return lines.join("\n");
}

function downloadMarkdown(filename, content) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function loadIntel() {
  els.statusText.textContent = "正在拉取公开信息...";
  els.refreshButton.disabled = true;

  const params = new URLSearchParams({
    days: els.daysSelect.value,
    query: els.queryInput.value.trim(),
    source: els.sourceSelect.value
  });

  try {
    const response = await fetch(`/api/intel?${params.toString()}`);
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.detail || payload.error || "加载失败");
    }

    state.payload = payload;
    state.selectedId = payload.items[0]?.id || null;

    renderStats(payload.stats);
    renderWatchlist(payload.meta.watchlist);
    renderItems(payload.items);
    renderSelection();
    renderGeneratedContent();
    renderQueue(els.freeQueue, payload.queues.freeQueue, "免费资料队列");
    renderQueue(els.paidQueue, payload.queues.paidQueue, "付费阅读队列");
    const edinetText = payload.meta.edinetEnabled ? "EDINET 已启用" : "当前未配置 EDINET key";
    const errorText = payload.meta.sourceErrors?.length ? `，${payload.meta.sourceErrors.length} 个来源需重试` : "";
    els.statusText.textContent = `已更新 ${payload.items.length} 条线索，${edinetText}${errorText}`;
  } catch (error) {
    els.statusText.textContent = `加载失败：${error.message}`;
    els.itemTable.innerHTML = `<div class="detail-panel empty-state">${error.message}</div>`;
  } finally {
    els.refreshButton.disabled = false;
  }
}

async function analyzeUrl() {
  const target = els.urlInput.value.trim();
  if (!target) {
    els.urlResult.textContent = "先粘贴一个单篇文章 URL。";
    return;
  }

  els.analyzeButton.disabled = true;
  els.urlResult.textContent = "正在分析...";

  try {
    const response = await fetch(`/api/analyze-url?url=${encodeURIComponent(target)}`);
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.detail || payload.error || "分析失败");
    }

    els.urlResult.innerHTML = `
      <strong>${payload.title}</strong><br />
      分类：${payload.category} / 标签：${payload.tags.join("、")}<br />
      摘要：${payload.chineseSummary}<br />
      免费角度：${payload.freeAngle}<br />
      付费角度：${payload.paidAngle}
    `;
  } catch (error) {
    els.urlResult.textContent = error.message;
  } finally {
    els.analyzeButton.disabled = false;
  }
}

els.refreshButton.addEventListener("click", loadIntel);
els.exportFreeButton.addEventListener("click", () => {
  if (!state.payload) return;
  downloadMarkdown("free-queue.md", buildMarkdown(state.payload.queues.freeQueue, "免费资料队列"));
});
els.exportPaidButton.addEventListener("click", () => {
  if (!state.payload) return;
  downloadMarkdown("paid-queue.md", buildMarkdown(state.payload.queues.paidQueue, "付费阅读队列"));
});
els.analyzeButton.addEventListener("click", analyzeUrl);
els.contentModeSelect?.addEventListener("change", renderGeneratedContent);
els.copyContentButton?.addEventListener("click", async () => {
  const item = getSelectedItem();
  const content = buildGeneratedContent(item, els.contentModeSelect?.value || "free");
  if (!content) return;
  await navigator.clipboard.writeText(content);
  els.copyContentButton.textContent = "已复制";
  window.setTimeout(() => {
    els.copyContentButton.textContent = "复制内容";
  }, 1200);
});
els.queryInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    loadIntel();
  }
});

loadIntel();
