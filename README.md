# The Daily Commit

A personal newspaper agent that lives on a Fly.io Sprite and every morning
writes a vintage broadsheet newspaper about your own GitHub repos — big
headlines, a "Repo Weather" forecast, an advice column, and one closing haiku.

Built for **Fly.io Hacksgiving 2026** (Grand Prize $2,500).

- **Live paper:** https://the-daily-commit-b637s.sprites.app
- **Runs on:** a Fly.io Sprite (persistent Linux computer for agents) with
  two Sprites connectors — GitHub (OAuth) and a Custom API connector to Groq
  (`gpt-oss-120b`, free tier).
- **Daily loop (07:00 WIB):** wake → fetch GitHub activity from the last
  24h + top Hacker News stories → Groq writes the paper → render vintage
  HTML + Markdown → publish on the Sprite URL → archive the edition to
  `archive/` in this repo → save state → sleep.

## How it works

- `agent/` — the Node.js agent (no frameworks, only `fetch`): GitHub + HN
  fetchers, the Groq newspaper writer, the vintage HTML/Markdown renderer,
  the tiny HTTP server on port 8080, and the daily scheduler.
- `archive/` — one Markdown file per edition (`YYYY-MM-DD.md`), committed
  daily by the agent through the GitHub connector.
- `state.json` — last-seen event IDs, kept on the Sprite's persistent disk.

## Run it yourself

1. Create a Sprite and clone this repo into it.
2. In the Fly.io dashboard (org → Connectors) add a **GitHub** connection
   and a **Custom API** connection pointed at `https://api.groq.com/openai/v1`
   with your Groq API key, and allow the Sprite to use both.
3. Set `GITHUB_CONNECTION_ID` and `GROQ_CONNECTION_ID` in the Sprite env,
   then `node agent/index.js` (or register it as a service on port 8080).

No API keys are ever stored in this repo or in the Sprite.
