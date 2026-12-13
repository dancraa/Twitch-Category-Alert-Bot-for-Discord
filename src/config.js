const REQUIRED = ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'DISCORD_WEBHOOK_URL', 'TWITCH_GAME_NAME'];

function list(value, separator = ',') {
  return (value ?? '')
    .split(separator)
    .map(item => item.trim())
    .filter(Boolean);
}

function lowerList(value) {
  return list(value).map(item => item.toLowerCase());
}

function number(env, name, defaultValue) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a number of 0 or more, got "${raw}"`);
  }
  return value;
}

export function loadConfig(env = process.env) {
  const missing = REQUIRED.filter(name => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  // Game names are separated by ";" or new lines, because some names contain commas
  // (for example "Warhammer 40,000: Dawn of War").
  const gameNames = list(env.TWITCH_GAME_NAME, /[;\n]/);
  if (gameNames.length === 0) {
    throw new Error('TWITCH_GAME_NAME does not contain any game name');
  }

  const roleId = env.DISCORD_ROLE_ID?.trim() || null;
  if (roleId && !/^\d+$/.test(roleId)) {
    throw new Error(`DISCORD_ROLE_ID must be a numeric role ID, got "${roleId}"`);
  }

  return {
    clientId: env.TWITCH_CLIENT_ID.trim(),
    clientSecret: env.TWITCH_CLIENT_SECRET.trim(),
    webhookUrl: env.DISCORD_WEBHOOK_URL.trim(),
    gameNames,
    roleId,
    filters: {
      minViewers: number(env, 'MIN_VIEWERS', 0),
      languages: lowerList(env.STREAM_LANGUAGES),
      titleKeywords: lowerList(env.TITLE_KEYWORDS),
      allowedStreamers: lowerList(env.ALLOWED_STREAMERS),
      blockedStreamers: lowerList(env.BLOCKED_STREAMERS),
    },
    restartCooldownMinutes: number(env, 'RESTART_COOLDOWN_MINUTES', 120),
    freshStartMaxAgeMinutes: number(env, 'FRESH_START_MAX_AGE_MINUTES', 60),
    cacheFile: env.CACHE_FILE?.trim() || 'notified.json',
  };
}
