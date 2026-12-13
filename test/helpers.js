import fs from 'fs';
import os from 'os';
import path from 'path';
import { loadConfig } from '../src/config.js';

export const T0 = Date.parse('2026-01-01T12:00:00Z');
export const MINUTE = 60 * 1000;

export const silentLog = { log() {}, warn() {}, error() {} };

export function tempCacheFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'twitch-bot-test-'));
  return path.join(dir, 'notified.json');
}

export function makeConfig(env = {}) {
  return loadConfig({
    TWITCH_CLIENT_ID: 'id',
    TWITCH_CLIENT_SECRET: 'secret',
    DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/abc',
    TWITCH_GAME_NAME: 'Game',
    CACHE_FILE: tempCacheFile(),
    ...env,
  });
}

export function makeStream(overrides = {}) {
  return {
    id: 's1',
    user_id: 'u1',
    user_login: 'alice',
    user_name: 'Alice',
    game_id: '42',
    game_name: 'Game',
    title: 'Hello chat',
    viewer_count: 10,
    language: 'en',
    started_at: new Date(T0 - 5 * MINUTE).toISOString(),
    thumbnail_url: 'https://thumb/{width}x{height}.jpg',
    ...overrides,
  };
}

// A Twitch client whose answers come from `world`, which tests change between runs.
export function fakeTwitch(world) {
  return {
    async getGames(names) {
      return (world.games ?? [{ id: '42', name: 'Game' }]).filter(game =>
        names.some(name => name.toLowerCase() === game.name.toLowerCase()));
    },
    async getStreamsByGame(ids) {
      return world.streams.filter(stream => ids.includes(stream.game_id));
    },
    async getStreamsByUser(ids) {
      return [...world.streams, ...(world.otherStreams ?? [])].filter(stream => ids.includes(stream.user_id));
    },
    async getUsers(ids) {
      return ids.map(id => ({ id, profile_image_url: `https://avatar/${id}.png` }));
    },
  };
}

export function fakeDiscord() {
  const discord = {
    sent: [],
    edits: [],
    failWith: null,
    async send(payload) {
      if (discord.failWith) throw discord.failWith;
      discord.sent.push(payload);
      return `m${discord.sent.length}`;
    },
    async edit(id, payload) {
      if (discord.failWith) throw discord.failWith;
      discord.edits.push({ id, payload });
    },
  };
  return discord;
}
