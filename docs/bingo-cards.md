# Bingo card printing (`/bingo/create`) and serial check (`/bingo/verify`)

An admin tool that designs, numbers and prints bingo cards, and an open page that checks whether a printed card is genuine. The game itself (the draw page) is described in [bingo-page.md](bingo-page.md).

## Using the wizard

Open `https://eleazmead.com/bingo/create` (or use the **Bingo cards** button on `/admin`). It asks for the same admin password as `/admin`: signing in at either place covers both for 8 hours.

1. **Cards**: how many unique cards (1 to 300). Drag the free slot to any square, or click a square. The free slot text is editable.
2. **Design**: five templates (Classic Lace, Editorial, Blush Wash, Monogram Frame, Noir), four colour presets, and three colours you can set with the picker or by typing a hex value (text and lines, card background, accent). Edit the header and footer text. The header also has a font (template default, Cormorant Garamond, Playfair Display, Cinzel, Jost, Montserrat, Dancing Script or Great Vibes), a weight (only those the font has) and a size from 60% to 160%, never larger than fits on one line. The hint under the slider gives the printed point size. Choose what each square shows (number and word, number only, word only). Optionally upload a monogram (placed in a corner of your choice) and a faint background image. JPG, PNG or WebP only, up to 8 MB. SVG is refused on purpose.
3. **Paper**: paper size (A3, A4, A5, B5, Letter, Legal, Tabloid), orientation, cards per sheet, page margin, space between cards and cut guides. The layout is chosen for you: it tries every grid that holds that many cards and keeps the one with the biggest number squares. A warning shows when squares drop under 11 mm.
4. **Print**: **Generate** asks the backend for signed serial numbers, then **Print** opens the browser print dialog and **Save as PDF** makes a ready-to-print file (150, 250 or 300 dpi). The preview shows the first 6 sheets; print and PDF include all of them.

In the print dialog choose the same paper size, margins **None** and scale **100%**, otherwise the cut guides move.

### Cut guides

Cards sit in a grid with a gap (default 6 mm). A dashed guide runs through the middle of every gap and half a gap outside the outer cards, running a few millimetres into the margin. A cut along a guide is always at least half the gap (3 mm by default) away from every card border, and no guide ever crosses a card. The page margin is raised automatically if it is too small for the outer guides.

## Serial numbers

Layout: `EM` + batch (4) + free slot (1) + card number (4) + signature (8), 19 characters of Crockford base32. Printed as `EM-7K3Q-C0042-9F2D-8H3K` in the lower left of the card, under the footer text, with a QR code in the lower right.

- The **card's numbers come from the serial** (batch, free slot and card number seed a public shuffle, see `gridFromSerial`). Anyone can redraw a card from its serial, so a printed card can be compared with the real one.
- The **signature** is the first 40 bits of `HMAC-SHA256(secret, batch + free + number)`. The secret exists only in the Apps Script project's Script Properties (`BINGO_SERIAL_SECRET`, created automatically on first use). The website never holds it, so it cannot mint a serial that verifies, and neither can someone reading the website's code.
- **Issuing** needs an admin session token (HMAC of an expiry, keyed by a secret and the current password hash), returned by `verifyAdmin` and sent by the wizard. Changing the admin password invalidates it.
- **Verifying** (`/bingo/verify/{serial}`) is open to anyone: it asks the backend whether the signature is right and shows the card the serial belongs to as a plain wireframe (the `wire` template): the same numbers, words, free square and footer, but not the printed colours or fonts. A note above the card says so. `/bingo/verify/test` shows a sample card without asking the backend (badge: Sample card), and the wizard's **Test card** button opens it in a new tab, so Play can be tried without issuing anything. A **Play** button above the card opens a virtual game: tap a number to stamp it (only the latest stamp can be taken back, by Undo or by tapping it again), choose a shape and ink from preset sets, Undo, or Reset. Stamps are saved on that device for that card and survive a reload; the preview then shows them and the button reads Continue playing; Reset asks for a slide to confirm; on a full slide a shiny steel comb shreds the marked card from the bottom up, the strips fall away, and a clean copy of the same card drops in from the top. A serial reveals nothing but its own card.
- Batch codes are remembered (`BINGO_BATCHES`) so two batches never share one.

A GitHub Actions secret was considered and rejected: anything injected into the built website can be read from it, so the signature could be forged. Keeping the secret in the backend, which already checks the admin password, needs no database and no extra service.

### What it does and does not protect

- A forged or altered serial fails verification. A card printed with a valid serial but different numbers is caught by comparing it with the card the verify page shows.
- A photocopy of a genuine card carries a genuine serial. Verification cannot tell two copies apart, so treat a serial as claimable once at the event.
- `/bingo/create` is hidden behind a login in the browser only. The real protection is that issuing serials needs the signed token.
- The backend can be asked to verify unlimited times, but guessing a 40-bit signature at Apps Script's daily quota is not practical.

### Deploying the backend

Copy [scripts/google-apps-script.js](../scripts/google-apps-script.js) into the Apps Script editor and deploy a **new version**. Do this before generating cards. **Never delete or change `BINGO_SERIAL_SECRET` after printing:** every serial stops verifying. If it is lost, reprint.

## QR code

The code is optional: untick "Add a QR code to each card" on the Design step and the footer goes back to centred text with the serial in the lower right.

Each card's QR code opens the verify page for its serial. It holds a short uppercase link, `HTTPS://ELEAZMEAD.COM/V/<serial without EM>`, so it fits the smallest practical code (25 modules). The routes `/V/:serial` and `/v/:serial` serve it. The link always uses the site address from the app config, so codes work only once the site is deployed.

On the Design step you pick one of six styles (Classic, Pearls, Flow, Ribbon, Diamond, Hearts; Ribbon by default) and three colours: code, corner eyes and background. The colours follow the card until you change them, and "Match card colours" puts them back. Dark cards get a light tile, because many phones cannot read a light code on a dark one. The wizard warns when the colours or the printed size (under 9 mm) may not scan.

The code sits in the space already under the grid (about 10.7 mm at 4 cards per A4 sheet), so the squares do not shrink.

## Files

| Path                                   | Purpose                                                                |
| -------------------------------------- | ---------------------------------------------------------------------- |
| `src/app/bingo/cards/serial/`          | serial format, parsing, and the card drawn from a serial               |
| `src/app/bingo/cards/layout/`          | paper sizes, the sheet planner and the cut guides                      |
| `src/app/bingo/cards/design/`          | templates, palettes, card metrics (shared by the planner and the card) |
| `src/app/bingo/cards/components/`      | the card and the sheet, drawn in millimetres                           |
| `src/app/bingo/cards/create/`          | the password gate and the wizard                                       |
| `src/app/bingo/cards/verify/`          | the open verify page                                                   |
| `src/app/shared/admin-auth.service.ts` | the one admin login, shared with `/admin`                              |

## Before the event

- Print one sheet at 100% and scan the codes with an iPhone and an Android phone, in dim light, using your chosen style.

- [ ] Redeploy the Apps Script, then generate a small test batch and open its verify link.
- [ ] Print one sheet on the real paper at 100% and check that the cut guides sit in the gaps.
- [ ] Check a printed serial on `/bingo/verify` from a phone.
- [ ] Do not regenerate after printing: each generation is a new batch with new cards.
