import fs from 'fs';

// Loads the history of announced streams, dropping streamers not seen for expirationMs.
// `fresh` is true when there was no usable history (first run, or the cache was lost).
export function loadState(file, { now, expirationMs, log = console }) {
  if (!fs.existsSync(file)) return { entries: {}, fresh: true };

  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    log.warn(`Could not read ${file}, starting with empty history: ${e.message}`);
    return { entries: {}, fresh: true };
  }

  const entries = {};
  for (const [streamerId, info] of Object.entries(data && typeof data === 'object' ? data : {})) {
    if (!info || typeof info !== 'object') continue;
    // Files from older versions only have `timestamp`.
    const lastSeen = Number(info.lastSeen ?? info.timestamp ?? 0);
    if (now - lastSeen >= expirationMs) continue;
    const { timestamp, ...rest } = info;
    entries[streamerId] = { ...rest, lastSeen };
  }
  return { entries, fresh: false };
}

export function saveState(file, entries) {
  fs.writeFileSync(file, JSON.stringify(entries, null, 2));
}
