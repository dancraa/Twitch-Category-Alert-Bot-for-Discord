import { loadState, saveState } from './state.js';
import { buildLiveMessage, buildEndedMessage } from './messages.js';
import { filterReason } from './filters.js';
import { describeError } from './http.js';

const MINUTE = 60 * 1000;
// A streamer is forgotten once they have not been seen live for this long.
export const EXPIRATION_MS = 24 * 60 * MINUTE;

function newEntry(stream, { now, messageId, avatarUrl }) {
  return {
    streamId: stream.id,
    userLogin: stream.user_login,
    userName: stream.user_name,
    gameName: stream.game_name,
    title: stream.title,
    startedAt: Date.parse(stream.started_at) || now,
    lastSeen: now,
    messageId: messageId ?? null,
    avatarUrl: avatarUrl ?? null,
    ended: false,
  };
}

/**
 * One check: announce new streams, bring back the alert of a streamer who restarted
 * within the cooldown, and mark alerts of streams that ended.
 * Returns { failed, counts }; `failed` means something should be retried next run.
 */
export async function runBot({ config, twitch, discord, sleep, now = Date.now, messageDelayMs = 2000, log = console }) {
  const { entries, fresh } = loadState(config.cacheFile, { now: now(), expirationMs: EXPIRATION_MS, log });
  const save = () => saveState(config.cacheFile, entries);
  // Write the file right away so the workflow always has something to cache.
  save();

  if (fresh) {
    log.log(`No history found: streams live for more than ${config.freshStartMaxAgeMinutes} minutes will be recorded without an alert.`);
  }

  const games = await twitch.getGames(config.gameNames);
  const foundNames = new Set(games.map(game => game.name.toLowerCase()));
  const missingNames = config.gameNames.filter(name => !foundNames.has(name.toLowerCase()));
  if (games.length === 0) {
    throw new Error(`None of the games were found on Twitch: ${config.gameNames.join(', ')}`);
  }
  if (missingNames.length > 0) {
    log.warn(`Not found on Twitch, check the spelling: ${missingNames.join(', ')}`);
  }
  log.log(`Watching: ${games.map(game => `${game.name} (${game.id})`).join(', ')}`);

  const streams = await twitch.getStreamsByGame(games.map(game => game.id));
  log.log(`Fetched ${streams.length} live streams from Twitch.`);

  const t = now();
  const cooldownMs = config.restartCooldownMinutes * MINUTE;
  const freshMaxAgeMs = config.freshStartMaxAgeMinutes * MINUTE;
  const liveIds = new Set();
  const toAlert = [];
  const toResume = [];

  for (const stream of streams) {
    liveIds.add(stream.user_id);
    const known = entries[stream.user_id];

    if (known && known.streamId === stream.id && !known.ended) {
      // Still the same broadcast: keep it fresh so long streams are not announced twice.
      known.lastSeen = t;
      continue;
    }
    // How long the streamer was offline: from the last time they were seen live to the new stream's start.
    const offlineMs = known ? (Date.parse(stream.started_at) || t) - known.lastSeen : Infinity;
    if (known && (known.streamId === stream.id || offlineMs < cooldownMs)) {
      // Back within the cooldown (or the stream briefly disappeared): reuse the old alert.
      toResume.push(stream);
      continue;
    }
    if (fresh && t - Date.parse(stream.started_at) > freshMaxAgeMs) {
      entries[stream.user_id] = newEntry(stream, { now: t });
      log.log(`Recorded ${stream.user_name} without an alert (live since before the history was lost).`);
      continue;
    }
    const reason = filterReason(stream, config.filters);
    if (reason) {
      log.log(`Skipping ${stream.user_name}: ${reason}.`);
      continue;
    }
    toAlert.push(stream);
  }
  save();

  const avatars = {};
  const needAvatars = [...toAlert, ...toResume].map(stream => stream.user_id);
  if (needAvatars.length > 0) {
    try {
      for (const user of await twitch.getUsers(needAvatars)) avatars[user.id] = user.profile_image_url;
    } catch (error) {
      log.warn(`Could not fetch streamer avatars, sending alerts without them: ${describeError(error)}`);
    }
  }

  // Space out Discord calls so the webhook is not rate limited.
  let discordCalls = 0;
  const pace = async () => {
    if (discordCalls++ > 0) await sleep(messageDelayMs);
  };
  let failed = false;
  const counts = { alerted: 0, resumed: 0, ended: 0 };

  for (const stream of toAlert) {
    await pace();
    log.log(`New broadcast found for ${stream.user_name}! Sending alert...`);
    const avatarUrl = avatars[stream.user_id];
    try {
      const messageId = await discord.send(buildLiveMessage(stream, { avatarUrl, roleId: config.roleId, now: t }));
      entries[stream.user_id] = newEntry(stream, { now: t, messageId, avatarUrl });
      save();
      counts.alerted++;
    } catch (error) {
      log.error(`Failed to alert for ${stream.user_name}; it will be retried next run. ${describeError(error)}`);
      failed = true;
      break;
    }
  }

  for (const stream of failed ? [] : toResume) {
    const known = entries[stream.user_id];
    const avatarUrl = avatars[stream.user_id] ?? known.avatarUrl;
    const updated = {
      ...known,
      streamId: stream.id,
      userName: stream.user_name,
      gameName: stream.game_name,
      title: stream.title,
      lastSeen: t,
      avatarUrl,
      ended: false,
    };
    if (known.messageId) {
      await pace();
      log.log(`${stream.user_name} is live again, updating the earlier alert...`);
      try {
        await discord.edit(known.messageId, buildLiveMessage(stream, { avatarUrl, roleId: config.roleId, now: t }));
      } catch (error) {
        if (error.status !== 404) {
          log.error(`Failed to update the alert for ${stream.user_name}. ${describeError(error)}`);
          failed = true;
          break;
        }
        // The alert was deleted in Discord: keep quiet rather than posting it again.
        updated.messageId = null;
      }
    }
    entries[stream.user_id] = updated;
    save();
    counts.resumed++;
  }

  let gone = Object.entries(entries).filter(([id, entry]) => !entry.ended && !liveIds.has(id));
  if (!failed && gone.length > 0) {
    // A streamer missing from the game list may only have switched game; check before marking them offline.
    const stillLive = new Map();
    try {
      for (const stream of await twitch.getStreamsByUser(gone.map(([id]) => id))) stillLive.set(stream.user_id, stream);
    } catch (error) {
      log.error(`Could not check which streams ended; will retry next run. ${describeError(error)}`);
      failed = true;
      gone = [];
    }

    for (const [id, entry] of gone) {
      if (stillLive.get(id)?.id === entry.streamId) {
        entry.lastSeen = t;
        continue;
      }
      if (entry.messageId) {
        await pace();
        log.log(`${entry.userName} went offline, updating the alert...`);
        try {
          await discord.edit(entry.messageId, buildEndedMessage(entry, { endedAt: entry.lastSeen }));
        } catch (error) {
          if (error.status !== 404) {
            log.error(`Failed to update the alert for ${entry.userName}. ${describeError(error)}`);
            failed = true;
            break;
          }
        }
      }
      entry.ended = true;
      save();
      counts.ended++;
    }
  }

  save();
  log.log(`Done: ${counts.alerted} new, ${counts.resumed} back live, ${counts.ended} ended.`);
  return { failed, counts };
}
