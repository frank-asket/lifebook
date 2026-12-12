const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com']);

/**
 * The video ID from a YouTube link an editor pasted (watch, youtu.be, embed, shorts or live forms), or null.
 * Only HTTPS YouTube hosts are accepted; anything else is rejected rather than guessed.
 */
export function youtubeVideoId(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !HOSTS.has(url.hostname.toLowerCase())) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const id = url.hostname.toLowerCase() === 'youtu.be' ? parts[0]
    : parts[0] === 'watch' ? url.searchParams.get('v')
    : ['embed', 'shorts', 'live'].includes(parts[0] ?? '') ? parts[1]
    : null;
  return id && VIDEO.test(id) ? id : null;
}

export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** Channels the operator approved. A channel removed here hides its teachings immediately. */
export function approvedYoutubeChannels(): string[] {
  return [...new Set((process.env.YOUTUBE_APPROVED_CHANNEL_IDS || '').split(',').map(value => value.trim()).filter(id => /^UC[A-Za-z0-9_-]{22}$/.test(id)))];
}
