// One-time Spotify login for the now-playing widget. Spotify refresh tokens
// last 180 days, so rerun this when the widget disappears:
//   node scripts/spotify-auth.mjs            saves SPOTIFY_REFRESH_TOKEN to .env.local
//   node scripts/spotify-auth.mjs --vercel   also updates it on Vercel (production + preview)
// Needs SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.local, and the app's
// redirect URI set to http://127.0.0.1:8888/callback in the Spotify dashboard.
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const REDIRECT = "http://127.0.0.1:8888/callback";

const envText = readFileSync(ENV_FILE, "utf8");
const env = Object.fromEntries(
  envText
    .split("\n")
    .map((l) => l.match(/^(\w+)=(.*)$/)?.slice(1))
    .filter(Boolean),
);
const { SPOTIFY_CLIENT_ID: id, SPOTIFY_CLIENT_SECRET: secret } = env;
if (!id || !secret) {
  console.error(
    "Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.local first.",
  );
  process.exit(1);
}

const state = randomBytes(16).toString("hex");
const authUrl =
  "https://accounts.spotify.com/authorize?" +
  new URLSearchParams({
    response_type: "code",
    client_id: id,
    scope: "user-read-currently-playing user-read-recently-played",
    redirect_uri: REDIRECT,
    state,
  });

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  if (url.pathname !== "/callback") return res.writeHead(404).end();
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== state) {
    res.end("Login failed or was cancelled. Run the script again.");
    return finish(
      1,
      `Spotify returned: ${url.searchParams.get("error") ?? "bad state"}`,
    );
  }

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
    }),
  });
  const token = (await tokenRes.json()).refresh_token;
  if (!token) {
    res.end("Spotify didn't return a token. Check the terminal.");
    return finish(1, `Token exchange failed (HTTP ${tokenRes.status}).`);
  }

  const line = `SPOTIFY_REFRESH_TOKEN=${token}`;
  writeFileSync(
    ENV_FILE,
    /^SPOTIFY_REFRESH_TOKEN=.*$/m.test(envText)
      ? envText.replace(/^SPOTIFY_REFRESH_TOKEN=.*$/m, line)
      : envText.replace(/\n?$/, `\n${line}\n`),
  );
  console.log("Saved SPOTIFY_REFRESH_TOKEN to .env.local.");

  if (process.argv.includes("--vercel")) {
    const r = spawnSync(
      "vercel",
      [
        "env",
        "add",
        "SPOTIFY_REFRESH_TOKEN",
        "--environment",
        "production,preview",
        "--force",
        "--sensitive",
        "--yes",
      ],
      { input: token, stdio: ["pipe", "inherit", "inherit"] },
    );
    if (r.status !== 0)
      return finish(
        1,
        "Vercel update failed; set it in the dashboard instead.",
      );
    console.log(
      "Updated it on Vercel. Redeploy for the live site to pick it up.",
    );
  }
  res.end("Done! You can close this tab.");
  finish(0);
});

function finish(code, message) {
  if (message) console.error(message);
  server.close();
  process.exitCode = code;
}

server.listen(8888, "127.0.0.1", () =>
  console.log(`Open this link and click Agree:\n\n${authUrl}\n`),
);
