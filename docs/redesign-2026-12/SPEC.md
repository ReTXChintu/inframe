# InFrame redesign: the spec

InFrame: everyone at an event puts their photos in one place, and it finds the ones you are in. Sibling of SpendLog (tangerine) and Trippin (lagoon). The current app is beige paper, hairline cards and a violet accent; the owner finds it dull. The goal is an app people open because it is a joy: photos first, warm, playful, quick, with one or two moments worth showing a friend.

**Idea to carry through: photos develop.** New photos arrive pale and bloom to full colour, like a print in the tray. Prints have a small white border and a slight tilt in piles and hero moments only (not in the grid). A person's shared photos fill "rolls" of 36. Keep it to that; no camera clip-art everywhere.

## Looks (same three names as SpendLog)
```css
.t-pop{--bg:#FFF6F7;--card:#FFFFFF;--soft:#FFE6EB;--line:#F5CFD8;--ink:#26090F;--sub:#6E4650;--p:#FF5C86;--pt:#26090F;--pk:#B80F45;--a:#A9E4FF;--at:#062A3C;--hero:#FF5C86;--ht:#26090F;--hs:#4F1323;--hk:rgba(38,9,15,.16);--good:#0B7A4B;--bad:#B3261E;--fd:'Baloo 2','Trebuchet MS',sans-serif;--rad:22px}
.t-night{--bg:#110D0F;--card:#1C1618;--soft:#2A2124;--line:#3D3034;--ink:#FBF1F3;--sub:#C9B3B9;--p:#FF8FAB;--pt:#22070E;--pk:#FF9DB5;--a:#7FD3F7;--at:#06202D;--hero:#2C1820;--ht:#FBF1F3;--hs:#DDBFC8;--hk:rgba(255,255,255,.16);--good:#5ED9A0;--bad:#FF8A80;--fd:'Sora','Verdana',sans-serif;--rad:18px}
.t-clean{--bg:#FFFFFF;--card:#FFFFFF;--soft:#F5F3F4;--line:#E5E0E2;--ink:#141113;--sub:#5F585B;--p:#C2185B;--pt:#FFFFFF;--pk:#B0124F;--a:#D9F1FD;--at:#0B3A52;--hero:#C2185B;--ht:#FFFFFF;--hs:#FFFFFF;--hk:rgba(255,255,255,.26);--good:#0B7A4B;--bad:#B3261E;--fd:'Plus Jakarta Sans','Segoe UI',sans-serif;--rad:16px}
```
Fonts link: `https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Sora:wght@600;700;800&display=swap`. Body Plus Jakarta Sans 14 px; headings `var(--fd)` 800. Buttons radius 14, cards `var(--rad)`, sheets 26. Borrow the SpendLog kit classes (`.row .col .card .btn .btn2 .chip .tag .x .toast`…).
`--p` is a fill; pink text is always `--pk`. The photo viewer is always near black in every look.

## Logo (B was chosen on 31 December 2026; no picker in the real app)
On a 48 grid, plate radius 14, plate `--p`, glyph `--pt`:
A "Four corners": four rounded frame corners with a small smile inside. B "The print": a white instant print, tilted -8°, with a round face and smile in its window (window `--a`). C "Found": a circle face with a tick-shaped smile inside a ring. Draw them well, simple enough for 24 px.

## Sample data (all example data; today is Tue 26 Jan 2027, evening)
- **Goa with the gang**: trip, 23–28 Jan 2027, day 4 of 6, Riya owns it, "Planned in Trippin", friends Aarav, Meera, Kabir, Zoya; 148 photos, 6 videos, Riya is in 31. Days: Sat 23 Palolem and Agonda, Sun 24 Benaulim, Mon 25 Vagator, Tue 26 Arambol. Images: me-agonda, me-boat, me-fort, me-cafe, gang, scooter, jump, lunch, shack, thali, pomfret, breakfast.
- **Meera & Dev's wedding**: 11–13 Dec 2026, over; Riya is a guest; 48 people; 1,284 photos, 36 videos; Riya is in 47, Maa in 19. Albums: Haldi, Mehndi, Baraat, Sangeet, Varmala. Images: haldi, mehndi, baraat, band, gate, sangeet, varmala, dadi, dinner, sparklers, sleepy, sweets, me-laugh, me-bride, me-dance, me-jalebi, me-garland, me-group, me-petals, me-dadi.
- **Zoya turns 25**: party, Sat 6 Feb 2027, Riya owns it, no photos yet, no storage chosen yet (a gentle to-do).
- An invitation: "Kabir invited you to Diwali at Kabir's".
- Portraits: self (Riya), aarav, kabir, zoya, maa. Meera has no portrait: use an initial.
(The people are AI-made, so nobody real is shown.)

## What must exist (nothing the app has today may be lost; words improved)
Phone app: **Events** (invites, join by code or QR, live event first, states before/during/after, New event) · **Event page** (cover, find-the-photos banner or "You're in 31", filters: Everyone / You / Maa / Favourites / Added by you / albums; day chapters; newest/oldest; multi-select: favourite, save to phone, delete; invite sheet with QR, code XXXX-XXXX, link, email invites with guest/co-host; Trippin chip; host notes) · **Photo viewer** (swipe, favourite, save, share, use as cover, delete, details: who added it, taken, album, your people in it, faces; video) · **Add photos** (gallery picker with album chips, drag-select idea, duplicates sheet, live progress with plain words, keeps going in the background, guest allowance) · **You** (your photos from every event; switch person; group by event) · **People** (you and family, selfie, relation, per-event counts) · **Selfie flow** (first-run too) · **New event** (name, what is it, dates, where photos are kept: Google Drive or MEGA, both connectable here; skippable) · **Event settings** (switches: people can join with the code, guests can add photos, guests see everyone's photos, face search; each guest's limit; albums; members and roles; storage; delete/leave) · **Me** (look, notifications with on/off per type, storage accounts, app update, sign out, delete account).
Web app: the same, in a layout that uses the full width, plus bulk zip download, albums management, admin page (counts, face model settings with a masked key and eye button, Drive client, email), theme.

Facts that limit the design: favourites are private; there are no comments, likes counts, captions, maps, or names of other guests on photos, and no face boxes. Videos are not face-scanned. Photos sort by the time taken; files without one go in "Added later". Do not design features that need data that doesn't exist, except these small additions, which are wanted: "You're in 6 new photos" alerts, who added how many, per-day totals, an after-event **recap**, "one year ago".

## Signature moments (spend effort here)
1. **Found you.** After the selfie: a viewfinder ring, "Looking through 1,284 photos", then the prints bloom from pale to colour one after another into a loose pile while the number counts up to 47, then the pile settles into the grid. A "Watch again" is fine.
2. **Event page as a story**: day/album chapters with a headline, mixed-size justified photo rows (not a uniform square grid), the chapter's contributors, and a scrubber of days. New photos since last visit bloom in, with "12 new since lunch".
3. **Opening a photo** grows it out of its tile (shared-element feel); favourite bursts; the filmstrip below.
4. **Adding photos** is a film strip that advances; each frame says in plain words where it is: Sending, Safe in Drive, Looking for faces, Done. Finish: "42 added. That's one full roll."
5. **Recap** (after an event): a tap-through story, 5–6 cards: totals, your best, who shot the most, the busiest hour, the last photo, "Save all 47".
