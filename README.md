# Animated Album Collage Studio

[![CI](https://github.com/riashah212/animated-album-collage-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/riashah212/animated-album-collage-studio/actions/workflows/ci.yml)

Build animated wallpapers from album covers, photos and GIFs. Export an interactive HTML grid with Spotify links, or turn a photo collection into a video with music.

## Quick start

Requires Node.js 22.12+ or 24+ and npm. No Spotify account or API key is needed for the editor.

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173).

## Create a wallpaper

1. Search for an artist or album, or import photos and GIFs.
2. In **Edit**, drag tiles to rearrange them, click to crop, rotate or replace, and Shift-click to select multiple tiles.
3. Choose a grid and animation, then switch to **Preview**. **Fit** shows the entire image. **Smart** expands tiles to fill gaps without repeats.
4. Choose how album links should open (below), then click **Export HTML**. Keep the filename `index.html`.

**Save** stores an editable project in your browser. To update an existing wallpaper, export again, replace `index.html` and reload your wallpaper app.

### Spotify links

The export captures your link settings. Only HTML supports double-clicks.

| Destination | Before exporting |
| --- | --- |
| Spotify web player | Leave the helper stopped. |
| Spotify desktop app | Install Spotify, click **Start helper** and wait for **Desktop helper: running**. |
| No album links | Turn off **Double-click albums to open Spotify**. Photo links are independent. |

The helper opens albums on the computer that created the export. It runs in the background and requires Node.js. Enable **Start at login** to keep desktop links working after a restart.

- **Exported without the helper?** Start it and export again to switch from web to desktop links.
- **Desktop links worked before a restart?** Restart the helper. No new export is needed.
- **One album has no link?** Under **Missing Spotify links**, select the album, paste its URL from Spotify’s **Share → Copy album link**, click **Apply** and re-export.

If Spotify or the helper is unavailable, the wallpaper tries the web player. If the pop-up is blocked, click **Open web player**.

### Desktop setup

- **macOS · [Plash](https://sindresorhus.com/plash):** Add the folder containing `index.html` as a local website. Enable **Browsing Mode** and **Open external links in default browser** for clickable covers.
- **Windows · [Lively Wallpaper](https://github.com/rocksdanister/lively):** Select **WebView2**, import `index.html` and enable mouse input. Allow local network access for the helper if prompted. The full Lively setup hasn't been verified on Windows yet.

After export, you can stop Vite and close the editor. Keep your wallpaper app running. Only desktop Spotify links need the helper.

## Other exports

**Export media** creates a PNG, JPG, looping GIF or short silent video. For a longer slideshow with music, use **Video mode** in Chrome or Edge. Choose **Save directly to disk** for large WebM exports. Reselect the audio file when reopening a project.

## Development

React, TypeScript, Vite and Tailwind CSS. The Vite server handles live MusicBrainz searches and helper controls. A static deployment supports local catalog search only and can't manage the helper.

### Tests

```sh
npm run build                    # Type-check and build the app for Playwright
npx playwright install chromium  # First run or after a Playwright upgrade
npm test                         # Test the editor and exported wallpapers
```

[CI](.github/workflows/ci.yml) builds the app and runs Playwright on every push and pull request using Edge on Windows and Chrome on macOS and Linux. The Windows job also tests helper startup and the login shortcut, not the full Lively and Spotify setup.

### MusicBrainz configuration

For forks, set `MUSICBRAINZ_GITHUB_URL` to your public GitHub profile or repository URL. The server includes it in the [MusicBrainz User-Agent](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting).

**macOS or Linux**
```sh
MUSICBRAINZ_GITHUB_URL=https://github.com/your-username npm run dev
```

**Windows PowerShell**
```powershell
$env:MUSICBRAINZ_GITHUB_URL = "https://github.com/your-username"
npm run dev
```

## Privacy and credits

Projects and photos stay in your browser. Clearing site data can erase them. Exported HTML can include photos, filenames and links, so check it before sharing.

Music data from [MusicBrainz](https://musicbrainz.org/), artwork from the [Cover Art Archive](https://coverartarchive.org/). Searches and artwork requests go to those services. Artwork belongs to its owners. Not affiliated with Spotify.

The [MIT license](LICENSE) covers the code and documentation, not third-party artwork or music.
