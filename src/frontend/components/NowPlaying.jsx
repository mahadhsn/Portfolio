import { useSyncExternalStore } from "react";
import { Note } from "./Icons";

// One shared poller for every <NowPlaying /> on the page (the sidebar and the
// mobile bar both render one). It pauses while the tab is hidden and refreshes
// as soon as the tab is visible again.
const POLL_MS = 30_000;
const listeners = new Set();
let timer = null;
let song = (() => {
  // Show the last known song right away; the endpoint takes ~1s to answer.
  try {
    return JSON.parse(localStorage.getItem("nowPlaying"));
  } catch {
    return null;
  }
})();

async function refresh() {
  try {
    const res = await fetch("/api/now-playing");
    if (res.status !== 200) return;
    song = await res.json();
    localStorage.setItem("nowPlaying", JSON.stringify(song));
    listeners.forEach((notify) => notify());
  } catch (error) {
    console.error("Error fetching track:", error);
  }
}

function onVisibilityChange() {
  clearInterval(timer);
  if (document.hidden) return;
  refresh();
  timer = setInterval(refresh, POLL_MS);
}

function subscribe(notify) {
  listeners.add(notify);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisibilityChange);
    onVisibilityChange();
  }
  return () => {
    listeners.delete(notify);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearInterval(timer);
    }
  };
}

const NowPlaying = () => {
  const songData = useSyncExternalStore(subscribe, () => song);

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
