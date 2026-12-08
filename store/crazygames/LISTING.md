# CrazyGames submission sheet: Word Petals: Swipe & Spell

## Upload
- Build: `dist/crazygames/word-petals/` (drag the folder's 5 files into the upload area) or `dist/crazygames/word-petals.zip`.
  Rebuild with `./tools/build.sh`. This build loads the CrazyGames SDK v3 and contains no YouTube code tags.
- **Progress Save:** choose **"Yes, using the Data Module from the CrazyGames SDK"**. The game saves through `SDK.data`
  and falls back to localStorage if that option is off, but then progress isn't backed up to accounts.
- **Orientation / devices:** desktop + mobile + tablet, both landscape and portrait (the layout adapts).
- **Multiplayer:** no. **Chat:** no. **Accounts:** not used.

## Title
Word Petals: Swipe & Spell

## Category
Word (Puzzle > Word). If the dropdown has no "Word", choose Puzzle.

## Tags (max 5, from https://www.crazygames.com/tags)
Connect, Train your brain, Daily, Brain, Relaxing
(Backups: Educational, Cozy. "Crossword" and "Word" are not tags; Word is the category.)

## Description
Word Petals: Swipe & Spell is a relaxing crossword word puzzle where you connect letters to spell words. Swipe across the letters in the wheel, and every correct word drops into the crossword grid. Fill the whole grid to clear the level and make the next garden bloom.

### How to Play
Drag across the letters in the circle to build a word, then let go. Words that belong in the crossword fill in automatically. Extra words that aren't in the grid count as bonus words and fill your bonus jar with coins. Stuck? Shuffle the letters to see new patterns, or spend coins on a power-up.

### Features
- 250 levels across 25 garden chapters, from quick 3-letter warm-ups to tricky 7-letter puzzles
- A new Daily Puzzle every day, with streak rewards that grow for 7 days
- Bonus words, coins and three power-ups: Hint, Reveal Word and Spotlight
- No timers and no pressure: play at your own pace
- A gentle brain workout that builds spelling and vocabulary
- Colourful scenes that change with every chapter
- Plays on desktop and mobile, in portrait or landscape

### Tips
Start with the short 3-letter words: they reveal letters inside the longer ones. Try adding S, D or E to words you've already found. Save your power-ups for the longest word in the grid.

## Controls
- Drag the left mouse button across the letters to make a word, then release
- Touch: swipe across the letters with your finger
- Keyboard: type the letters, Enter to submit, Backspace to delete, Space to shuffle

## Which tools did you use?
Plain HTML5, JavaScript and CSS (no game engine). Built with Claude Code (AI coding assistant). Levels generated with a custom Python script from open word-frequency lists. Art drawn in code, sound synthesised with Web Audio. Covers and preview videos rendered from the game with Playwright and ffmpeg.

## Store links / marketing creatives URL
Leave empty (not on app stores).

## Orientation and fullscreen
Mobile orientation: BOTH. Tick "The game works well in fullscreen" (tested at 1920x1080; the interface scales up).

## Assets in this folder
- cover-landscape-1920x1080.png: 16:9 cover
- cover-portrait-800x1200.png: 2:3 cover
- cover-square-800x800.png: 1:1 cover
- preview-landscape-1920x1080.mp4: 1080p 16:9 preview (19 s, silent, starts on the cover)
- preview-portrait-1080x1620.mp4: 1080p 2:3 preview (19 s, silent, starts on the cover)
Regenerate with `node tools/make_media.mjs all`.
