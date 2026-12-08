# Word Petals: Swipe & Spell — word-connect puzzle for YouTube Playables

An original word-connect game: swipe letters on a wheel to fill a crossword grid.
250 levels across 25 garden-themed chapters, with hints, shuffle, bonus words and coins,
plus a **daily puzzle** (365-puzzle pool keyed to the player's local date) with a 7-day **streak reward** cycle (20/25/30/40/50/60/100 coins; missing a day resets the streak).

## Layout
- `game/`  — the shippable bundle (index.html, style.css, game.js, levels.js, daily.js). No build step, no external assets.
- `tools/gen_levels.py` — generates `game/levels.js` and `game/daily.js` (needs `pip install wordfreq english-words`). Output is deterministic. **Use `--daily-only` to rebuild only the daily pool**: regenerating `levels.js` after launch would change levels players have already played. Word filters/blocklists live at the top.
- `tools/build.sh` — builds `dist/youtube/word-petals.zip` (YouTube Playables) and `dist/crazygames/word-petals/` + `.zip` (CrazyGames). Same game code; only the SDK `<script>` tag differs. Checks file names, sizes, external URLs.
- `tools/make_media.mjs` — renders the CrazyGames covers and preview videos from the real game into `store/crazygames/`.
- `tools/qa_cg.mjs` — tests the CrazyGames build against the real SDK in local mode (loading/gameplay events, Data Module save, midgame + rewarded ads).
- `tools/qa.mjs` — Playwright smoke test (4 aspect ratios, drag input, save/reload, hints, last-level completion).
- `tools/qa_daily.mjs` — daily puzzle + streak test with a faked clock (old saves, partial progress, streak continue/reset, rewards).

## Deploying the public site (GitHub Pages)
    git push origin main && git subtree push --prefix game origin gh-pages

## Run locally
    cd game && python3 -m http.server 8000   # open http://localhost:8000
Outside Playables the SDK is inert and progress goes to localStorage.

## Playables SDK integration (certification checklist)
| Requirement | Where |
|---|---|
| SDK `<script src="https://www.youtube.com/game_api/v1">` before game code | index.html |
| `firstFrameReady()` during the loading screen, `gameReady()` once the home screen is interactive | `boot()` |
| `loadData()` awaited before any `saveData()`, no other storage in Playables, old/corrupt saves tolerated | `loadRaw` / `persist` / `sanitize` |
| Save at progress points (each word, hint, level complete, on pause), save is under 1 KB | `saveCur`, `finishLevel`, `onPause` |
| Audio follows `isAudioEnabled()` and `onAudioEnabledChange`, with no in-game mute button | `setAudioEnabled` |
| `onPause`/`onResume` stop the render loop, audio and input; no Page Visibility API | `onPause`/`onResume` |
| `sendScore` = levels completed, matching `best` in the save | `sendScore` |
| Responsive 9:16 to 21:9 without orientation lock; touch, mouse and keyboard input; Esc closes dialogs without `preventDefault` | CSS + `layout()` + keydown |
| No external requests, links, ads, IAP or personal data | — |
| Ending screen ("Garden complete") after the last level | `finishLevel` |
| Bundle: 4 files, about 120 KB unzipped (limits: 30 MiB initial, 250 MiB total) | `tools/build.sh` |

## Publishing to YouTube Playables (requires your account)
1. Apply for access to the Playables program (YouTube Playables partner/interest form); you need a Google account and a YouTube channel.
2. Before submitting, run the game in the **Playables Test Suite**: https://developers.google.com/youtube/gaming/playables/test_suite
   (follow the test-suite guide to apply its Content-Security-Policy override locally).
3. Run `./tools/build.sh` and upload `dist/youtube/word-petals.zip` in the **YouTube Playables Developer Portal**, then fill in the metadata (title, description, icons, screenshots, age rating).
4. Your Partner Manager handles certification review and release.

## CrazyGames
The game auto-detects the platform (`initPlatform` in game.js): YouTube Playables, CrazyGames (SDK v3), or the plain web.
On CrazyGames it uses:
| SDK feature | Use |
|---|---|
| `init`, `loadingStart`/`loadingStop` | Boot; anything outside the `crazygames`/`local` environments falls back to plain web |
| `gameplayStart`/`gameplayStop` | Start of a puzzle / level end, home screen, ads, out-of-coins dialog |
| `data` module | Save (same JSON as YouTube; falls back to localStorage if the portal option is off) |
| `settings.muteAudio` + listener | All sound off when muted |
| `ad.requestAd('midgame')` | When pressing **Next** after a level, from level 3 on; the SDK enforces its 3-minute cooldown. Skipped right after a rewarded video |
| `ad.requestAd('rewarded')` | Opt-in only: "Double coins" on the level-complete card; "Watch video" to use a power-up free when out of coins ("No thanks" has the same size and style); "Free coins +50" on the home screen every 4 hours. Reward only on `adFinished`; buttons disappear when ads are unavailable (Basic Launch, adblock) |
| `ad.hasAdblock` | Hides rewarded offers for adblock users (no penalty) |
| `happytime` | Chapter complete, all levels complete, every 7-day streak |
| `reportGameCompletedPercentage` | Main-level progress |
Ads pause the game, block input and mute sound from request until the ad finishes. In Basic Launch ads are off (`adsDisabled`) and the game just continues.
Submission sheet (texts, settings, assets): `store/crazygames/LISTING.md`.

## Credits and rights
All code, art (drawn in code) and sound (synthesised with Web Audio) are original to this project; there are no third-party assets.
Level words were selected with the help of [wordfreq](https://github.com/rspeer/wordfreq) frequency data (CC BY-SA 4.0) and the
[english-words](https://pypi.org/project/english-words/) lists (MIT) at build time; neither is shipped with the game.
`tools/qa_full.mjs` plays every level and daily puzzle to completion and checks load time.

## Economy (game.js: PRICES, levelReward, bonusReward, FREE_COINS)
| | Rewarded ads available (CrazyGames Full Launch) | No ads (Basic Launch, adblock, YouTube, web) |
|---|---|---|
| Hint (1 letter) / Reveal word / Spotlight | 75 / 150 / 200 | 25 / 60 / 80 |
| Level reward | 3 + words/3 (about 3-6) | 5 + words (about 8-16) |
| Bonus jar (10 words) | 20 | 25 |
| Start coins | 150 | 150 |
| Daily streak | 20, 25, 30, 40, 50, 60, 100 | same |
| Free coins video (home, every 4 h) | +50 | not offered |
