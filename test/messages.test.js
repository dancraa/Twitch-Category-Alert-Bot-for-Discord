import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeMarkdown, formatDuration, buildLiveMessage, buildEndedMessage } from '../src/messages.js';
import { makeStream, T0, MINUTE } from './helpers.js';

test('escapes Discord markdown', () => {
  assert.equal(escapeMarkdown('cool_guy_ *x* `y` [z]'), 'cool\\_guy\\_ \\*x\\* \\`y\\` \\[z\\]');
});

test('formats durations', () => {
  assert.equal(formatDuration(20 * 1000), '1m');
  assert.equal(formatDuration(45 * MINUTE), '45m');
  assert.equal(formatDuration(135 * MINUTE), '2h 15m');
});

test('live message links to the login name and never pings by default', () => {
  const message = buildLiveMessage(
    makeStream({ user_login: 'koreanstreamer', user_name: '한국어_이름', title: 'Hi @everyone' }),
    { now: T0 },
  );
  const embed = message.embeds[0];
  assert.equal(embed.url, 'https://twitch.tv/koreanstreamer');
  assert.match(message.content, /한국어\\_이름/);
  assert.deepEqual(message.allowed_mentions, { parse: [] });
  assert.equal(embed.image.url, `https://thumb/1280x720.jpg?t=${T0}`);
  assert.equal(embed.thumbnail, undefined);
});

test('ended message shows how long the stream lasted', () => {
  const message = buildEndedMessage(
    { userLogin: 'alice', userName: 'Alice', gameName: 'Game', title: '', startedAt: T0, avatarUrl: 'https://a.png' },
    { endedAt: T0 + 90 * MINUTE },
  );
  assert.match(message.embeds[0].description, /Untitled stream\n\nStreamed for 1h 30m\. Catch the next one: https:\/\/twitch\.tv\/alice/);
  assert.equal(message.embeds[0].thumbnail.url, 'https://a.png');
  assert.equal(message.embeds[0].image, undefined);
});
