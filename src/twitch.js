import { HttpError, readBody } from './http.js';

const HELIX = 'https://api.twitch.tv/helix/';
// Twitch accepts at most 100 ids or names per request.
const BATCH = 100;

function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

export function createTwitch({ clientId, clientSecret, fetch = globalThis.fetch, maxPages = 10, log = console }) {
  let token;

  async function getToken() {
    if (token) return token;
    const res = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      // Credentials go in the form body, not the URL, so they never show up in URL logs.
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
      }),
    });
    const body = await readBody(res);
    if (!res.ok) throw new HttpError('Error getting Twitch token', res.status, body);
    token = body.access_token;
    return token;
  }

  // params is a list of [key, value] pairs, so a key can repeat (game_id=1&game_id=2).
  async function get(path, params) {
    const url = new URL(path, HELIX);
    for (const [key, value] of params) url.searchParams.append(key, value);
    const res = await fetch(url, {
      headers: {
        'Client-ID': clientId,
        'Authorization': `Bearer ${await getToken()}`,
      },
    });
    const body = await readBody(res);
    if (!res.ok) throw new HttpError(`Twitch API error on /${path}`, res.status, body);
    return body;
  }

  async function getPaged(path, params) {
    const items = [];
    let cursor;
    for (let page = 0; page < maxPages; page++) {
      const body = await get(path, cursor ? [...params, ['after', cursor]] : params);
      const data = body.data ?? [];
      items.push(...data);
      cursor = body.pagination?.cursor;
      if (!cursor || data.length === 0) return items;
    }
    log.warn(`Stopped after ${maxPages} pages of /${path}; some streams were not checked.`);
    return items;
  }

  async function getBatched(path, key, values, extra = []) {
    const items = [];
    for (const group of chunk(values, BATCH)) {
      const body = await get(path, [...group.map(value => [key, value]), ...extra]);
      items.push(...(body.data ?? []));
    }
    return items;
  }

  return {
    getGames: names => getBatched('games', 'name', names),
    getUsers: ids => getBatched('users', 'id', ids),
    getStreamsByUser: ids => getBatched('streams', 'user_id', ids, [['first', '100']]),
    async getStreamsByGame(gameIds) {
      const streams = [];
      for (const group of chunk(gameIds, BATCH)) {
        streams.push(...await getPaged('streams', [...group.map(id => ['game_id', id]), ['first', '100']]));
      }
      return streams;
    },
  };
}
