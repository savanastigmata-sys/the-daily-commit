// Writer: turns raw activity into the newspaper's editorial content.
// Primary path — Groq (gpt-oss-120b) through the Sprites Custom API
// connector. Fallback — a deterministic template edition built from the same
// data, so the paper still ships when the connector is not configured yet.
const config = require("./config");
const { repoWeather } = require("./fetchers");

const HAIKU_POOL = [
  ["commits fall like rain", "the repo wakes before dawn", "the build is green"],
  ["a quiet harbour", "one small commit sets sail", "the tests all pass"],
  ["merge conflicts bloom", "patience, a steady hand", "main stays green"],
  ["the issue queue grows", "one fix at a time, friend", "the sun still rises"],
  ["stars drift overhead", "someone liked the work today", "keep shipping it"],
];

function haikuFor(dateStr) {
  let h = 0;
  for (const ch of dateStr) h = (h * 31 + ch.charCodeAt(0)) % HAIKU_POOL.length;
  return HAIKU_POOL[h];
}

function buildPrompt(activity, hn, weather, dateStr) {
  const evLines = activity.events.slice(0, 12).map((e) => {
    return `- [${e.type}] ${e.title} — ${e.detail || ""} (${e.time})`;
  }).join("\n");
  const hnLines = hn.stories.map((s) => `- ${s.title} (${s.points} pts, ${s.comments} comments)`).join("\n");
  return [
    {
      role: "system",
      content:
        "You are the editor of THE DAILY COMMIT, a vintage 1920s broadsheet newspaper about one developer's GitHub activity. " +
        "Write in a warm, slightly theatrical broadsheet voice. Never invent events, repos, numbers or quotes that are not in the data. " +
        "If there was no activity, say so plainly and charmingly instead of inventing news. " +
        "Reply with JSON ONLY, exactly this shape: " +
        '{"headline": string, "standfirst": string, "repoStories": [{"title": string, "body": string}], "advice": string, "haiku": [string, string, string]}. ' +
        "repoStories: at most 3, each 2-3 sentences grounded in the events. advice: one concrete thing to do today, grounded in the data. " +
        "haiku: exactly 3 lines, 5-7-5 syllables, about the day in the repos.",
    },
    {
      role: "user",
      content:
        `Date: ${dateStr}\nDeveloper: ${config.githubUser}\n` +
        `Repo weather: ${weather.condition} — ${weather.summary}\n` +
        `Activity in the last 24h: ${activity.total} events, ${activity.commits} commits. Repos touched: ${activity.repos.join(", ") || "none"}.\n` +
        `Events:\n${evLines || "(no events)"}\n\n` +
        `Top Hacker News stories today:\n${hnLines || "(none)"}\n\n` +
        "Write today's edition as JSON.",
    },
  ];
}

async function writeWithGroq(activity, hn, weather, dateStr) {
  const url = `${config.gatewayBase}/custom_api/${config.groqConnectionId}/${config.groqBasePath}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.groqModel,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: buildPrompt(activity, hn, weather, dateStr),
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Groq gateway -> HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || "";
  const parsed = JSON.parse(text);
  if (!parsed.headline || !Array.isArray(parsed.repoStories) || !Array.isArray(parsed.haiku)) {
    throw new Error("Groq reply missing required fields");
  }
  return { ...parsed, writer: "groq-gpt-oss-120b", model: config.groqModel };
}

function writeFallback(activity, hn, weather, dateStr) {
  const stories = [];
  const pushes = activity.events.filter((e) => e.type === "push").slice(0, 2);
  for (const p of pushes) {
    stories.push({
      title: p.title,
      body: p.detail
        ? `The log reads: ${p.detail}. Steady hands on the keyboard, and the repository is the better for it.`
        : "Work continues apace in the repository.",
    });
  }
  const other = activity.events.find((e) => e.type === "issue" || e.type === "pr");
  if (other) {
    stories.push({
      title: other.title,
      body: `${other.detail || ""} The matter awaits a careful eye — today would be a fine day to give it one.`,
    });
  }
  if (stories.length === 0) {
    stories.push({
      title: "A Quiet Day on the Waterfront",
      body: "No commits, no issues, no pull requests crossed the wire in the last four-and-twenty hours. The repositories rest, the tests sleep, and the editor sharpens his pencil for tomorrow.",
    });
  }
  const advice =
    activity.total === 0
      ? "Open the oldest issue you own and close it — or close it out. A quiet day is the best day for housekeeping."
      : `There are ${activity.total} events to reckon with. Start with the newest push, read its diff, and make sure the tests still sing.`;
  const headline =
    activity.total === 0
      ? "ALL QUIET ON THE REPO FRONT"
      : activity.commits > 0
        ? `${activity.commits} COMMITS AND COUNTING`
        : "THE WIRES HUM WITH ACTIVITY";
  return {
    headline,
    standfirst: weather.summary,
    repoStories: stories.slice(0, 3),
    advice,
    haiku: haikuFor(dateStr),
    writer: "template-fallback",
    model: null,
  };
}

async function writeEdition(activity, hn, dateStr) {
  const weather = repoWeather(activity);
  if (config.groqConnectionId) {
    try {
      const editorial = await writeWithGroq(activity, hn, weather, dateStr);
      return { editorial, weather, writer: editorial.writer };
    } catch (e) {
      console.error("[writer] Groq failed, using fallback:", e.message);
    }
  }
  return { editorial: writeFallback(activity, hn, weather, dateStr), weather, writer: "template-fallback" };
}

module.exports = { writeEdition, writeFallback, haikuFor };
