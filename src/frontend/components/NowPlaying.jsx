import { useEffect, useState } from "react";
import { Note } from "./Icons";

const NowPlaying = () => {
  const [songData, setSongData] = useState(null);

  useEffect(() => {
    const fetchRecentSong = async () => {
      const userName = import.meta.env.VITE_LISTENBRAINZ_USERNAME;
      if (!userName) return;

      const base = `https://api.listenbrainz.org/1/user/${encodeURIComponent(userName)}`;
      const latest = async (path) =>
        (await (await fetch(`${base}/${path}`)).json()).payload?.listens?.[0];

      try {
        // playing-now is empty when idle, so fall back to the last listen.
        const nowPlaying = await latest("playing-now");
        const listen = nowPlaying ?? (await latest("listens?count=1"));
        const track = listen?.track_metadata;
        if (track) {
          const map = track.mbid_mapping;
          const spotifyUrl = track.additional_info?.origin_url;
          // Tracks still playing usually have no Cover Art Archive match yet,
          // so fall back to Spotify's public oEmbed thumbnail.
          const image = map?.caa_id
            ? `https://coverartarchive.org/release/${map.caa_release_mbid}/${map.caa_id}-250.jpg`
            : spotifyUrl?.startsWith("https://open.spotify.com/") &&
              (await fetch(
                `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
              )
                .then((r) => r.json())
                .then((d) => d.thumbnail_url)
                .catch(() => null));
          setSongData({
            name: track.track_name,
            artist: track.artist_name,
            image,
            url: `https://listenbrainz.org/user/${encodeURIComponent(userName)}/`,
            nowPlaying: Boolean(nowPlaying),
          });
        }
      } catch (error) {
        console.error("Error fetching track:", error);
      }
    };

    fetchRecentSong();
  }, []);

  if (!songData) return null;

  return (
    <a
      href={songData.url}
      target="_blank"
      rel="noopener noreferrer"
      className="now-playing"
    >
      <div
        className="np-cover"
        style={
          songData.image ? { backgroundImage: `url(${songData.image})` } : {}
        }
      >
        {!songData.image && <Note size={16} />}
      </div>
      <div className="np-text">
        <span className="np-title">{songData.name}</span>
        <span className="np-artist">{songData.artist}</span>
      </div>
      {songData.nowPlaying && (
        <div className="np-wave">
          <span />
          <span />
          <span />
          <span />
        </div>
      )}
    </a>
  );
};

export default NowPlaying;
