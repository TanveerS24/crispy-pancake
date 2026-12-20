# Testing Auto-Updates Locally

This guide verifies the full download and install flow against a local static feed without modifying any runtime code.

## Steps

1. Set the temporary test version in `package.json` to `0.0.1-test`:
   ```powershell
   npm version 0.0.1-test --no-git-tag-version
   ```
2. Build the installer with the publish provider overridden at build time to `http://localhost:8080`:
   ```powershell
   npm run dist:testfeed
   ```
3. Run the generated installer in `dist/` (e.g. `Pet Setup 0.0.1-test.exe`) to install the app.
4. Bump the version in `package.json` (for example `0.0.2-test`):
   ```powershell
   npm version 0.0.2-test --no-git-tag-version
   ```
5. Build the newer version into `dist/`:
   ```powershell
   npm run dist:testfeed
   ```
6. Start the local static feed server serving `dist/` on `http://localhost:8080`:
   ```powershell
   npm run serve:testfeed
   ```
7. Open the installed **Pet** app (version `0.0.1-test`):
   - Go to **Settings > Updates** and click **Check for updates**.
   - Confirm the **Update 0.0.2-test available** prompt appears.
   - Click **Download** and watch the progress bar, speed, and size.
   - Click **Restart and install now** and confirm the app relaunches on version `0.0.2-test`.
8. Restore `package.json` to your working version when finished.
