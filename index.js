import { loadConfig } from './src/config.js';
import { createTwitch } from './src/twitch.js';
import { createDiscord } from './src/discord.js';
import { runBot } from './src/bot.js';
import { describeError } from './src/http.js';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const config = loadConfig(process.env);
  const twitch = createTwitch({ clientId: config.clientId, clientSecret: config.clientSecret });
  const discord = createDiscord({ webhookUrl: config.webhookUrl, sleep });
  const { failed } = await runBot({ config, twitch, discord, sleep });
  // A failed run shows up as failed in GitHub Actions; anything missed is retried next run.
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(describeError(error));
  process.exitCode = 1;
});
