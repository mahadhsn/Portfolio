/* eslint-env node */

// What Mahad is playing on Spotify, or the last track if nothing is playing.
// The refresh token comes from scripts/spotify-auth.mjs and lasts 180 days.
const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN } =
  process.env;

let accessToken = null;
let accessTokenExpires = 0;

async function getAccessToken() {
  if (accessToken && Date.now() < accessTokenExpires) return accessToken;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: SPOTIFY_REFRESH_TOKEN,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Spotify token refresh failed: ${data.error}`);
  if (data.refresh_token && data.refresh_token !== SPOTIFY_REFRESH_TOKEN) {
    console.warn(
      "Spotify rotated the refresh token; rerun scripts/spotify-auth.mjs --vercel",
    );
  }
  accessToken = data.access_token;
  accessTokenExpires = Date.now() + (data.expires_in - 60) * 1000;
  return accessToken;
}

const spotify = async (path) => {
  const res = await fetch(`https://api.spotify.com/v1/me/player/${path}`, {
    headers: { Authorization: `Bearer ${await getAccessToken()}` },
  });
  if (res.status === 204) return null; // nothing playing
  if (!res.ok) throw new Error(`Spotify ${path} failed: ${res.status}`);
  return res.json();
};

const toSong = (track, nowPlaying) => ({
  name: track.name,
  artist: track.artists.map((a) => a.name).join(", "),
  image: track.album.images.at(-2)?.url ?? track.album.images[0]?.url,
  url: track.external_urls.spotify,
  nowPlaying,
});

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ message: "Method Not Allowed" });
  }
  if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !SPOTIFY_REFRESH_TOKEN) {
    return res.status(500).json({ message: "Spotify is not configured" });
  }

  try {
    const current = await spotify("currently-playing");
    let song;
    if (current?.item?.type === "track") {
      song = toSong(current.item, current.is_playing);
    } else {
      // Nothing on, or a podcast/ad: show the last song instead.
      const last = (await spotify("recently-played?limit=1"))?.items?.[0]
        ?.track;
      song = last && toSong(last, false);
    }

    // Let the CDN answer repeat visitors for a few seconds instead of Spotify.
    res.setHeader("Cache-Control", "s-maxage=10, stale-while-revalidate=20");
    if (!song) return res.status(204).end();
    return res.status(200).json(song);
  } catch (error) {
    console.error("Error fetching Spotify track:", error);
    return res.status(502).json({ message: "Error fetching track" });
  }
}
