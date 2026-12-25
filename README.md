# Animated Album Collage Studio

A local-first photo and album wallpaper studio built with React, TypeScript, Vite and Tailwind CSS. Choose albums, mix in local photos, preview a rotating grid and download one HTML file for Plash. No account or API keys required.

## Run locally

Use a current Node.js LTS (22.12+ or 24+) and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Use one search box for artists, album titles, or a combination. The starter catalog, selected albums and up to 600 previously fetched releases are searchable locally while broader matches load. **For you** suggests more albums by selected artists; switch artists to explore beyond the first. Selections and settings stay in this browser's local storage. The initial catalog is a set of metadata records, not a folder of copyrighted images.

### MusicBrainz contact

The development and preview servers use [@riashah212](https://github.com/riashah212) as the MusicBrainz contact. To override this for a fork, start with `MUSICBRAINZ_GITHUB_URL=https://github.com/YOUR_USERNAME npm run dev` (replace the example with your actual profile). Restart the server after changing the contact. Static hosting needs a server-side proxy to send this header.

## Studio tools

**Reset canvas** restores automatic screen sizing, regular layout, image fit and styling without clearing your library. **Reset motion** restores the default effect, timing, direction and battery saver setting. **Reset image** clears an individual image’s transforms and framing when you choose Apply. Use **Reset crop** or **Reset style** for narrower changes.

The regular grid supports up to 12 × 12 visible tiles. The library can contain more images than the grid; extras rotate in during playback. A short recording may not show every image. Quick video export is silent and limited to 30 seconds. Use **Video mode** for long movies. Large collections depend on available browser storage and memory.

- **Save** names a local snapshot; **Projects** opens or deletes one. Save under another name to keep both versions. The working design autosaves separately. **Clear all** resets it without deleting saved projects. Projects depend on this browser’s IndexedDB and are not cloud backups. Keep your originals. Imported assets can remain in browser storage for undo and saved projects.
- In **Edit**, use **Select multiple**, Shift-click, ⌘-click on Mac, or Ctrl-click on Windows/Linux. A pink outline and checkmark show which tiles are selected. Click again to deselect, or press Escape to clear the group. Drag the group from a selected tile, rotate or mirror the selection, or delete the selected images. Dropping files from Finder places them starting at the drop square.
- Choose **Smart** in **Canvas & layout** for gap-free variable-width rows. **Motion** groups animation effects, direction, timing and battery saver. Switch to Regular grid to use column grips. Smart layout respects the chosen grid capacity while balancing fewer images across the canvas.
- Shortcuts: ⌘/Ctrl Z undoes, ⌘/Ctrl Shift Z redoes, ⌘/Ctrl S opens Save. In Edit, ⌘/Ctrl A selects all visible tiles, Delete/Backspace removes selected images or the focused image, and Escape clears the selection.
- **Export media** renders PNG/JPG from the starting layout (up to 4096 px on the long side), a looping GIF (up to 640 px, 8 fps, 1–12 seconds) or video (up to 1920 px, 1–30 seconds, WebM or MP4 depending on browser). GIFs use a worker with a shared color palette. GIF and supported WebCodecs video exports sample the animation directly at explicit timestamps. Browsers without VP8 encoding use real-time recording instead; keep this tab visible during recording. Exports reuse up to 32 MiB of recently downloaded covers in memory. Media exports use a canvas rendition of the animation; interactive links require HTML. If an image cannot be fetched for canvas export, its title is used instead.

**Auto-generate** mixes in other releases from selected artists, using cached recommendations first, then searching groups of artists and falling back to starter artists when needed. The number of picks scales with the grid. A bounded queue checks thumbnail availability before adding recommendations, with an 18-second overall search budget. If no new covers load, your existing layout is unchanged. It keeps the existing selection in rotation. Auto display can shrink a generated grid to avoid duplicates. Custom grids always keep the chosen rows and columns. Select + in Edit to fill an empty square, use Fit to selection to resize the grid, or choose Fill with repeats. Retry artwork reloads the preview if covers are unavailable. To deliberately repeat a tile, hold Shift while dragging it onto another tile in Edit mode. **Generate again** prioritizes different releases without accumulating new selections. **Undo** restores your previous selection and arrangement before further edits or a reload.

In **Edit**, choose **Replace** on a tile to search for an album, reuse a selected image or upload a photo or animated GIF without rearranging other squares. To adjust framing, tap or right-click an image (or focus it and press Enter) to change how it fits, drag or use arrow keys to reposition a filled image, zoom up to 300%, or delete every copy from this wallpaper. Undo and redo are available for up to 80 changes in the current session. Original files stay untouched.

Use **Spacing, corners & background** to style the grid. The RGB picker follows the studio theme. The sun/moon button switches themes and remembers your choice locally; dark is the default. The studio theme does not change the wallpaper. Choose **Still** for a static collage. These settings carry over to the exported wallpaper.

Animated effects in **Preview** loop continuously. Pause holds the current frame; Play resumes from there. Cycle time sets the duration of each movement. **Flipping covers** visits every tile in a randomized order before repeating, preferring a different row and column each time. **Flip by row** moves from top to bottom, **Flip by column** moves from left to right, and **Flip all together** synchronizes the entire grid. **Edit** shows the saved starting arrangement without motion and preserves your pause preference. Drag a grip at the top of the preview to move an entire column. Drag one cover over another to swap them, or drop an album from search, recommendations or your selection onto a tile. Displaced albums stay in rotation. The saved arrangement is the starting grid for exports. Shuffle resets the manual arrangement. Hover or focus the preview controls to see their functions.

## Display sizing

**Auto** reads the current display’s logical size in CSS pixels, not the browser window or the physical panel resolution. It balances approximately square tiles with a comfortable tile size. The editor follows monitor and orientation changes. The HTML export checks its own display when opened. A single photo still uses one tile unless you choose to tile it.

**Aspect ratio preset** switches from Auto to a fixed desktop, phone, tablet, ultrawide or social canvas. Switch to Portrait or Switch to Landscape shows the new dimensions and exchanges rows and columns without rotating images. The preview and media exports use the selected proportions; HTML remains responsive. **Custom** lets you target another display. Enter width and height, choose **Apply size**, then fine-tune columns and rows. Changing either grid stepper also switches to Custom. The dimensions determine the preview ratio and suggested grid, not a fixed-size bitmap. The exported HTML keeps the chosen grid and fills the available viewport. Choose Auto to return to detection.

## Photos and links

Choose **Add photos & GIFs** to mix local pictures with albums or replace the current selection. A single photo is shown once. Choose Fit to preserve its full frame. Choose **Tile photo** to repeat it or add more items to return to your previous grid. Animated GIFs keep their original bytes, including metadata, and play independently of grid motion. Other imports are resized to a maximum of 1600 pixels on their longest edge and stored in this browser’s IndexedDB. Keep your original files. Clearing site data removes the saved library. No photo upload service is involved. Exports include the photos, names and any links you add.

Use the chain icon on a photo to add, edit or clear an HTTP(S) link. Photos are unlinked by default. The Spotify switch is on by default and affects only albums. Plash requires **Browsing Mode** for double-click interactions. Auto uses Fill for both covers and photos. Fit shows all images uncropped over softened extensions of the artwork. Fill crops every image. The Display panel shows the detected screen dimensions in CSS pixels. Match screen adjusts the row count for approximately square tiles at the current column count. Exports always fill the viewport.

## Video mode

Choose **Video mode** next to Preview and Edit. Import a batch or use the library. For a mixed library choose **Photos only** to exclude albums. Each image appears once in library order. Scene layouts adapt to image aspect ratios; GIFs contribute still frames. Use **Canvas, layout & motion** to override the wallpaper aspect ratio, adjust spacing, corners, background and fit, or enable gentle zoom. Zoom animates the whole scene at 24 fps and takes longer to render than still holds.

Pause to edit a scene. Click or right-click a tile to rotate, mirror, replace, crop or zoom. Drag to swap; Shift-drag to duplicate. Drop files on a tile to insert them. Select multiple images or a whole scene to move, replace, duplicate or remove them. Undo and Redo operate inside Video mode. **Reset video images** restores the original library framing and order. Closing Video mode keeps the timeline and settings with the design; save the project to make a named copy. Imported files also join the library. Reselect local music each time you reopen Video mode.

At six images per scene and five seconds each, 450 photos make 75 scenes lasting 6:15. Choose Dissolve, Slide or Cut. Scrub the timeline or press Play. Optional local audio loops or trims to fit, with a fade at the end. Export uses WebCodecs (VP8 and optional Opus) on localhost or HTTPS. Use Chrome or Edge. **Save directly to disk**, where offered, avoids holding the completed WebM in memory. Otherwise it downloads after encoding. Soundtrack decoding still needs memory for the chosen track.

## Export and Plash

1. For native Spotify on macOS, optionally run **npm run spotify** in another terminal _before_ exporting and leave it running when using the wallpaper. Use the local editor on port 5173 or preview on 4173. No login service is installed.
2. Choose **Export HTML**. The editor tries to embed 500px covers in batches of eight, falling back to 250px. If a download fails, the completion notice reports how many covers need internet. A missing image displays its title instead. Keep exports private unless you have rights to share the artwork.
3. Keep the filename `index.html` for Plash. If the browser adds a number, move the file to its own folder and rename it to `index.html`. In Plash, add the downloaded HTML as a local website. Turn on Browsing Mode for interaction. Double-click a cover. Without the companion at export, the wallpaper uses HTTPS Spotify links; enable external links in Plash to open those outside the wallpaper. The editor itself uses native Spotify URIs. Unmapped releases open a Spotify search, not a guessed album.
4. The wallpaper doesn't require the editor or companion to animate. If the companion stops, a signed wallpaper offers a clickable web fallback. Restart with npm run spotify. Moving to a different Mac requires re-exporting for native links.

The optional companion binds only to 127.0.0.1:49372. It signs validated album/search URIs from local editor origins. Each signed export can reopen only its signed links. The signing key stays under the current user's Library/Application Support/AfterHoursStudio, never in the browser or repository. Stop with Ctrl+C. A local network permission prompt may appear. No Spotify login tokens, playback controls or Spotify Web API requests are used.

## Implementation

- [Studio](src/main.tsx) and [library](src/Library.tsx): responsive preview, controls and saved selection.
- [Catalog](src/music.ts): debounced and cached MusicBrainz queries, 1.2 seconds between starts per page, backoff on 429/503. The Vite development and preview proxy identifies the app and gates requests across tabs. Live searches require a same-origin `/catalog` proxy, including on static hosts. A static-only deployment can still search the local catalog. Share the throttle across instances if multiple servers use the same public IP.
- [Wallpaper](src/wall.ts): continuous animation cycles, coordinated full-grid transitions, background image preloading, drifting rows or columns, random single-cover flips, sequential row and column flips, synchronized flips, diagonal flip waves, gentle floats and crossfades, no animation while hidden. Reduced Motion starts the preview paused; Play overrides it for the preview only. Standalone HTML honors the system preference. Battery saver doubles the cycle time. Small libraries repeat to fill the grid. The [exporter](src/export.ts) embeds this same self-contained runtime, CSS and escaped data.
- [Companion](scripts/spotify.mjs): optional macOS handoff without navigating Plash to an unsupported custom scheme.

## Data and rights

[MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) permits free noncommercial use subject to its rate and identification rules. Commercial deployment requires separate review. [Cover Art Archive](https://coverartarchive.org/) artwork remains copyrighted by its respective owners; API access does not grant redistribution rights. Search terms go to MusicBrainz; image requests go to the archive and its image hosts. Recommendations are computed locally using the selected artists and catalog matches. Spotify is a link destination only. Do not commit exported wallpapers or local credentials.

## Verify

```sh
npm run build
npx playwright install chromium
npm test
```

Alternatively use CHROME_CHANNEL=chrome npm test with installed Google Chrome. Browser tests run against the production build, using deterministic network fixtures. They do not control Plash or Spotify.

## License

The original code and documentation are released under the [MIT License](LICENSE).
This does not license third-party album covers, music, photos, or other media used in collages. Those remain subject to their owners’ rights. Dependencies retain their own licenses.
