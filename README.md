# Scoop Map

A small phone web app for marking where your dog went, then picking it all up later.

- **Yard photo areas.** Take one wide photo of the yard (from the porch or an upstairs window) and tap on it to drop numbered 💩 markers. This is more precise than GPS, which is only good to a few metres.
- **Map areas.** Use satellite or street maps for parks, trails or big lots. Tap the map, or press **Pin my spot** to drop a marker where you're standing. Each spot shows its distance from you and a link for directions.
- **Pick up mode.** Tap a 💩 and it's cleared, with Undo. The counter shows what's left.
- Number badges turn red after 2 days. Each spot can have a note, and picked-up history can be shown faded. You can have several areas (back yard, front yard, dog park).
- Works offline once loaded and can be installed to the home screen. All data stays on the phone in browser storage. There is no account and no server.

## Run it

It's a static site with no build step. Serve the folder over HTTPS, using any static host (GitHub Pages, Netlify, Cloudflare Pages). Phones only allow location and offline mode on HTTPS or localhost.

    python3 -m http.server 8000   # local test: http://localhost:8000

On a phone, open the URL, then use **Share → Add to Home Screen** (iOS) or **Install app** (Android).

Map tiles: Esri World Imagery (satellite) and OpenStreetMap (street). Leaflet 1.9.4 is bundled in `vendor/`.
