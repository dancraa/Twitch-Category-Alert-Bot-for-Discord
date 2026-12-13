import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { runBot } from '../src/bot.js';
import { HttpError } from '../src/http.js';
import { T0, MINUTE, silentLog, makeConfig, makeStream, fakeTwitch, fakeDiscord } from './helpers.js';

function runner(config, world, discord) {
  return (time) => runBot({
    config,
    twitch: fakeTwitch(world),
    discord,
    sleep: async () => {},
    now: () => time,
    log: silentLog,
  });
}

test('announces a new stream once, even while it stays live', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  // Checked every 4 hours for 30 hours: longer than the 24 hour memory, still one alert.
  for (let hours = 0; hours <= 30; hours += 4) {
    await run(T0 + hours * 60 * MINUTE);
  }

  assert.equal(discord.sent.length, 1);
  assert.equal(discord.edits.length, 0);
  assert.match(discord.sent[0].content, /Alice/);
  assert.equal(discord.sent[0].embeds[0].thumbnail.url, 'https://avatar/u1.png');
});

test('edits the alert when the stream ends', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  await run(T0 + 60 * MINUTE);
  world.streams = [];
  await run(T0 + 65 * MINUTE);

  assert.equal(discord.edits.length, 1);
  assert.equal(discord.edits[0].id, 'm1');
  // Started 5 minutes before T0, last seen at T0 + 60 minutes.
  assert.match(discord.edits[0].payload.embeds[0].description, /Streamed for 1h 5m/);
  assert.match(discord.edits[0].payload.content, /was live/);
});

test('a quick restart reuses the old alert instead of posting again', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  world.streams = [];
  await run(T0 + 5 * MINUTE); // offline: alert edited to "was live"
  world.streams = [makeStream({ id: 's2' })];
  await run(T0 + 20 * MINUTE); // back within the 2 hour cooldown

  assert.equal(discord.sent.length, 1);
  assert.equal(discord.edits.length, 2);
  assert.match(discord.edits[1].payload.content, /is live playing/);
});

test('a long stream followed by a quick restart reuses the alert', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  // Live for 2.5 hours, checked every 30 minutes.
  for (let minutes = 0; minutes <= 150; minutes += 30) await run(T0 + minutes * MINUTE);
  // Restarted 10 minutes after the last sighting; noticed by a check 40 minutes later.
  world.streams = [makeStream({ id: 's2', started_at: new Date(T0 + 160 * MINUTE).toISOString() })];
  await run(T0 + 200 * MINUTE);

  assert.equal(discord.sent.length, 1);
  assert.match(discord.edits.at(-1).payload.content, /is live playing/);
});

test('the offline gap is measured to the new stream start, not to the check', async () => {
  const config = makeConfig({ RESTART_COOLDOWN_MINUTES: '120' });
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  // Restarted 110 minutes after the last sighting, but only noticed 130 minutes after it.
  world.streams = [makeStream({ id: 's2', started_at: new Date(T0 + 110 * MINUTE).toISOString() })];
  await run(T0 + 130 * MINUTE);

  assert.equal(discord.sent.length, 1);
});

test('a restart after the cooldown gets a new alert', async () => {
  const config = makeConfig({ RESTART_COOLDOWN_MINUTES: '30' });
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  world.streams = [];
  await run(T0 + 5 * MINUTE);
  world.streams = [makeStream({ id: 's2', started_at: new Date(T0 + 60 * MINUTE).toISOString() })];
  await run(T0 + 60 * MINUTE);

  assert.equal(discord.sent.length, 2);
});

test('a streamer who switched to another game is not marked offline', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  world.otherStreams = [makeStream({ game_id: '99', game_name: 'Other' })];
  world.streams = [];
  await run(T0 + 10 * MINUTE);

  assert.equal(discord.edits.length, 0);
});

test('without history, streams that have been live a while are recorded silently', async () => {
  const config = makeConfig({ FRESH_START_MAX_AGE_MINUTES: '60' });
  const world = {
    streams: [
      makeStream({ id: 'old', user_id: 'u1', started_at: new Date(T0 - 3 * 60 * MINUTE).toISOString() }),
      makeStream({ id: 'new', user_id: 'u2', user_login: 'bob', user_name: 'Bob' }),
    ],
  };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  assert.equal(discord.sent.length, 1);
  assert.match(discord.sent[0].content, /Bob/);

  // The silent entry must not cause an alert later either.
  await run(T0 + 5 * MINUTE);
  assert.equal(discord.sent.length, 1);
});

test('the age limit only applies when there is no history', async () => {
  const config = makeConfig({ FRESH_START_MAX_AGE_MINUTES: '60' });
  const world = { streams: [] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0); // creates the history file
  world.streams = [makeStream({ started_at: new Date(T0 - 3 * 60 * MINUTE).toISOString() })];
  await run(T0 + 5 * MINUTE);

  assert.equal(discord.sent.length, 1);
});

test('filtered streams are skipped but announced once they pass', async () => {
  const config = makeConfig({ MIN_VIEWERS: '20' });
  const world = { streams: [makeStream({ viewer_count: 5 })] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  assert.equal(discord.sent.length, 0);

  world.streams = [makeStream({ viewer_count: 25 })];
  await run(T0 + 5 * MINUTE);
  assert.equal(discord.sent.length, 1);
});

test('pings the configured role', async () => {
  const config = makeConfig({ DISCORD_ROLE_ID: '123456' });
  const discord = fakeDiscord();
  await runner(config, { streams: [makeStream()] }, discord)(T0);

  assert.match(discord.sent[0].content, /^<@&123456> /);
  assert.deepEqual(discord.sent[0].allowed_mentions, { parse: [], roles: ['123456'] });
});

test('a Discord failure fails the run and the stream is retried', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  discord.failWith = new HttpError('boom', 500, 'server error');
  const first = await run(T0);
  assert.equal(first.failed, true);

  discord.failWith = null;
  const second = await run(T0 + 5 * MINUTE);
  assert.equal(second.failed, false);
  assert.equal(discord.sent.length, 1);
});

test('a deleted alert is not reposted when the stream ends', async () => {
  const config = makeConfig();
  const world = { streams: [makeStream()] };
  const discord = fakeDiscord();
  const run = runner(config, world, discord);

  await run(T0);
  world.streams = [];
  discord.failWith = new HttpError('Unknown Message', 404, {});
  const result = await run(T0 + 5 * MINUTE);

  assert.equal(result.failed, false);
  assert.equal(discord.sent.length, 1);
});

test('watches several games and reports names that do not exist', async () => {
  const warnings = [];
  const config = makeConfig({ TWITCH_GAME_NAME: 'Game; Missing Game' });
  const world = {
    games: [{ id: '42', name: 'Game' }, { id: '7', name: 'Other' }],
    streams: [makeStream()],
  };
  const discord = fakeDiscord();
  await runBot({
    config,
    twitch: fakeTwitch(world),
    discord,
    sleep: async () => {},
    now: () => T0,
    log: { ...silentLog, warn: message => warnings.push(message) },
  });

  assert.equal(discord.sent.length, 1);
  assert.match(warnings.join('\n'), /Missing Game/);
});

test('fails when none of the games exist', async () => {
  const config = makeConfig({ TWITCH_GAME_NAME: 'Nope' });
  await assert.rejects(
    runner(config, { streams: [] }, fakeDiscord())(T0),
    /None of the games were found/,
  );
});

test('reads history files written by older versions', async () => {
  const config = makeConfig();
  fs.writeFileSync(config.cacheFile, JSON.stringify({ u1: { streamId: 's1', timestamp: T0 - 10 * MINUTE } }));
  const discord = fakeDiscord();
  await runner(config, { streams: [makeStream()] }, discord)(T0);

  assert.equal(discord.sent.length, 0);
});
