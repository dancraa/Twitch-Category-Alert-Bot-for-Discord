const LIVE_COLOR = 6570404;
const ENDED_COLOR = 0x747f8d;

// Escape characters Discord treats as markdown, so names like "cool_guy_" render as typed.
export function escapeMarkdown(text) {
  return String(text ?? '').replace(/([\\*_~`|>\[\]])/g, '\\$1');
}

export function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function formatDuration(ms) {
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

// user_login is always the URL-safe channel name; user_name may be a localized display name.
export function channelUrl(login) {
  return `https://twitch.tv/${login}`;
}

export function buildLiveMessage(stream, { avatarUrl, roleId, now }) {
  const name = escapeMarkdown(stream.user_name);
  const game = escapeMarkdown(stream.game_name);
  const url = channelUrl(stream.user_login);

  const embed = {
    title: truncate(`🔴 ${stream.user_name} is live!`, 256),
    url,
    description: truncate(
      `${escapeMarkdown(stream.title || 'Untitled stream')}\n\nGo take a look: ${url}`,
      4096,
    ),
    color: LIVE_COLOR,
    fields: [
      { name: 'Streamer', value: name, inline: true },
      { name: 'Game', value: game, inline: true },
      { name: 'Viewers', value: String(stream.viewer_count), inline: true },
    ],
    timestamp: new Date(now).toISOString(),
  };
  if (stream.thumbnail_url) {
    const preview = stream.thumbnail_url.replace('{width}', '1280').replace('{height}', '720');
    // The query string stops Discord from showing a cached preview from an earlier stream.
    embed.image = { url: `${preview}?t=${now}` };
  }
  if (avatarUrl) embed.thumbnail = { url: avatarUrl };

  return {
    content: `${roleId ? `<@&${roleId}> ` : ''}🚨 **${name}** is live playing **${game}**!`,
    // Only the configured role can be pinged, never @everyone or anything from a stream title.
    allowed_mentions: roleId ? { parse: [], roles: [roleId] } : { parse: [] },
    embeds: [embed],
  };
}

export function buildEndedMessage(entry, { endedAt }) {
  const name = escapeMarkdown(entry.userName);
  const game = escapeMarkdown(entry.gameName);
  const url = channelUrl(entry.userLogin);
  const duration = entry.startedAt ? `Streamed for ${formatDuration(endedAt - entry.startedAt)}. ` : '';

  const embed = {
    title: truncate(`⚫ ${entry.userName} was live`, 256),
    url,
    description: truncate(
      `${escapeMarkdown(entry.title || 'Untitled stream')}\n\n${duration}Catch the next one: ${url}`,
      4096,
    ),
    color: ENDED_COLOR,
    fields: [
      { name: 'Streamer', value: name, inline: true },
      { name: 'Game', value: game, inline: true },
    ],
    timestamp: new Date(endedAt).toISOString(),
  };
  if (entry.avatarUrl) embed.thumbnail = { url: entry.avatarUrl };

  return {
    content: `⚫ **${name}** was live playing **${game}**.`,
    allowed_mentions: { parse: [] },
    embeds: [embed],
  };
}
