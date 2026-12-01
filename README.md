# Scoop Map

A small phone web app for marking where your dog went, then picking it all up later.

- **Yard photo areas.** Take one wide photo of the yard (from the porch or an upstairs window) and tap on it to drop numbered 💩 markers. This is more precise than GPS, which is only good to a few metres.
- **Map areas.** Use satellite or street maps for parks, trails or big lots. Tap the map, or press **Pin my spot** to drop a marker where you're standing. Each spot shows its distance from you and a link for directions.
- **Pick up mode.** Tap a 💩 and it's cleared, with Undo. The counter shows what's left.
- Number badges turn red after 2 days. Each spot can have a note, and picked-up history can be shown faded. You can have several areas (back yard, front yard, dog park).
- **Dogs.** Add each dog with a colour. Choose "Who went?" before marking (the 💩 badge gets that dog's colour), or tap **Log one now** to record one with no location. Each dog's card shows time since the last one, today's count, daily average, a time-of-day chart, usual times and recent entries.
- **Health notes.** Each entry can have a consistency score on the vets' 1–7 scale (2 is ideal), flags (blood, mucus, worms, foreign object, odd colour, straining), a note and an editable time. **Export log** creates a CSV you can share with your vet.
- **Reminders.** These appear in the app, with a dot on the Dogs button: a dog going longer than usual, repeated loose stools, flagged health signs and spots waiting over 2 days. On a home-screen install, the app icon shows how many spots are waiting. Push notifications while the app is closed would need a small server, which isn't built yet.
- Works offline once loaded and can be installed to the home screen. All data stays on the phone in browser storage. There is no account and no server.

## Run it

It's a static site with no build step. Serve the folder over HTTPS, using any static host (GitHub Pages, Netlify, Cloudflare Pages). Phones only allow location and offline mode on HTTPS or localhost.

    python3 -m http.server 8000   # local test: http://localhost:8000

On a phone, open the URL, then use **Share → Add to Home Screen** (iOS) or **Install app** (Android).

Map tiles: Esri World Imagery (satellite) and OpenStreetMap (street). Leaflet 1.9.4 is bundled in `vendor/`.
