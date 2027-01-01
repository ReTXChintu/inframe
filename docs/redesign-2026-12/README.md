# InFrame redesign (December 2026)

InFrame is being rebuilt to feel like opening an envelope of prints: photos first, big and warm, with something new to look at each time. This file records what was approved, what is built, and what is still to come. `SPEC.md` beside it is the full brief; where the two disagree about what exists today, this file wins.

## What was approved

The owner approved an interactive prototype of the phone app and the web app on 31 December 2026. Its source is in `prototype/` (one `.dc.html` file per board; the phone app's screens are in `prototype/src/phone/`). Every name, picture and figure in it is an example, and none of it is in the app.

Decisions taken with the prototype:

- **Name:** InFrame stays.
- **Logo:** option B, "The print": a tilted instant print with a round, smiling face in its window.
- **Looks:** three, chosen on the Me tab and remembered on the phone. **Pop** is the default.
- **Tabs:** Events, You, Add photos (in the middle), People, Me.
- **The photo viewer is near black in every look.**
- **Favourites stay private**, and nobody else on a photo is ever named.

## The three looks

Defined in `apps/mobile/lib/theme.dart` as `DsColors.pop`, `.night` and `.clean`, offered through `DsLook`. The names are the design's CSS custom properties.

| Token | Pop | Night | Clean | Used for |
|---|---|---|---|---|
| `bg` | `#FFF6F7` | `#110D0F` | `#FFFFFF` | Page |
| `card` | `#FFFFFF` | `#1C1618` | `#FFFFFF` | Cards, sheets |
| `soft` | `#FFE6EB` | `#2A2124` | `#F5F3F4` | Quiet fills, empty tiles |
| `line` | `#F5CFD8` | `#3D3034` | `#E5E0E2` | Hairlines |
| `ink` / `sub` | `#26090F` / `#6E4650` | `#FBF1F3` / `#C9B3B9` | `#141113` / `#5F585B` | Text, quieter text |
| `p` / `pt` | `#FF5C86` / `#26090F` | `#FF8FAB` / `#22070E` | `#C2185B` / `#FFFFFF` | The app's colour as a fill, and text on it |
| `pk` | `#B80F45` | `#FF9DB5` | `#B0124F` | The app's colour as text |
| `a` / `at` | `#A9E4FF` / `#062A3C` | `#7FD3F7` / `#06202D` | `#D9F1FD` / `#0B3A52` | Sky: "you're in it", chosen, new |
| `hero` / `ht` | `#FF5C86` / `#26090F` | `#2C1820` / `#FBF1F3` | `#C2185B` / `#FFFFFF` | The big poster cards |
| `good` / `bad` | `#0B7A4B` / `#B3261E` | `#5ED9A0` / `#FF8A80` | `#0B7A4B` / `#B3261E` | Done, problems |
| Heading face | Baloo 2 | Sora | Plus Jakarta Sans | |
| Card corner | 22 | 18 | 16 | |

Rules that hold in every look:

- The body face is Plus Jakarta Sans. All three fonts are files in the app (SIL Open Font License), never downloaded.
- `p` is a fill and never a text colour: pink text is `pk`.
- Pages are full width with 16 px at the sides. Only dialogs, toasts and short empty messages are centred.
- With the phone's reduced-motion setting on, prints don't drop, pictures don't develop, and the recap doesn't turn its own pages.
- A password or secret field has an eye button, "Show password" / "Hide password".

## Logo

Drawn on a 48 grid by `LogoPainter` in `apps/mobile/lib/widgets/ds/art.dart`:

- plate 48 × 48, corner 14;
- the print, turned 8° anticlockwise about the middle: white, 24 × 30 at (12, 9), corner 4;
- its window: 18 × 18 at (15, 12), corner 2.5;
- the face: a circle of 6.6 at (24, 21); the smile `M20.9 22.2q3.1 3.1 6.2 0`, stroke 1.9; eyes of 1.1 at (21.9, 19.2) and (26.1, 19.2), both in the window's colour.

In the app it wears the look's `p`, `a` and `at`. The app icon is fixed in Pop's: plate `#FF5C86`, window `#A9E4FF`, face `#062A3C`. To redraw the launcher icons (including Android's adaptive and one-colour ones):

```
cd apps/mobile
flutter test tool/icons_test.dart
dart run flutter_launcher_icons
```

## Build stages

1. **The look (built, on the `redesign` branch).** Three looks, fonts, logo and app icon, shared widgets in `apps/mobile/lib/widgets/ds/`, the bottom bar with the raised Add button.
2. **Server additions (built, on the `redesign` branch).** Nothing that existed was taken away, so older apps and today's website keep working. Migration `009_moments.sql` runs by itself when the new server starts.
   - The event as chapters (`/api/events/:id/story`): by day or by album, with totals, who added how many, and what's new.
   - New since your last visit, on the events list and in an event.
   - The recap (`/api/events/:id/recap`), from the day after an event ends, for events with dates and enough photos.
   - You across events (`/api/me/found`) and one year ago (`/api/me/memories`).
   - Notifications: "You're in N new photos", someone in your family, starts today, recap, one year ago, favourite of the day, storage nearly full. Twelve kinds can be switched, in four voices, with quiet hours on the person's own clock (`/api/me/notifications`). Photo news is now gathered for up to an hour, so one evening isn't thirty messages.
   - An event can be made before choosing where its photos are kept, and Drive can be connected from the phone.
3. **The phone app (built, on the `redesign` branch).** Every screen in `apps/mobile/lib/screens/`. The five moments:
   - **Found you**: after a selfie, your photos develop one after another into a loose pile while the count goes up (`selfie_flow.dart`).
   - **The event as a story**: day chapters with a dock to jump between them (`event_screen.dart`).
   - **Opening a photo**: it grows out of its tile and shrinks back into it, with a filmstrip under it and a burst for a favourite (`widgets/viewer.dart`).
   - **The contact sheet**: files going up are frames on a strip of film that develop as they arrive (`upload_progress.dart`).
   - **The recap**: six cards after the event (`recap.dart`).
4. **The web app (built, on the `redesign` branch).** Every page in `apps/web/src/pages/`, on the additions above, at desktop and phone widths.
   - The looks are CSS values on `data-look` in `src/index.css`, kept per browser by `src/lib/look.ts`; the fonts come with the site.
   - Photos lie in full rows with nothing cropped out of shape (`lib/rows.ts`, `components/Photos.tsx`). The viewer grows out of its tile and has a filmstrip, details and arrow keys (`Viewer.tsx`).
   - An event reads as days or albums with what's new and who added it (`pages/Event.tsx`, `components/event/`), and its recap is at `/events/:id/recap`.
   - Me holds the looks, the notification switches with a preview, storage accounts and the Android app (`pages/Settings.tsx`).

## Where the app differs from the prototype

- **No place names.** The prototype calls days "Palolem" and "Vagator". Nothing in the app knows a place, so days are called by date, and an event sorted into albums reads by album.
- **No portraits of other people.** Only you and your family have selfies, and those are private, so everyone else is a letter in a circle.
- **Before you join, no photos.** An invitation shows how many photos and people are waiting, beside a painted picture. The welcome screen uses painted pictures too.
- **No pretend counting.** The selfie search says how many photos it is looking through, not a running number it can't know.
- **Notifications carry no picture.** Showing one on the lock screen would pass a link to a private photo through Google's servers. Inside the app the alert does show the photos.
- **The camera is the phone's own**, not one drawn inside the app.
- **The website sends no notifications.** Its switches are for the phone app, and it says so. While the site is open, new photos of you still show up on the page.
- **One box for a join code on the web.** It takes the code or the whole link, pasted or typed.

## Looking at the app without a phone

`apps/mobile/tool/shots_test.dart` draws every main screen in each look to PNG files, with sample data from `test/support/`:

```
cd apps/mobile
flutter test tool/shots_test.dart --dart-define=OUT=C:/some/folder --dart-define=ONLY=events,event*
```

It is not part of the test suite. `test/screens_test.dart` is: it checks that the same screens fit in each look, on an ordinary phone and on a narrow one with larger text.
