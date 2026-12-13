# 🔴 Twitch Category Alert Bot for Discord

A lightweight, automated bot powered by GitHub Actions, Node.js, and an external cron trigger that monitors one or more Twitch categories/games and instantly sends rich Discord webhook notifications whenever a new stream goes live.

## 🚀 Features
* **Zero Maintenance Costs**: Runs for free on GitHub Actions in a **public** repository, plus a free external scheduler (see [Costs](#-costs)).
* **Customizable Intervals**: Bypasses GitHub's delayed cron queue using a web dispatch mechanism for precise, on-time alerts at any frequency you choose.
* **Human-Friendly Category Tracking**: Monitors one or several games or categories simply by entering their official Twitch names (e.g., "League of Legends" or "Just Chatting").
* **Duplicate Prevention**: Each broadcast is announced once, even if it runs for days. A streamer whose connection drops and who comes back shortly after gets their earlier alert updated instead of a new one.
* **Live and Ended States**: When a stream ends, its alert is edited to show it is over and how long it lasted.
* **Rich Embeds**: Clean Discord cards with the stream title, streamer avatar, viewer count, a fresh preview image, and a direct stream link.
* **Filters and Role Pings**: Optionally ping a role, and only announce streams above a viewer count, in certain languages, with certain title keywords, or from (or excluding) specific streamers.
* **No Dependencies**: Uses Node's built-in `fetch`, so nothing is installed from npm.

## 🛠️ Setup Guide
1. **Fork or Clone** this repository.
2. Go to your repository **Settings > Secrets and variables > Actions** and add the following **Repository Secrets**:
   * `TWITCH_CLIENT_ID`: Your Twitch Developer Application Client ID.
   * `TWITCH_CLIENT_SECRET`: Your Twitch Developer Application Client Secret.
   * `DISCORD_WEBHOOK_URL`: Your Discord channel webhook URL.
3. On the **Variables** tab of the same page, add a **Repository Variable**:
   * `TWITCH_GAME_NAME`: The exact name of the Twitch category/game you want to monitor (e.g., "League of Legends"). To watch several, separate them with `;` (e.g., `League of Legends; Just Chatting`). A secret with the same name also works.
   * Optionally, any of the [settings below](#%EF%B8%8F-optional-settings).
4. Create a GitHub **Fine-grained Personal Access Token** (Settings > Developer settings > Personal access tokens > Fine-grained tokens):
   * **Repository access**: Only select repositories → this repository.
   * **Permissions**: Repository permissions → **Actions: Read and write**. Nothing else is needed.
5. Set up a free account on an external cron service (like [cron-job.org](https://cron-job.org)) to trigger your workflow at your preferred schedule by sending a **POST** request to the following API URL:

   `https://api.github.com/repos/YOUR_GITHUB_USERNAME/YOUR_REPOSITORY_NAME/actions/workflows/check-stream.yml/dispatches`

   *(Note: Remember to replace `YOUR_GITHUB_USERNAME` and `YOUR_REPOSITORY_NAME` with your actual GitHub details).*

   Include the following **Request Headers**:
   * `Authorization`: `Bearer YOUR_GITHUB_TOKEN`
   * `Accept`: `application/vnd.github+json`
   * `Content-Type`: `application/json`
   * `User-Agent`: `cron-job-request`

   And the **Request Body** (Raw JSON):
   ```json
   {
     "ref": "main"
   }
   ```

## ⚙️ Optional Settings
Add these as **Repository Variables**. Leave any of them out to keep the default.

| Variable | Default | What it does |
| --- | --- | --- |
| `DISCORD_ROLE_ID` | none | Pings this role in each new alert. In Discord, enable Developer Mode, then right-click the role and choose **Copy Role ID**. Pings are never sent otherwise, not even from `@everyone` in a stream title. |
| `MIN_VIEWERS` | `0` | Only announce streams with at least this many viewers. A stream that reaches it later is announced then. |
| `STREAM_LANGUAGES` | all | Comma-separated language codes, e.g. `en, es`. |
| `TITLE_KEYWORDS` | all | Comma-separated words; only streams whose title contains one of them are announced (not case-sensitive). |
| `ALLOWED_STREAMERS` | all | Comma-separated channel names (as in `twitch.tv/name`); only these are announced. |
| `BLOCKED_STREAMERS` | none | Comma-separated channel names that are never announced. |
| `RESTART_COOLDOWN_MINUTES` | `120` | A streamer who goes live again within this time after their last stream gets their earlier alert updated instead of a new one. |
| `FRESH_START_MAX_AGE_MINUTES` | `60` | When there is no history (first run, or it was lost), streams that have been live longer than this are recorded without an alert. Keep it above your check interval. |

## 💸 Costs
GitHub bills every Actions run as at least one full minute.
* **Public repository**: Actions minutes are free, so any interval works.
* **Private repository**: the free plan includes 2,000 minutes a month. Running every 5 minutes uses about 8,600, so choose an interval of 30 minutes or more (about 1,440 runs a month) or make the repository public.

## ℹ️ How it works and limits
* Only one check runs at a time; a trigger that arrives while a check is still running waits for it to finish, so no alert is sent twice.
* If a run fails (Twitch or Discord error, missing secret), the workflow run is marked as **failed** so you can see it in the Actions tab. Anything not sent is retried on the next run.
* The notification history lives in the GitHub Actions cache, and GitHub deletes caches unused for 7 days. If that happens, `FRESH_START_MAX_AGE_MINUTES` keeps the bot from re-announcing streams that were already live.
* A streamer who switches to a game you don't watch is not marked as offline until their stream actually ends.
* Streamers are forgotten 24 hours after they were last seen live.
* Up to 1,000 live streams are checked per run.

## 🧪 Development
Requires Node.js 22 or newer. Run the tests with:
```
npm test
```
Tests also run on every push and pull request. Dependabot opens weekly pull requests to update the GitHub Actions used by the workflows.
