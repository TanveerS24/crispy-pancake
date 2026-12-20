# Pet

[![CI](https://github.com/TanveerS24/crispy-pancake/actions/workflows/ci.yml/badge.svg)](https://github.com/TanveerS24/crispy-pancake/actions/workflows/ci.yml)

A Windows desktop pet app built with Electron. A cartoon dog lives on an always-on-top click-through overlay, paired with a light-themed control window and system tray icon.

## Development

```powershell
npm install
npm test
npm start
```

## How Updates Work

- Uses `electron-updater` with the GitHub Releases provider (`nsis` per-user one-click installer).
- `autoDownload` and `autoInstallOnAppQuit` are both `false` by default — nothing is downloaded or installed without your explicit click.
- When packaged and **Automatically check for updates** is enabled, Pet checks silently 15 seconds after startup and every 6 hours thereafter (with exponential backoff on offline/rate-limit errors).
- When an update is available, you can **Download**, **Later**, or **Skip this version** (skips auto-prompts for that version only; manual checks still show it).
- After downloading, choose **Restart and install now** or **Install later** (installs on next quit).
- For local end-to-end update testing, see [docs/TESTING-UPDATES.md](docs/TESTING-UPDATES.md).

## How to Cut a Release

1. Update `"version"` in `package.json` (e.g. `0.1.1`).
2. Commit your changes:
   ```powershell
   git add package.json package-lock.json
   git commit -m "chore: release v0.1.1"
   ```
3. Create and push the matching tag:
   ```powershell
   git tag v0.1.1
   git push origin main --tags
   ```

## What the GitHub Workflows Check

- **CI (`.github/workflows/ci.yml`)**: Runs on every push and pull request (`windows-latest`, Node LTS). Runs `npm ci`, `npm test`, packages the unpacked app (`electron-builder --win --dir --publish never`), and executes a packaged smoke test (`PET_SMOKE_TEST=1`) verifying the control window loads and exits `0` within 30 seconds.
- **Release (`.github/workflows/release.yml`)**: Runs on `v*.*.*` tags. Verifies the tag matches `package.json` `version`, runs `npm test`, builds and publishes the NSIS `.exe`, `.blockmap`, and `latest.yml` to a GitHub Release with generated release notes, and runs a verification job that checks all 3 assets exist, `latest.yml` matches the tag/filename, and the `.exe` SHA-512 matches `latest.yml`.

## Windows SmartScreen & Code Signing

- **Unsigned builds**: Because the installer is not code-signed yet, Windows SmartScreen may show *"Windows protected your PC"* on first run. Click **More info** -> **Run anyway**.
- **Adding code signing later**:
  1. Export your Authenticode code-signing certificate as a `.pfx` (base64-encoded) and store it in GitHub Actions secrets (`CSC_LINK` and `CSC_KEY_PASSWORD`).
  2. Pass `CSC_LINK` and `CSC_KEY_PASSWORD` as environment variables to the `electron-builder` step in `.github/workflows/release.yml`.
  3. Optionally configure `win.publisherName` in `package.json` `"build"` so `electron-updater` verifies the publisher signature.

## License

[MIT](LICENSE)
