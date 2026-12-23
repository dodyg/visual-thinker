# Sharing a diagram online

File > **Share online…** (also in the command palette) publishes the board as the same standalone HTML viewer that
*Export diagram as HTML* writes, at a link. The server is the Worker in [`backend/`](../backend/README.md).

## What the person sees

1. First time: enter an email address, then the 8-digit code that arrives by mail. No account, no password. The app
   keeps a sign-in token (30 days) encrypted with Windows DPAPI in `%LOCALAPPDATA%\VisualThinker\share-token.bin`.
2. Pick what to share (the diagram viewer, or the presentation with its slides), how long the link lasts (1, 3, 7, 14 or 30 days) and who can open it (anyone with the link, or a password of
   6+ characters), then **Create link**. Copy the link.
3. The dialog lists the person's active links and can delete them. **Sign out** forgets the token (and revokes it
   on the server when reachable).

The shared page is a snapshot. Editing the board later does not change it until you press **Update** next to the
link in the list: that replaces the page with the current board (using whichever of *Diagram* / *Presentation* is
selected under *Share as*) and keeps the same link, expiry and password.

Presentation HTML, whether exported or shared, omits hidden items and their attached connectors from the page,
including the overview. Hiding a mind map removes the entire map, even if individual branch slides are enabled.
Hiding a branch removes its descendants too. Hiding the overview only skips that view. The diagram viewer
still shares the entire board. To refresh a previously shared snapshot, use **Update** on its link.

## Titles

Every new link needs a title. It names the link in your list, is the page's title and meta title, and heads the preview
card. **Update** keeps a link's title; type a new one first to rename it.

## Link previews

Slack, WhatsApp and the like show a card for a shared link: its title and a 1200×630 picture of the board. The app
draws the picture when you create or update a link, and the Worker serves it at `/s/<id>/thumb.jpg`. A
password-protected link shows no card, so the preview cannot reveal what the password hides. Links made before this
show a picture after you press **Update**.

## Presentation slides

Open **Present > Edit presentation slides** to capture the selected items or the current canvas view as a frame.
A frame records a fixed area of the board. Use **Update frame** after changing the selection or view.
Skipping a custom frame removes that camera view only. To keep content out of the presentation, hide the
individual item or map slides. Check the presentation before sharing.

Slide order, frames, notes, transitions and effects are saved in the local board. The notes button shows
notes on the current screen, including to anyone watching a screen share. Neither presentation HTML nor PDF
contains the notes. Slides with **Reveal in steps** advance through their items and mind-map topics with
the usual next and previous controls. **Spotlight** dims the area outside the focus. The transition setting
applies throughout the deck and respects reduced motion.

**File > Export presentation as PDF** writes one 16:9 page per visible slide, with all reveal steps complete.
PDF pages are static. Single-item pages crop to that item. Re-export after editing to update the file.

## Offline guarantee (spec section 12)

The app still makes **no** network request on its own: nothing at start-up, nothing in the background. The only
network code is the `VisualThinker.Share` project, and it runs only when the person presses a button in the Share
dialog (send code, verify, create, list, delete, sign out). Rules that keep this true:

- `BannedSymbols.txt` still bans `HttpClient` and friends in `Core`, `Desktop` and the other projects. Only
  `VisualThinker.Share` (and its tests) opt out, in their `.csproj`. The host reaches it through `IShareClient`.
- `getStatus` is local only (is an address configured, is a token saved); opening the dialog sends nothing.
- Only `https` addresses are accepted (`http` only for `localhost`), so a typo cannot leak a code or a board.
- The dialog says what is sent: the diagram and the email address.
- `scripts/network-check.ps1` should be run without touching Share; it must keep passing.

## Server address

`ShareEndpoint.DefaultUrl` (`src/VisualThinker.Share/ShareEndpoint.cs`) is the deployed Worker. The environment
variable `VISUALTHINKER_SHARE_URL` overrides it, for example `http://localhost:8787` against `npx wrangler dev`. If the
address is empty or not https (http only for localhost), the dialog says sharing is not set up.

The list of links comes from an index that can lag by up to a minute, so the dialog merges in the links made or
deleted in the current session.

## Where things are

| Piece | File |
| --- | --- |
| Dialog | `frontend/src/features/share/ShareDialog.tsx` |
| Page HTML (shared with the exports) | `buildBoardViewerHtml` in `features/export/exportViewerHtml.ts`, `buildBoardPresentationHtml` in `features/presentation/exportHtml.ts` |
| RPC service `share` | `src/VisualThinker.Desktop/Rpc/ShareService.cs` |
| HTTP client, token store, address check | `src/VisualThinker.Share/` |
| Tests | `ShareDialog.test.tsx`, `tests/VisualThinker.Share.Tests`, `tests/VisualThinker.Desktop.Tests/ShareServiceTests.cs` |
