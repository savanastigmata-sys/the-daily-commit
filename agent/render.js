// Renderer: vintage broadsheet HTML (inline CSS, no external assets) and
// the Markdown archive version of an edition.
function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHtml(edition) {
  const { dateStr, issueNo, editorial, weather, activity, hn, writer } = edition;
  const stories = editorial.repoStories
    .map(
      (s) => `
      <article class="story">
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.body)}</p>
      </article>`
    )
    .join("\n");
  const wires = hn.stories
    .map(
      (s) => `
      <li><a href="${esc(s.url)}">${esc(s.title)}</a> <span class="meta">${s.points} pts · ${s.comments} comments</span></li>`
    )
    .join("\n");
  const haiku = editorial.haiku.map((l) => esc(l)).join("<br>");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Daily Commit — ${esc(dateStr)}</title>
<style>
  body { background:#f4efe4; color:#1a1a1a; font-family: Georgia, 'Times New Roman', serif; margin:0; padding:0; }
  .paper { max-width: 860px; margin: 0 auto; padding: 28px 28px 40px; background:#fbf7ec; box-shadow: 0 0 0 1px #d8cfb8, 0 10px 40px rgba(0,0,0,.18); }
  .masthead { text-align:center; border-bottom: 4px double #1a1a1a; padding-bottom: 10px; }
  .masthead .kicker { font-size: 11px; letter-spacing: 4px; text-transform: uppercase; }
  .masthead h1 { font-size: 52px; margin: 6px 0 2px; letter-spacing: 2px; font-variant: small-caps; }
  .dateline { display:flex; justify-content:space-between; font-size: 12px; border-bottom: 1px solid #1a1a1a; padding: 6px 0; text-transform: uppercase; letter-spacing: 1px; }
  h2.headline { font-size: 38px; line-height: 1.1; text-align:center; margin: 22px 0 6px; }
  .standfirst { text-align:center; font-style: italic; font-size: 17px; margin: 0 0 18px; }
  .columns { column-count: 2; column-gap: 28px; column-rule: 1px solid #c9bfa5; }
  .story h3 { font-size: 18px; margin: 0 0 4px; }
  .story p { font-size: 15px; line-height: 1.55; margin: 0 0 14px; text-align: justify; }
  .box { border: 2px solid #1a1a1a; padding: 12px 16px; margin: 18px 0; background:#f4efe4; }
  .box h3 { margin: 0 0 6px; font-variant: small-caps; letter-spacing: 2px; }
  .box p { margin: 0; font-size: 15px; line-height: 1.5; }
  .wires h3 { font-variant: small-caps; letter-spacing: 2px; border-top: 3px double #1a1a1a; padding-top: 10px; }
  .wires ul { padding-left: 18px; }
  .wires li { font-size: 14px; margin-bottom: 6px; line-height: 1.45; }
  .wires a { color:#1a1a1a; }
  .wires .meta { color:#6b6250; font-size: 12px; }
  .haiku { text-align:center; font-style: italic; margin: 26px 0 6px; font-size: 17px; line-height: 1.7; }
  .footer { text-align:center; font-size: 12px; color:#6b6250; border-top: 1px solid #1a1a1a; margin-top: 22px; padding-top: 10px; }
  .actions { text-align:center; margin: 18px 0 4px; }
  .actions button { font-family: Georgia, serif; font-size: 15px; padding: 9px 22px; background:#1a1a1a; color:#fbf7ec; border: none; cursor: pointer; letter-spacing: 1px; }
  .actions button:hover { background:#3a3a3a; }
  .notice { text-align:center; font-size: 12px; color:#6b6250; }
  @media (max-width: 640px) { .columns { column-count: 1; } .masthead h1 { font-size: 34px; } h2.headline { font-size: 28px; } }
</style>
</head>
<body>
<div class="paper">
  <div class="masthead">
    <div class="kicker">Printed daily by an agent &middot; No humans were consulted</div>
    <h1>The Daily Commit</h1>
    <div class="kicker">All the news from your repos &middot; Fit to print</div>
  </div>
  <div class="dateline"><span>${esc(dateStr)}</span><span>Vol. I &mdash; No. ${issueNo}</span><span>Price: Free</span></div>
  <h2 class="headline">${esc(editorial.headline)}</h2>
  <p class="standfirst">${esc(editorial.standfirst)}</p>
  <div class="columns">${stories}</div>
  <div class="box">
    <h3>Repo Weather &mdash; ${esc(weather.condition)}</h3>
    <p>${esc(weather.summary)}</p>
  </div>
  <div class="box">
    <h3>Advice Column</h3>
    <p>${esc(editorial.advice)}</p>
  </div>
  <div class="wires">
    <h3>From the Wires &mdash; Hacker News</h3>
    <ul>${wires}</ul>
  </div>
  <div class="haiku">${haiku}</div>
  <div class="footer">
    The Daily Commit &middot; written aboard a Fly.io Sprite &middot;
    ${activity.total} repo events &middot; ${activity.commits} commits in the last 24h &middot;
    set in type by ${esc(writer)} &middot; <a href="/archive">Archive</a>
  </div>
  <div class="actions">
    <form method="post" action="/publish"><button type="submit">Publish a fresh edition now</button></form>
  </div>
  <p class="notice">Editions appear here every morning at 07:00 WIB — or whenever you ring the bell above.</p>
</div>
</body>
</html>`;
}

function renderMarkdown(edition) {
  const { dateStr, issueNo, editorial, weather, activity, hn, writer } = edition;
  const stories = editorial.repoStories
    .map((s) => `### ${s.title}\n\n${s.body}\n`)
    .join("\n");
  const wires = hn.stories.map((s) => `- [${s.title}](${s.url}) (${s.points} pts, ${s.comments} comments)`).join("\n");
  return `# The Daily Commit — ${dateStr}

*Vol. I — No. ${issueNo} · Price: Free · Printed daily by an agent*

## ${editorial.headline}

*${editorial.standfirst}*

${stories}
### Repo Weather — ${weather.condition}

${weather.summary}

### Advice Column

${editorial.advice}

### From the Wires — Hacker News

${wires}

### Closing Haiku

> ${editorial.haiku.join("\n> ")}

---
_${activity.total} repo events · ${activity.commits} commits in the last 24h · set in type by ${writer}_
`;
}

module.exports = { renderHtml, renderMarkdown };
