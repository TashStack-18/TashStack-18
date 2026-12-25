# Daily bot

Every day at **8:00 AM IST** this bot redraws the profile pictures with the latest contributions, adds a line to [log.md](log.md) and makes two commits: the log line under your name (so it counts on your graph), then the new pictures as `github-actions[bot]`.

| File | What it does |
|---|---|
| [bot.mjs](bot.mjs) | The bot itself |
| [profile.yml](../.github/workflows/profile.yml) | The timer that runs it every day |
| [log.md](log.md) | One line for every day it has run |

To run it right now: **Actions** tab → **Daily bot** → **Run workflow**.
