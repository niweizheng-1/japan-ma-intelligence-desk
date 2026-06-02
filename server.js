const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 3030);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const WATCHLIST_PATH = path.join(ROOT, "config", "watchlist.json");
const EDINET_API_KEY = process.env.EDINET_API_KEY || "";

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8"
};

const MA_KEYWORDS = [
  "m&a",
  "買収",
  "買収提案",
  "公開買付",
  "tob",
  "子会社化",
  "完全子会社",
  "統合",
  "合併",
  "会社分割",
  "事業譲渡",
  "事業取得",
  "資本提携",
  "業務提携",
  "スポンサー",
  "非公開化",
  "take-private",
  "acquisition",
  "merger",
  "deal"
];

const BUSINESS_KEYWORDS = [
  "日本",
  "上場",
  "決算",
  "出資",
  "投資",
  "業界",
  "再編",
  "成長戦略",
  "新規事業",
  "撤退",
  "資金調達",
  "工場",
  "半導体",
  "医療",
  "物流",
  "retail",
  "manufacturing"
];

const TOB_KEYWORDS = ["公開買付", "tob", "take-private", "非公開化"];
const FREE_KEYWORDS = ["趋势", "观察", "快讯", "案例", "名单"];

const NEWS_FEEDS = [
  {
    id: "news-ma",
    label: "Google News Japan M&A",
    query: '日本 M&A OR 買収 OR TOB OR "事業譲渡" OR "資本提携"'
  },
  {
    id: "news-business",
    label: "Google News Japan Business",
    query: '日本 企業 OR 業界再編 OR 投資 OR 上場企業'
  }
];

const EXCLUDED_SOURCE_PATTERNS = ["日本M&Aセンター"];
const EXCLUDED_TITLE_PATTERNS = ["セミナー", "統合報告書", "スポンサーとして協賛", "お知らせ / プレスリリース"];

function readWatchlist() {
  try {
    const raw = fs.readFileSync(WATCHLIST_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.companies) ? parsed.companies : [];
  } catch {
    return [];
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

function sendText(res, status, payload, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(payload);
}

function safeFilePath(urlPath) {
  const normalized = decodeURIComponent(urlPath === "/" ? "/index.html" : urlPath);
  const candidate = path.normalize(path.join(PUBLIC_DIR, normalized));
  if (!candidate.startsWith(PUBLIC_DIR)) {
    return null;
  }
  return candidate;
}

function decodeHtml(input) {
  return input
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function stripTags(input) {
  return decodeHtml(input).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function scoreText(text, keywords) {
  const haystack = text.toLowerCase();
  return keywords.reduce((sum, keyword) => sum + (haystack.includes(keyword.toLowerCase()) ? 1 : 0), 0);
}

function detectCompanies(text) {
  const patterns = [
    /([A-Z][A-Za-z0-9&.\- ]{1,36}(?:Holdings|Group|Partners|Capital|Corp|Inc|Ltd|Co\.))/g,
    /([一-龥ぁ-んァ-ヶーA-Za-z0-9・＆\-\s]{2,32}(?:株式会社|ホールディングス|HD|グループ))/g
  ];

  const found = new Set();
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      found.add(match[1].replace(/\s+/g, " ").trim());
    }
  }
  return Array.from(found)
    .map((value) => value.replace(/\s+-\s+.*$/, "").trim())
    .filter((value) => value.length >= 2 && value.length <= 36)
    .filter((value) => !/[／/]/.test(value))
    .filter((value) => !value.includes("ニュース"))
    .slice(0, 5);
}

function classifyText(title, snippet = "") {
  const text = `${title} ${snippet}`;
  const maScore = scoreText(text, MA_KEYWORDS);
  const businessScore = scoreText(text, BUSINESS_KEYWORDS);
  const tobScore = scoreText(text, TOB_KEYWORDS);

  let category = "business";
  if (maScore > 0) category = "ma";
  if (tobScore > 0) category = "tob";

  const score = maScore * 4 + tobScore * 5 + businessScore * 2;
  const companies = detectCompanies(text);

  const freeAngle = buildFreeAngle(category, title, companies);
  const paidAngle = buildPaidAngle(category, title, companies);

  return {
    category,
    companies,
    tags: buildTags(category, text),
    score,
    freeAngle,
    paidAngle,
    chineseSummary: buildChineseSummary(category, title, snippet, companies)
  };
}

function buildTags(category, text) {
  const tags = new Set();
  if (category === "ma") tags.add("并购");
  if (category === "tob") tags.add("TOB");
  if (text.includes("事業譲渡")) tags.add("业务出售");
  if (text.includes("資本提携")) tags.add("资本合作");
  if (text.includes("半導体")) tags.add("半导体");
  if (text.includes("医療")) tags.add("医疗");
  if (text.includes("物流")) tags.add("物流");
  if (text.includes("小売")) tags.add("零售");
  if (tags.size === 0) tags.add("日本商业");
  return Array.from(tags);
}

function buildChineseSummary(category, title, snippet, companies) {
  const companyLine = companies.length ? `涉及公司：${companies.join("、")}。` : "";
  const base =
    category === "tob"
      ? "这是偏交易执行层的信号，适合重点跟踪收购主体、估值、是否存在后续整合动作。"
      : category === "ma"
        ? "这是偏并购/重组信号，适合继续追踪交易结构、行业整合逻辑和买方动机。"
        : "这是偏日本商业动态信号，适合观察行业变化、资本流向和潜在并购前奏。";

  const snippetLine = snippet ? `原始摘要：${snippet}` : "当前源未提供稳定摘要，可点开原文查看。";
  return `${base}${companyLine}${snippetLine}`;
}

function buildFreeAngle(category, title, companies) {
  const companyText = companies.length ? `${companies[0]}相关` : "这条";
  if (category === "tob") return `${companyText} TOB 快讯 + 交易看点 3 条`;
  if (category === "ma") return `${companyText} 并购信号速读：这笔交易说明了什么`;
  return `${companyText} 日本商业观察：它可能预示着哪些行业变化`;
}

function buildPaidAngle(category, title, companies) {
  const companyText = companies.length ? companies.join(" / ") : title;
  if (category === "tob") return `${companyText} 的交易结构、收购逻辑、可比案例与后续整合路线`;
  if (category === "ma") return `${companyText} 的并购逻辑、行业位置、潜在协同与下一步名单`;
  return `${companyText} 背后的资本流向、行业链条变化和并购前置机会`;
}

function buildChannelAdvice(item) {
  if (item.category === "tob") {
    return {
      wechat: "适合做交易结构拆解长文。",
      xiaohongshu: "适合做一页图解释什么是 TOB、谁在买谁。",
      x: "适合做即时快讯和原文链接分发。"
    };
  }
  if (item.category === "ma") {
    return {
      wechat: "适合做案例复盘和行业整合判断。",
      xiaohongshu: "适合做并购卡片和图解版速读。",
      x: "适合做实时线索流和媒体关系铺垫。"
    };
  }
  return {
    wechat: "适合做行业周报和趋势判断。",
    xiaohongshu: "适合做日本商业观察型短内容。",
    x: "适合做快讯和日本市场实时跟踪。"
  };
}

function parseRssItems(xml) {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/g) || [];
  return blocks.map((block, index) => {
    const get = (tag) => {
      const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return match ? stripTags(match[1]) : "";
    };

    return {
      id: `rss-${index}-${Buffer.from(get("link")).toString("base64").slice(0, 12)}`,
      title: get("title"),
      link: get("link"),
      pubDate: get("pubDate"),
      source: get("source"),
      description: get("description")
    };
  });
}

function isWithinDays(value, days) {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return date >= cutoff;
}

function shouldDropNewsItem(item) {
  const sourceText = `${item.source || ""} ${item.title || ""}`;
  return (
    EXCLUDED_SOURCE_PATTERNS.some((pattern) => sourceText.includes(pattern)) ||
    EXCLUDED_TITLE_PATTERNS.some((pattern) => item.title.includes(pattern))
  );
}

async function fetchNewsFeed(feed, days) {
  const url = new URL("https://news.google.com/rss/search");
  url.searchParams.set("q", `${feed.query} when:${days}d`);
  url.searchParams.set("hl", "ja");
  url.searchParams.set("gl", "JP");
  url.searchParams.set("ceid", "JP:ja");

  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Accept: "application/rss+xml, application/xml, text/xml"
    }
  });

  if (!response.ok) {
    throw new Error(`News feed ${feed.id} failed with ${response.status}`);
  }

  const xml = await response.text();
  return parseRssItems(xml)
    .map((item) => normalizeNewsItem(item, feed.label))
    .filter(Boolean)
    .filter((item) => isWithinDays(item.publishedAt, days));
}

function normalizeNewsItem(item, feedLabel) {
  if (shouldDropNewsItem(item)) {
    return null;
  }

  const classified = classifyText(item.title, item.description);
  if (classified.score < 2) {
    return null;
  }

  return {
    id: item.id,
    type: "news",
    source: item.source || feedLabel,
    title: item.title,
    url: item.link,
    publishedAt: item.pubDate ? new Date(item.pubDate).toISOString() : null,
    snippet: item.description,
    ...classified,
    channels: buildChannelAdvice(classified)
  };
}

async function fetchEdinetForDate(dateText) {
  if (!EDINET_API_KEY) {
    return [];
  }

  const url = new URL("https://api.edinet-fsa.go.jp/api/v2/documents.json");
  url.searchParams.set("date", dateText);
  url.searchParams.set("type", "2");
  url.searchParams.set("Subscription-Key", EDINET_API_KEY);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(`EDINET failed with ${response.status}`);
  }

  const payload = await response.json();
  if (payload && typeof payload.StatusCode === "number" && payload.StatusCode !== 200) {
    throw new Error(payload.message || `EDINET returned status ${payload.StatusCode}`);
  }

  const rows = Array.isArray(payload.results) ? payload.results : [];

  return rows
    .filter((row) => {
      const text = `${row.docDescription || ""} ${row.filerName || ""}`;
      return scoreText(text, MA_KEYWORDS) > 0 || scoreText(text, BUSINESS_KEYWORDS) > 1;
    })
    .map((row) => {
      const title = `${row.filerName || "未识别主体"} - ${row.docDescription || "EDINET 开示"}`;
      const classified = classifyText(title, row.docDescription || "");
      return {
        id: row.docID,
        type: "edinet",
        source: "EDINET",
        title,
        url: `https://disclosure2.edinet-fsa.go.jp/WEEK0010.aspx`,
        publishedAt: row.submitDateTime || dateText,
        snippet: `书类：${row.formCode || "-"} / 法令：${row.ordinanceCode || "-"} / EDINET：${row.edinetCode || "-"}`,
        filerName: row.filerName || "",
        docDescription: row.docDescription || "",
        tags: Array.from(new Set([...classified.tags, "官方开示"])),
        category: classified.category,
        companies: classified.companies.length ? classified.companies : [row.filerName].filter(Boolean),
        score: classified.score + 3,
        freeAngle: classified.freeAngle,
        paidAngle: classified.paidAngle,
        chineseSummary: `${classified.chineseSummary} 这是官方开示源，适合做更高可信度的深度跟踪。`,
        channels: buildChannelAdvice(classified)
      };
    });
}

function buildDateRange(days) {
  const result = [];
  const today = new Date();
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    result.push(date.toISOString().slice(0, 10));
  }
  return result;
}

function dedupeItems(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = `${item.title}|${item.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function filterItems(items, query, watchlist) {
  const needle = (query || "").trim().toLowerCase();
  return items.filter((item) => {
    const combined = `${item.title} ${item.snippet} ${item.tags.join(" ")} ${item.companies.join(" ")}`.toLowerCase();
    const watchHit = watchlist.some((company) => combined.includes(company.toLowerCase()));
    item.watchlistHit = watchHit;
    return needle ? combined.includes(needle) : true;
  });
}

function sortItems(items) {
  return [...items].sort((a, b) => {
    const scoreDiff = (b.score || 0) - (a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    return String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""));
  });
}

function buildQueues(items) {
  const freeQueue = items
    .filter((item) => item.score >= 2)
    .slice(0, 8)
    .map((item) => ({
      id: item.id,
      title: item.title,
      angle: item.freeAngle,
      channel: item.category === "business" ? "公众号 + 小红书" : "公众号 + X"
    }));

  const paidQueue = items
    .filter((item) => item.score >= 4)
    .slice(0, 8)
    .map((item) => ({
      id: item.id,
      title: item.title,
      angle: item.paidAngle,
      gate: item.category === "tob" ? "付费周报 + 数据库" : "付费周报"
    }));

  return { freeQueue, paidQueue };
}

function buildStats(items) {
  const maSignals = items.filter((item) => item.category === "ma").length;
  const businessSignals = items.filter((item) => item.category === "business").length;
  const tobSignals = items.filter((item) => item.category === "tob").length;
  const officialFilings = items.filter((item) => item.type === "edinet").length;
  return { maSignals, businessSignals, tobSignals, officialFilings };
}

async function buildIntelPayload(searchParams) {
  const days = Math.min(Math.max(Number(searchParams.get("days") || 7), 1), 14);
  const query = searchParams.get("query") || "";
  const source = searchParams.get("source") || "all";
  const watchlist = readWatchlist();
  const sourceErrors = [];

  const jobs = [];
  if (source === "all" || source === "news") {
    for (const feed of NEWS_FEEDS) {
      jobs.push(
        fetchNewsFeed(feed, days).catch((error) => {
          sourceErrors.push(`${feed.label}: ${error.message}`);
          return [];
        })
      );
    }
  }

  if ((source === "all" || source === "edinet") && EDINET_API_KEY) {
    for (const dateText of buildDateRange(days)) {
      jobs.push(
        fetchEdinetForDate(dateText).catch((error) => {
          sourceErrors.push(`EDINET ${dateText}: ${error.message}`);
          return [];
        })
      );
    }
  }

  const settled = await Promise.all(jobs);
  const flattened = settled.flat().filter((item) => item.type !== "error");
  const filtered = filterItems(dedupeItems(flattened), query, watchlist);
  const sorted = sortItems(filtered);
  const queues = buildQueues(sorted);

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      days,
      query,
      source,
      edinetEnabled: Boolean(EDINET_API_KEY),
      watchlist,
      sourceErrors
    },
    stats: buildStats(sorted),
    items: sorted,
    queues
  };
}

async function analyzeUrl(targetUrl) {
  const response = await fetch(targetUrl, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Accept: "text/html,application/xhtml+xml"
    }
  });

  if (!response.ok) {
    throw new Error(`URL fetch failed with ${response.status}`);
  }

  const html = await response.text();
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i);
  const ogDescMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["']/i);

  const title = stripTags(titleMatch ? titleMatch[1] : "Untitled");
  const snippet = stripTags(descMatch ? descMatch[1] : ogDescMatch ? ogDescMatch[1] : "");
  const classified = classifyText(title, snippet);

  return {
    sourceUrl: targetUrl,
    title,
    snippet,
    ...classified,
    channels: buildChannelAdvice(classified)
  };
}

async function handleRequest(req, res) {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);

    if (requestUrl.pathname === "/api/intel") {
      const payload = await buildIntelPayload(requestUrl.searchParams);
      sendJson(res, 200, payload);
      return;
    }

    if (requestUrl.pathname === "/api/analyze-url") {
      const targetUrl = requestUrl.searchParams.get("url");
      if (!targetUrl) {
        sendJson(res, 400, { error: "Missing url query parameter." });
        return;
      }
      const payload = await analyzeUrl(targetUrl);
      sendJson(res, 200, payload);
      return;
    }

    if (requestUrl.pathname.startsWith("/docs/")) {
      const targetPath = path.join(ROOT, requestUrl.pathname);
      if (!targetPath.startsWith(path.join(ROOT, "docs"))) {
        sendText(res, 403, "Forbidden");
        return;
      }
      const body = fs.readFileSync(targetPath, "utf8");
      sendText(res, 200, body, "text/markdown; charset=utf-8");
      return;
    }

    const filePath = safeFilePath(requestUrl.pathname);
    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      sendText(res, 404, "Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    sendJson(res, 500, {
      error: "Server error",
      detail: error.message
    });
  }
}

const server = http.createServer(handleRequest);

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Japan M&A Intelligence Desk running at http://localhost:${PORT}`);
  });
}

module.exports = handleRequest;
