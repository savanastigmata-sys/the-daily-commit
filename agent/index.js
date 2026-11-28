// The Daily Commit — main agent.
// Serves the paper on :8080, publishes a fresh edition every morning at
// 07:00 WIB (and on demand), archives each edition to GitHub when the
// GitHub connector is configured. No API keys anywhere: GitHub + Groq are
// reached only through the Sprites gateway connectors.
const http = require("http");
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { fetchGithubActivity, fetchHackerNews } = require("./fetchers");
const { writeEdition } = require("./writer");
const { renderHtml, renderMarkdown } = require("./render");

const DATA = config.dataDir;
const STATE_FILE = path.join(DATA, "state.json");
const EDITIONS_DIR = path.join(DATA, "editions");
const LATEST_FILE = path.join(DATA, "latest.html");

fs.mkdirSync(EDITIONS_DIR, { recursive: true });

function jakartaParts(d = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: config.tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const parts = {};
  for (const p of fmt.formatToParts(d)) parts[p.type] = p.value;
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    hour: parseInt(parts.hour, 10),
    minute: parseInt(parts.minute, 10),
  };
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { issueNo: 0, editions: [], lastEditionDate: null };
  }
}

function saveState(s) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}

async function archiveToGithub(edition, markdown) {
  if (!config.githubConnectionId) {
    console.log("[archive] skipped — no GitHub connector configured");
    return { archived: false, reason: "no-github-connector" };
  }
  const url =
    `${config.gatewayBase}/github/${config.githubConnectionId}` +
    `/repos/${config.archiveOwner}/${config.archiveRepo}/contents/archive/${edition.dateStr}.md`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `archive: edition ${edition.dateStr}`,
      content: Buffer.from(markdown, "utf8").toString("base64"),
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    console.error(`[archive] GitHub gateway -> HTTP ${res.status}: ${t.slice(0, 200)}`);
    return { archived: false, reason: `http-${res.status}` };
  }
  const data = await res.json();
  console.log(`[archive] committed ${edition.dateStr}.md sha=${data?.commit?.sha || "?"}`);
  return { archived: true, sha: data?.commit?.sha };
}

let publishing = false;

async function runPipeline(trigger) {
  if (publishing) {
    console.log(`[pipeline] already running, skipping trigger=${trigger}`);
    return null;
  }
  publishing = true;
  try {
    return await runPipelineInner(trigger);
  } finally {
    publishing = false;
  }
}

async function runPipelineInner(trigger) {
  const { dateStr } = jakartaParts();
  const state = loadState();
  console.log(`[pipeline] trigger=${trigger} date=${dateStr}`);
  const [gh, hn] = await Promise.allSettled([
    fetchGithubActivity(),
    fetchHackerNews(),
  ]);
  const activity = gh.status === "fulfilled"
    ? gh.value
    : { source: "error", user: config.githubUser, total: 0, commits: 0, byType: {}, repos: [], events: [] };
  if (gh.status === "rejected") console.error("[pipeline] GitHub fetch failed:", gh.reason.message);
  const news = hn.status === "fulfilled"
    ? hn.value
    : { source: "error", stories: [] };
  if (hn.status === "rejected") console.error("[pipeline] HN fetch failed:", hn.reason.message);

  const { editorial, weather, writer } = await writeEdition(activity, news, dateStr);
  const issueNo = state.issueNo + 1;
  const edition = { dateStr, issueNo, editorial, weather, activity, hn: news, writer, trigger };
  const html = renderHtml(edition);
  const md = renderMarkdown(edition);
  fs.writeFileSync(path.join(EDITIONS_DIR, `${dateStr}.html`), html);
  fs.writeFileSync(path.join(EDITIONS_DIR, `${dateStr}.md`), md);
  fs.writeFileSync(LATEST_FILE, html);
  const archive = await archiveToGithub(edition, md);
  state.issueNo = issueNo;
  state.lastEditionDate = dateStr;
  state.lastWriter = writer;
  state.lastArchived = archive.archived;
  if (!state.editions.find((e) => e.date === dateStr)) {
    state.editions.push({ date: dateStr, issueNo });
  }
  saveState(state);
  console.log(`[pipeline] edition #${issueNo} for ${dateStr} done (writer=${writer}, archived=${archive.archived})`);
  return edition;
}

function sendHtml(res, html, code = 200) {
  res.writeHead(code, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

function sendJson(res, obj, code = 200) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj, null, 2));
}

function latestHtml() {
  try {
    return fs.readFileSync(LATEST_FILE, "utf8");
  } catch {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/") {
      const html = latestHtml();
      if (html) return sendHtml(res, html);
      return sendHtml(res, `<!DOCTYPE html><html><body style="font-family:Georgia,serif;max-width:640px;margin:60px auto;text-align:center">
        <h1>The Daily Commit</h1><p>The presses are warming up — no edition yet today.</p>
        <form method="post" action="/publish"><button style="font-size:16px;padding:10px 24px">Publish the first edition</button></form></body></html>`);
    }
    if (req.method === "GET" && url.pathname === "/health") {
      const state = loadState();
      return sendJson(res, {
        status: "ok",
        nowJakarta: jakartaParts(),
        lastEditionDate: state.lastEditionDate,
        issueNo: state.issueNo,
        editions: state.editions.length,
        connectors: {
          github: Boolean(config.githubConnectionId),
          groq: Boolean(config.groqConnectionId),
        },
        writer: state.lastWriter || null,
        uptimeSec: Math.round(process.uptime()),
      });
    }
    if (req.method === "GET" && url.pathname === "/archive") {
      const state = loadState();
      const items = state.editions.map((e) => `<li><a href="/edition/${e.date}">Edition ${e.date} (No. ${e.issueNo})</a></li>`).join("");
      return sendHtml(res, `<!DOCTYPE html><html><body style="font-family:Georgia,serif;max-width:640px;margin:60px auto">
        <h1>The Daily Commit — Archive</h1><ul>${items || "<li>No editions yet.</li>"}</ul><p><a href="/">Latest edition</a></p></body></html>`);
    }
    if (req.method === "GET" && url.pathname.startsWith("/edition/")) {
      const date = url.pathname.slice("/edition/".length);
      const file = path.join(EDITIONS_DIR, `${date}.html`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !fs.existsSync(file)) {
        return sendHtml(res, "<h1>Edition not found</h1>", 404);
      }
      return sendHtml(res, fs.readFileSync(file, "utf8"));
    }
    if (req.method === "POST" && url.pathname === "/publish") {
      const edition = await runPipeline("manual");
      res.writeHead(303, { Location: "/" });
      return res.end();
    }
    return sendHtml(res, "<h1>Not found</h1>", 404);
  } catch (e) {
    console.error("[server]", e);
    return sendJson(res, { error: String(e.message || e) }, 500);
  }
});

// Daily scheduler: while awake, check every minute; publish once the clock
// passes 07:00 WIB and today has no edition yet.
setInterval(() => {
  const { dateStr, hour, minute } = jakartaParts();
  const state = loadState();
  const due = hour > config.editionHour ||
    (hour === config.editionHour && minute >= config.editionMinute);
  if (due && state.lastEditionDate !== dateStr) {
    runPipeline("schedule").catch((e) => console.error("[scheduler]", e));
  }
}, 60 * 1000);

server.listen(config.port, "0.0.0.0", () => {
  console.log(`[daily-commit] listening on :${config.port} (github-connector=${Boolean(config.githubConnectionId)}, groq-connector=${Boolean(config.groqConnectionId)})`);
  // On (re)wake: if it is already past 07:00 WIB and today has no edition,
  // publish one so a morning wake-up still yields a paper.
  setTimeout(() => {
    const { dateStr, hour, minute } = jakartaParts();
    const state = loadState();
    const due = hour > config.editionHour ||
      (hour === config.editionHour && minute >= config.editionMinute);
    if (due && state.lastEditionDate !== dateStr) {
      runPipeline("wake").catch((e) => console.error("[wake]", e));
    }
  }, 5000);
});
