import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDiscord } from '../src/discord.js';
import { createTwitch } from '../src/twitch.js';
import { HttpError } from '../src/http.js';
import { silentLog } from './helpers.js';

function json(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

// Answers requests in order and records them.
function scriptedFetch(responses) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url: String(url), ...options });
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected request to ${url}`);
    return typeof next === 'function' ? next(String(url), options) : next;
  };
  return { fetch, calls };
}

test('Discord: retries after a rate limit and returns the message ID', async () => {
  const { fetch, calls } = scriptedFetch([json(429, { retry_after: 0.5 }), json(200, { id: '999' })]);
  const waits = [];
  const discord = createDiscord({
    webhookUrl: 'https://discord.test/api/webhooks/1/abc?thread_id=5',
    fetch,
    sleep: async ms => waits.push(ms),
    log: silentLog,
  });

  assert.equal(await discord.send({ content: 'hi' }), '999');
  assert.equal(calls.length, 2);
  assert.equal(waits[0], 750);
  const url = new URL(calls[1].url);
  assert.equal(url.searchParams.get('wait'), 'true');
  assert.equal(url.searchParams.get('thread_id'), '5');
});

test('Discord: edits use the message URL and errors carry the status', async () => {
  const { fetch, calls } = scriptedFetch([json(200, {}), json(404, { message: 'Unknown Message' })]);
  const discord = createDiscord({ webhookUrl: 'https://discord.test/api/webhooks/1/abc', fetch, sleep: async () => {}, log: silentLog });

  await discord.edit('42', { content: 'x' });
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].url, 'https://discord.test/api/webhooks/1/abc/messages/42');

  await assert.rejects(discord.edit('43', {}), error => error instanceof HttpError && error.status === 404);
});

test('Discord: gives up after too many rate limits', async () => {
  const { fetch } = scriptedFetch(Array.from({ length: 4 }, () => json(429, { retry_after: 0 })));
  const discord = createDiscord({ webhookUrl: 'https://discord.test/hook', fetch, sleep: async () => {}, maxRetries: 3, log: silentLog });
  await assert.rejects(discord.send({}), error => error.status === 429);
});

test('Twitch: sends the secret in the body and follows pagination', async () => {
  const { fetch, calls } = scriptedFetch([
    json(200, { access_token: 'tok' }),
    json(200, { data: [{ id: 'a' }], pagination: { cursor: 'c1' } }),
    json(200, { data: [{ id: 'b' }], pagination: {} }),
  ]);
  const twitch = createTwitch({ clientId: 'id', clientSecret: 'shh', fetch, log: silentLog });

  const streams = await twitch.getStreamsByGame(['1', '2']);
  assert.deepEqual(streams.map(stream => stream.id), ['a', 'b']);

  assert.ok(!calls[0].url.includes('shh'));
  assert.match(String(calls[0].body), /client_secret=shh/);

  const firstPage = new URL(calls[1].url);
  assert.deepEqual(firstPage.searchParams.getAll('game_id'), ['1', '2']);
  assert.equal(calls[1].headers.Authorization, 'Bearer tok');
  assert.equal(new URL(calls[2].url).searchParams.get('after'), 'c1');
});

test('Twitch: stops at the page limit', async () => {
  const page = () => json(200, { data: [{ id: 'x' }], pagination: { cursor: 'more' } });
  const { fetch } = scriptedFetch([json(200, { access_token: 'tok' }), page(), page()]);
  const twitch = createTwitch({ clientId: 'id', clientSecret: 's', fetch, maxPages: 2, log: silentLog });

  assert.equal((await twitch.getStreamsByGame(['1'])).length, 2);
});

test('Twitch: errors carry the status', async () => {
  const { fetch } = scriptedFetch([json(200, { access_token: 'tok' }), json(401, { message: 'Invalid token' })]);
  const twitch = createTwitch({ clientId: 'id', clientSecret: 's', fetch, log: silentLog });
  await assert.rejects(twitch.getGames(['Game']), error => error.status === 401);
});
