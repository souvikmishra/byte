<p align="center">
  <img src="design/brand/logo-lime-on-light.svg" alt="BYTE" height="48">
</p>

<p align="center"><b>Hide Shorts for YouTube, and see what your feed is made of.</b><br>
Free and open source. No account, no servers, no tracking.</p>

<p align="center">
  <b>Chrome / Brave / Edge</b>: <a href="https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg">Install from Chrome Web Store</a> ·
  <b>Firefox</b>: <a href="https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/">Install from Firefox Add-ons</a>
</p>

<p align="center">
  <img src="design/store/readme-hide-shorts.gif" alt="Turning on Hide Shorts in the BYTE popup: the Shorts shelf and the Shorts tab fade out of a YouTube Home feed and the videos close up" width="720">
</p>

## What it does

- **Hide Shorts**: the Shorts shelf and the Shorts tab disappear.
- **List view**: your feed as a clean list, one video per row, without the pictures.
- **Videos per row**: fit more videos on each row.
- **Calm titles**: no more SHOUTING!!! in titles.
- **Hide promos**: Memberships, Premium and music banners go away.
- **Keep playing**: search or browse, and the video keeps going in the corner.
- **Channel bar**: see which channels fill your feed, right on the page, and sort it by newest, shortest or most viewed. **Tools → Analyze feed** loads the whole feed without scrolling and shows it as a map. **Tools → Curate** clears out videos and channels you don't want, and asks YouTube for fewer of them.

Hold **Compare** in the popup to see YouTube without BYTE for a moment. **Pause** turns everything off at once.

## Why

YouTube's feed turns into a loop: the same few channels, with Shorts in between. You can't change the algorithm, but you can change what your browser shows you. BYTE removes the things you said no to (real off-switches, not "show me less") and shows you what your feed is doing, so you can decide what to do about it.

## Privacy

BYTE has no servers, no analytics and no tracking. Settings stay in your browser. It only asks for access to youtube.com, and YouTube is the only one it ever talks to: with Curate, to pass on what you chose. Details are in the [privacy policy](PRIVACY.md).

## Ideas and problems

[Suggest a feature or report a problem](https://github.com/souvikmishra/byte/issues/new). If YouTube changes its page and a BYTE feature stops matching it, BYTE steps back on that page instead of breaking it, and the popup links straight to a pre-filled report.

## Support

BYTE is free and open source forever. If it saves you time or calms your feed, you can support it on [Buy Me a Coffee](https://buymeacoffee.com/0xkivous).

## For developers

Plain JavaScript, no build step and no runtime dependencies. MV3 for Chrome and Firefox.

```sh
npm install && npx playwright install chromium
npm test         # unit tests (offline)
npm run lint     # web-ext lint
npm run e2e      # Playwright against live youtube.com (use sparingly)
npm run build    # the store zip, in web-ext-artifacts/
```

To try it: `chrome://extensions` → Developer mode → Load unpacked → this folder. In Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → `manifest.json`.

[CONTRIBUTING.md](CONTRIBUTING.md) covers local setup and PR checks, [AGENTS.md](AGENTS.md) explains the architecture, [SECURITY.md](SECURITY.md) covers vulnerability reporting, [CHANGELOG.md](CHANGELOG.md) tracks releases, and [docs/releasing.md](docs/releasing.md) documents store shipping.

## Licence

[MIT](LICENSE). BYTE is not affiliated with or endorsed by YouTube or Google.
