# Wedding Bingo page (`/bingo`)

A single-operator draw page for the reception game. It runs entirely in the browser: no server, no API, and everything is saved in `localStorage`. It is not linked from the public site. Open `https://eleazmead.com/bingo` directly.

## Editing words and defaults

Everything about the game content is in one file: `src/app/bingo/config/bingo.config.json`.

| Key        | What it controls                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `event`    | Title and date shown at the top                                                                    |
| `columns`  | The five column letters, number ranges and chapter themes (used by Story Path)                     |
| `words`    | All 75 words. `clue` is optional text shown under the word on the enlarged card (blank means none) |
| `defaults` | Layout, pattern, auto delay, reveal time, recent rows and sound for a new browser                  |

Rules: exactly 75 words, each number 1 to 75 once, words of 1 to 40 characters with no leading or trailing spaces, exactly five columns covering 1 to 75 with no gaps or overlaps. Allowed defaults:

- `layout`: `tote`, `rows`, `mystery`, `story`, `balls`
- `pattern`: `heart`, `line`, `corners`, `x`, `plus`, `frame`, `stamp`, `diamond`, `t`, `blackout`
- `autoDelaySec`: whole number 3 to 60
- `revealSec` (how long the drawn card stays enlarged): `1`, `1.5`, `2`, `3`, `4`, `5` or `8`. "Manual" is chosen live from the stopwatch menu, not in this file
- `recentCount`: `5`, `10`, `20` or `75` (all)
- `soundOn`: `true` or `false`

Check an edit before pushing:

```bash
npm run validate:bingo
```

CI runs the same check before every build, so an invalid file cannot be deployed. If one still reaches the browser, `/bingo` lists every problem and starts no game. Only the words are looked up when the page renders, so changing a word also changes how earlier draws display. No data migration is needed.

Defaults only apply to a browser with no saved game, or after a reset with "Also reset settings to defaults" ticked.

### Changing words on the day without a redeploy

Settings > Words > "Load words config (JSON)" takes a file in the same shape. It is validated, previewed, and saved in this browser. It replaces the bundled words until you press "Reset to bundled words". A "Custom words" badge shows in Settings while it is active.

## Using the page

Hover over (or keyboard-focus) any control in the bottom bar for a short explanation and its shortcut. The text lives under `bingo.tips` in the i18n files.

| Key     | Action                                               |
| ------- | ---------------------------------------------------- |
| `Space` | Draw (also `Enter`); releases a card that is waiting |
| `A`     | Start or pause auto draw                             |
| `U`     | Undo last draw                                       |
| `F`     | Fullscreen                                           |
| `L`     | Next layout                                          |
| `P`     | Next pattern                                         |
| `?`     | Shortcut help                                        |

- Auto draw counts its delay from the end of one reveal to the start of the next. It pauses on a manual draw, undo, reset, Settings, completion, or an update from another tab. It is always paused after a refresh, and the countdown waits while the tab is hidden.
- "Auto-hide controls" (the screen icon, and automatic in fullscreen) hides the bottom bar after 4 seconds without pointer or keyboard activity, and the board grows into its space.
- **Reveal time** (stopwatch menu): 1, 1.5, 2, 3, 4, 5 or 8 seconds, or **Manual**. With Manual, a hand-drawn number stays enlarged until you press Space (or Enter, or the Continue button); the next Space draws again. Auto draw cannot wait for a key, so while Manual is selected it holds each card for 2 seconds.
- **Show a drawn word again:** click a drawn tile on the board (or press Enter on it) or an entry in "Recently drawn". The card comes back, waits for Space, then flies back to its tile. Nothing is drawn or saved, auto draw is paused while it is open, and undrawn tiles do nothing.
- The enlarged draw has a thin gold bar along its top that drains until the card dismisses itself.
- Patterns are visual guidance only. The page does not check cards.

### Scripted order

Settings > Advanced > Scripted order. Paste or load 1 to 75 different numbers (spaces, commas or new lines), then press Apply. Draws follow that order, skipping numbers already out, then continue at random. Nothing on the main screen shows that it is on. "Use random order" turns it off.

## Saved data

All keys start with `eleazmead.bingo.v1.`:

| Key                   | Content                                                       |
| --------------------- | ------------------------------------------------------------- |
| `state`               | Draws and settings (one JSON document, schema version 1)      |
| `state.bak`           | The previous good copy                                        |
| `config`              | Words override, only while one is active                      |
| `tab`                 | Heartbeat of the tab that is running auto draw                |
| `corrupt.<timestamp>` | The last unreadable saved text, kept so history is never lost |

- If `state` cannot be read, the backup is used. If both are bad, a new game starts and a banner offers the unreadable data as a download.
- Data written by a newer schema version is never overwritten.
- If the browser blocks or fills storage, the game continues in memory, a banner says progress is not being saved, and "Download backup" saves it to a file.
- Only one tab should run the game. While another tab is auto drawing, Draw is disabled until you press "Take control".

Add a schema change as a step in `MIGRATIONS` (`src/app/bingo/services/bingo-state.validation.ts`) and raise `SCHEMA_VERSION`.

### Resetting

- **New game:** the reset button, then type `RESET`. Settings are kept unless you tick the box.
- **Everything:** Settings > Data > "Clear all bingo data". This removes only this page's keys.
- **Move to another laptop:** Settings > "Download backup", then "Restore from backup" on the other one.

## Pre-event QA checklist

- [ ] `npm run validate:bingo` passes with the final words.
- [ ] Open `https://eleazmead.com/bingo` on the event laptop and refresh it: no error page.
- [ ] Draw a few numbers, hard refresh: board, recent list, layout, pattern and settings return, auto draw is paused.
- [ ] Offline: load the page, turn Wi-Fi off, then draw, switch all five layouts and open Settings. Do not refresh while offline, because the page is not cached for offline reloads.
- [ ] Projector: check drawn and undrawn tiles from the back of the room, in all layouts you plan to use.
- [ ] Reveal: the card shows large, then flies into the right tile. Try Manual: Space shows, Space dismisses, Space draws again. Click a drawn tile and a recent entry to bring a card back.
- [ ] Sound, if wanted: turn it on and draw once to confirm the venue speakers play it.
- [ ] Full 75-draw test on auto, ending on "All 75 numbers drawn".
- [ ] Clear all bingo data (or reset) after testing, and remove any scripted order.
- [ ] Disable laptop sleep and notifications.
