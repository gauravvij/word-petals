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

## Short description
Swipe letters to spell words and fill the crossword. A calm, colourful word puzzle with 250 levels and a new daily puzzle every day.

## Description
Word Petals is a relaxing word-connect puzzle. Swipe across the letters in the wheel to spell words, and every word you find fills in the crossword grid. Complete the grid to bloom the next level!

- 250 hand-tuned levels across 25 garden chapters, from easy 3-letter warm-ups to tricky 7-letter puzzles
- A brand-new Daily Puzzle every day, with streak rewards that grow for 7 days
- Find extra bonus words to fill the bonus jar and earn coins
- Stuck? Shuffle the letters or use a power-up: Hint (one letter), Reveal Word, or Spotlight (a letter in every word)
- Beautiful hand-drawn scenes that change with every chapter
- No timers, no pressure: play at your own pace

## Controls
- Mouse / touch: press on a letter and drag across the others to spell a word, then release.
- Keyboard: type letters, Enter to submit, Backspace to delete, Space to shuffle.
- Buttons: Shuffle (top-left of the wheel), Bonus words (bottom-left), power-ups on the right: Spotlight, Reveal Word, Hint.

## Tags / category
Word, Puzzle, Crossword, Casual, Relaxing, Brain, Daily, Spelling, Vocabulary, Mobile

## Assets in this folder
- cover-landscape-1920x1080.png: 16:9 cover
- cover-portrait-800x1200.png: 2:3 cover
- cover-square-800x800.png: 1:1 cover
- preview-landscape-1920x1080.mp4: 1080p 16:9 preview (19 s, silent, starts on the cover)
- preview-portrait-1080x1620.mp4: 1080p 2:3 preview (19 s, silent, starts on the cover)
Regenerate with `node tools/make_media.mjs all`.
