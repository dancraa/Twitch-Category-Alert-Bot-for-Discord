import { HttpError, readBody } from './http.js';

export function createDiscord({
  webhookUrl,
  fetch = globalThis.fetch,
  sleep,
  maxRetries = 3,
  log = console,
}) {
  // Keeps any query string of the webhook URL (such as thread_id) on every request.
  function buildUrl(path = '', extraParams = {}) {
    const url = new URL(webhookUrl);
    if (path) url.pathname = url.pathname.replace(/\/+$/, '') + path;
    for (const [key, value] of Object.entries(extraParams)) url.searchParams.set(key, value);
    return url;
  }

  async function request(method, url, payload) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await readBody(res);
      if (res.ok) return body;

      if (res.status === 429 && attempt < maxRetries) {
        const retryAfterSeconds = Number(body?.retry_after ?? res.headers.get('retry-after') ?? 5);
        log.warn(`Discord rate limit hit, waiting ${retryAfterSeconds}s before retrying...`);
        await sleep(Math.ceil(retryAfterSeconds * 1000) + 250);
        continue;
      }
      throw new HttpError(`Discord webhook ${method} failed`, res.status, body);
    }
  }

  return {
    // wait=true makes Discord return the created message, so it can be edited later.
    async send(payload) {
      const message = await request('POST', buildUrl('', { wait: 'true' }), payload);
      return message?.id ?? null;
    },
    async edit(messageId, payload) {
      await request('PATCH', buildUrl(`/messages/${messageId}`), payload);
    },
  };
}
