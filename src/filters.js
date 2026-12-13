// Returns why a new stream should not be announced, or null if it should be.
export function filterReason(stream, filters) {
  const login = (stream.user_login ?? '').toLowerCase();

  if (filters.allowedStreamers.length > 0 && !filters.allowedStreamers.includes(login)) {
    return 'not in ALLOWED_STREAMERS';
  }
  if (filters.blockedStreamers.includes(login)) {
    return 'in BLOCKED_STREAMERS';
  }
  if (stream.viewer_count < filters.minViewers) {
    return `${stream.viewer_count} viewers, fewer than MIN_VIEWERS (${filters.minViewers})`;
  }
  const language = (stream.language ?? '').toLowerCase();
  if (filters.languages.length > 0 && !filters.languages.includes(language)) {
    return `language "${stream.language}" is not in STREAM_LANGUAGES`;
  }
  const title = (stream.title ?? '').toLowerCase();
  if (filters.titleKeywords.length > 0 && !filters.titleKeywords.some(keyword => title.includes(keyword))) {
    return 'title contains none of TITLE_KEYWORDS';
  }
  return null;
}
