// Fetchers: GitHub activity (via Sprites GitHub connector when configured,
// else the public unauthenticated API) and Hacker News front page (Algolia,
// no key). All output is plain data — no rendering here.
const config = require("./config");

const GH_API = "https://api.github.com";
const HN_API = "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=8";

async function getJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { Accept: "application/vnd.github+json", ...headers },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

function githubEventsUrl() {
  if (config.githubConnectionId) {
    return (
      `${config.gatewayBase}/github/${config.githubConnectionId}` +
      `/users/${config.githubUser}/events/public?per_page=100`
    );
  }
  return `${GH_API}/users/${config.githubUser}/events/public?per_page=100`;
}

function normalizeEvent(ev) {
  const repo = (ev.repo && ev.repo.name) || "unknown";
  const time = ev.created_at || new Date().toISOString();
  const p = ev.payload || {};
  switch (ev.type) {
    case "PushEvent": {
      const commits = (p.commits || []).map((c) => c.message);
      return {
        type: "push", repo, time,
        title: `${commits.length} commit${commits.length === 1 ? "" : "s"} to ${repo}`,
        detail: commits.slice(0, 3).join(" | "),
        url: `https://github.com/${repo}`,
        count: commits.length,
      };
    }
    case "IssuesEvent":
      return {
        type: "issue", repo, time,
        title: `Issue ${p.action || ""}: ${(p.issue && p.issue.title) || ""}`,
        detail: `#${p.issue ? p.issue.number : "?"} in ${repo}`,
        url: (p.issue && p.issue.html_url) || `https://github.com/${repo}`,
        count: 1,
      };
    case "PullRequestEvent":
      return {
        type: "pr", repo, time,
        title: `PR ${p.action || ""}: ${(p.pull_request && p.pull_request.title) || ""}`,
        detail: `#${p.pull_request ? p.pull_request.number : "?"} in ${repo}`,
        url: (p.pull_request && p.pull_request.html_url) || `https://github.com/${repo}`,
        count: 1,
      };
    case "WatchEvent":
      return { type: "star", repo, time, title: `Starred ${repo}`, detail: repo, url: `https://github.com/${repo}`, count: 1 };
    case "CreateEvent":
      return { type: "create", repo, time, title: `Created ${p.ref_type || ""} ${p.ref || repo}`, detail: repo, url: `https://github.com/${repo}`, count: 1 };
    case "ForkEvent":
      return { type: "fork", repo, time, title: `Forked ${repo}`, detail: repo, url: `https://github.com/${repo}`, count: 1 };
    default:
      return { type: ev.type, repo, time, title: `${ev.type} in ${repo}`, detail: repo, url: `https://github.com/${repo}`, count: 1 };
  }
}

async function fetchGithubActivity() {
  const raw = await getJson(githubEventsUrl());
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const events = (Array.isArray(raw) ? raw : [])
    .map(normalizeEvent)
    .filter((e) => new Date(e.time).getTime() >= cutoff);

  // The public events feed can miss API-driven pushes, so also read the
  // recently created / pushed repos and synthesize matching events.
  try {
    const reposUrl = config.githubConnectionId
      ? `${config.gatewayBase}/github/${config.githubConnectionId}/users/${config.githubUser}/repos?sort=created&direction=desc&per_page=30`
      : `${GH_API}/users/${config.githubUser}/repos?sort=created&direction=desc&per_page=30`;
    const repos = await getJson(reposUrl);
    const seenPush = new Set(events.filter((e) => e.type === "push").map((e) => e.repo));
    const seenCreate = new Set(events.filter((e) => e.type === "create").map((e) => e.repo));
    for (const r of Array.isArray(repos) ? repos : []) {
      const full = r.full_name || r.name;
      if (r.created_at && new Date(r.created_at).getTime() >= cutoff && !seenCreate.has(full)) {
        events.push({
          type: "create", repo: full, time: r.created_at,
          title: `Created repository ${r.name}`,
          detail: r.description || "",
          url: r.html_url || `https://github.com/${full}`, count: 1,
        });
      }
      if (r.pushed_at && new Date(r.pushed_at).getTime() >= cutoff && !seenPush.has(full)) {
        events.push({
          type: "push", repo: full, time: r.pushed_at,
          title: `Pushed to ${r.name}`,
          detail: r.description || "",
          url: r.html_url || `https://github.com/${full}`, count: 1,
        });
      }
    }
  } catch (e) {
    console.error("[fetchers] repos fallback failed:", e.message);
  }

  events.sort((a, b) => new Date(b.time) - new Date(a.time));
  const byType = {};
  for (const e of events) byType[e.type] = (byType[e.type] || 0) + 1;
  const repos = [...new Set(events.map((e) => e.repo))];
  const commits = events
    .filter((e) => e.type === "push")
    .reduce((n, e) => n + (e.count || 0), 0);
  return {
    source: config.githubConnectionId ? "github-connector" : "github-public-api",
    user: config.githubUser,
    windowHours: 24,
    total: events.length,
    commits,
    byType,
    repos,
    events: events.slice(0, 30),
  };
}

async function fetchHackerNews() {
  const data = await getJson(HN_API);
  const hits = (data.hits || []).map((h) => ({
    title: h.title || "",
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    points: h.points || 0,
    comments: h.num_comments || 0,
  }));
  return { source: "hn-algolia", stories: hits.slice(0, 8) };
}

// "Repo Weather" — a plain-language read of the last 24h, used by the
// writer prompt and by the no-LLM fallback.
function repoWeather(activity) {
  const total = activity.total;
  const openIssues = activity.byType.issue || 0;
  if (total === 0)
    return { condition: "Becalmed", summary: "Not a breath of wind on the repos. The seas are glass; a fine day to plan, a poor day to ship." };
  if (total >= 12)
    return { condition: "Stormy", summary: `A gale of ${total} events in a day, ${activity.commits} commits strong. Batten down the hatches and review before you merge.` };
  if (total >= 6)
    return { condition: "Breezy", summary: `${total} events and ${activity.commits} commits — a brisk, productive wind. Good sailing for shippers.` };
  if (total >= 2)
    return { condition: "Fair", summary: `${total} events, ${activity.commits} commits. Light airs, clear skies — steady work, no squalls.` };
  return { condition: "Fair", summary: `A quiet day: ${total} event, ${activity.commits} commit. The harbour is calm.` };
}

module.exports = { fetchGithubActivity, fetchHackerNews, repoWeather };
