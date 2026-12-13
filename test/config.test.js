import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { filterReason } from '../src/filters.js';
import { makeConfig, makeStream } from './helpers.js';

const base = {
  TWITCH_CLIENT_ID: 'id',
  TWITCH_CLIENT_SECRET: 'secret',
  DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/abc',
  TWITCH_GAME_NAME: 'Game',
};

test('names every missing required variable', () => {
  assert.throws(() => loadConfig({ TWITCH_CLIENT_ID: 'id', TWITCH_GAME_NAME: '  ' }),
    /TWITCH_CLIENT_SECRET, DISCORD_WEBHOOK_URL, TWITCH_GAME_NAME/);
});

test('splits game names on ";" and new lines but not commas', () => {
  const config = loadConfig({ ...base, TWITCH_GAME_NAME: 'Warhammer 40,000: Dawn of War; Just Chatting\nArt' });
  assert.deepEqual(config.gameNames, ['Warhammer 40,000: Dawn of War', 'Just Chatting', 'Art']);
});

test('empty optional variables use the defaults', () => {
  const config = loadConfig({ ...base, MIN_VIEWERS: '', DISCORD_ROLE_ID: '', RESTART_COOLDOWN_MINUTES: '' });
  assert.equal(config.filters.minViewers, 0);
  assert.equal(config.roleId, null);
  assert.equal(config.restartCooldownMinutes, 120);
  assert.equal(config.freshStartMaxAgeMinutes, 60);
});

test('rejects invalid numbers and role IDs', () => {
  assert.throws(() => loadConfig({ ...base, MIN_VIEWERS: 'ten' }), /MIN_VIEWERS/);
  assert.throws(() => loadConfig({ ...base, DISCORD_ROLE_ID: '<@&123>' }), /DISCORD_ROLE_ID/);
});

test('filters', () => {
  const check = (env, stream) => filterReason(makeStream(stream), makeConfig(env).filters);

  assert.equal(check({}, {}), null);
  assert.match(check({ ALLOWED_STREAMERS: 'bob, carol' }, {}), /ALLOWED_STREAMERS/);
  assert.equal(check({ ALLOWED_STREAMERS: 'ALICE' }, {}), null);
  assert.match(check({ BLOCKED_STREAMERS: 'alice' }, {}), /BLOCKED_STREAMERS/);
  assert.match(check({ MIN_VIEWERS: '50' }, { viewer_count: 49 }), /MIN_VIEWERS/);
  assert.match(check({ STREAM_LANGUAGES: 'es, pt' }, { language: 'en' }), /STREAM_LANGUAGES/);
  assert.equal(check({ STREAM_LANGUAGES: 'EN' }, { language: 'en' }), null);
  assert.match(check({ TITLE_KEYWORDS: 'speedrun' }, { title: 'chill stream' }), /TITLE_KEYWORDS/);
  assert.equal(check({ TITLE_KEYWORDS: 'speedrun, any%' }, { title: 'Any% SPEEDRUN attempts' }), null);
});
