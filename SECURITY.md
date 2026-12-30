# Security Policy

## Reporting a vulnerability

If you discover a security or privacy issue in BYTE (for example, an XSS vector via YouTube page data, an unintended network request, or a CSP bypass), please report it privately rather than opening a public issue:

- **GitHub Private Vulnerability Reporting:** open the **Security** tab on `https://github.com/souvikmishra/byte/security/advisories/new` and submit a private advisory.

Please include the browser, BYTE version, and minimal reproduction steps. We'll acknowledge reports promptly and coordinate a fix before public disclosure.

## BYTE's security & privacy guarantees

- **Minimal permissions:** `storage` and `*://*.youtube.com/*` only. No `tabs`, no `<all_urls>`, no remote code.
- **No third-party network calls:** Shipped extension files never talk to any server outside `youtube.com`. The only `fetch()` in shipped code is Curate's same-origin `youtube.com` lookup for a user-picked guest channel on a collaboration video (after the undo window, restricted to regex-validated `/channel/<id>/videos` and `/watch?v=<id>` paths; enforced on every CI run by `test/unit/extension-files.test.js`).
- **No inline styles or eval:** BYTE builds what it adds to the page from nodes and plain text, never from HTML strings (no `innerHTML`), and avoids inline `style=` attributes to stay compatible with YouTube's Content Security Policy.
- **Scoped issue reports:** Built-in health-check report links (`Core.reportURL`) pre-fill only feature, check id, page kind, BYTE version, and browser family, never URLs, video ids, or channel names.

## Supported versions

Security fixes are released on the latest `1.x` version published to the Chrome Web Store and Firefox Add-ons (AMO).
