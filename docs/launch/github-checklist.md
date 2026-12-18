# GitHub Repository Launch Checklist

Everything in the codebase (`.github/workflows/ci.yml`, issue/PR templates, `FUNDING.yml`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `PRIVACY.md`, `LICENSE`) is committed. Complete this 10-minute GitHub UI pass before and right after store approval.

---

## Before merging & submitting to stores

- [x] **Verify tip/support link:** `https://buymeacoffee.com/0xkivous` is live and wired in `README.md` and `.github/FUNDING.yml`.
- [ ] **Merge `launch-film` to `main`** via PR (confirm the new `CI` GitHub Action passes green on the PR). Merge or squash—never rebase-merge.
- [ ] **Clean up merged branches** (local & remote): delete `launch-film`, `release-prep`, `rebrand-byte`, and `test-harness-and-miniplayer` once confirmed merged so the branch list stays clean.
- [x] **Upload GitHub Social Preview:**
  - Repo **Settings → General → Social preview → Edit → Upload an image**
  - Upload `design/store/github/social-preview-1280x640.png` (1280×640, RGB).
- [ ] **Configure the "About" sidebar** (gear icon on the repo homepage):
  - **Description:** `Hide Shorts for YouTube, and see what your feed is made of. Free, open-source MV3 extension for Chrome and Firefox.`
  - **Website:** Add the Chrome Web Store URL once approved.
  - **Topics:** `youtube`, `youtube-shorts`, `chrome-extension`, `firefox-addon`, `browser-extension`, `manifest-v3`, `privacy`, `open-source`
- [ ] **Tidy unused repo tabs (Settings → General → Features):**
  - Keep **Issues** and **Sponsorships** (reads `.github/FUNDING.yml`) ON.
  - Turn **Wiki** and **Projects** OFF unless you plan to maintain them.
- [ ] **Enable Private Vulnerability Reporting:**
  - **Settings → Code security → Private vulnerability reporting → Enable** (matches `SECURITY.md`).
- [ ] **Protect `main` (Settings → Branches / Rulesets):**
  - Require pull requests before merging and require the `CI / check` status check to pass.
- [ ] **Verify pre-filled health-check issue links work:**
  - Open `https://github.com/souvikmishra/byte/issues/new?title=Health+check+test&body=Test` in a browser and confirm it opens the pre-filled issue directly (`blank_issues_enabled: true` in `.github/ISSUE_TEMPLATE/config.yml`), while `/issues/new/choose` displays the Bug Report and Feature Request forms.

---

## On `v1.0.0` release & store approval

- [ ] **Tag `v1.0.0` on `main`** (from the exact commit used to build `web-ext-artifacts/byte-1.0.0-chrome.zip` and `web-ext-artifacts/byte-1.0.0-firefox.zip`):
  ```sh
  git checkout main && git pull
  npm run build
  shasum -a 256 web-ext-artifacts/byte-1.0.0-chrome.zip web-ext-artifacts/byte-1.0.0-firefox.zip
  git tag -s v1.0.0 -m "BYTE 1.0.0"
  git push origin v1.0.0
  ```
- [ ] **Publish GitHub Release `v1.0.0`:**
  - Automated by `.github/workflows/release.yml` on tag push (attaches `byte-1.0.0-chrome.zip`, `byte-1.0.0-firefox.zip`, and `SHA256SUMS.txt` with notes from `CHANGELOG.md`).
- [ ] **Update `README.md` with live store URLs** (replace `coming soon` on lines 10–11 with clickable Chrome Web Store and Firefox AMO links) and set the **About → Website** field.
- [ ] **Update YouTube film description** with both live store URLs.
