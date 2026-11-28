// The Daily Commit — config. No secrets here: only connector IDs and
// public identifiers. Credentials live in Fly.io Connectors, never in env.
const path = require("path");

const root = path.resolve(__dirname, "..");

module.exports = {
  root,
  port: parseInt(process.env.PORT || "8080", 10),
  // Sprites gateway (only reachable from inside a Sprite).
  gatewayBase:
    process.env.SPRITES_GATEWAY || "https://api.sprites.dev/v1/gateway",
  // Set these in the Sprite env once the connections exist in the dashboard.
  githubConnectionId: process.env.GITHUB_CONNECTION_ID || "",
  groqConnectionId: process.env.GROQ_CONNECTION_ID || "",
  groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  groqBasePath: "chat/completions",
  githubUser: process.env.GITHUB_USER || "savanastigmata-sys",
  // Repo that receives the daily archive (owner/repo).
  archiveOwner: process.env.ARCHIVE_OWNER || "savanastigmata-sys",
  archiveRepo: process.env.ARCHIVE_REPO || "the-daily-commit",
  // Local persistence on the Sprite's disk (survives sleep).
  dataDir: process.env.DATA_DIR || path.join(root, "data"),
  // Daily edition time, Asia/Jakarta.
  editionHour: 7,
  editionMinute: 0,
  tz: "Asia/Jakarta",
};
