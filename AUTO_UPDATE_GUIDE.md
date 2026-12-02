# Updates

ValueScale checks GitHub Releases on startup and once per hour.

- **Installed Windows app:** Starting with 1.3.7, a newer installer is downloaded automatically. Once the download is verified, ValueScale closes, installs it, and restarts. Failures are reported and retried on the next check; settings are retained. An installation older than 1.3.7 must first be updated manually.
- **Portable app and development builds:** A notification offers **Open GitHub** and **Later**. Close ValueScale and replace the portable executable manually.

## Implementation

- `auto-updater.js` uses `electron-updater` for installed Windows copies, verifying downloads against the release metadata before launching the installer.
- Portable and development builds compare the latest GitHub release tag using `semver`; `open-update-page` opens the fixed GitHub Releases URL.
- Failed checks are logged and retried at the next scheduled check. Installed copies also report update failures to the user.

## Publishing

Keep the versions in `package.json` and `package-lock.json` in sync. Build both downloads with `npm run dist`, then create a GitHub release with a matching semantic-version tag. Attach the `_Installer.exe`, `_Portable.exe`, and `latest.yml` files from `dist` before publishing. Attach the installer `.blockmap` as well for differential downloads. The metadata must come from the same build as the installer; without it automatic updates cannot work. Keep the application ID unchanged so newer installers upgrade the existing installation. Builds are currently unsigned, so the metadata checksum verifies integrity but does not independently authenticate the publisher.
