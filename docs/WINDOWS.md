# Prime for Windows

## Install

1. **Smart App Control.** Prime has no paid certificate, so this Windows setting blocks it, with no way past it for a single app. Look in **Windows Security → App & browser control → Smart App Control settings**. If it is **On**, Prime can only run after you turn it **Off**. That applies to the whole PC: other unknown apps are no longer blocked by it either. SmartScreen and the antivirus stay on. Microsoft says it can be turned on again later, but then it may block Prime or its next update.
2. Open the [newest release](https://github.com/jakub-adam/prime/releases/latest) and download the file that ends in `-setup.exe`.
3. Open it. If Windows shows "Windows protected your PC", click **More info → Run anyway**. It says this because the app is unsigned.
4. Click through the installer. Prime opens, and it is in the Start menu.
5. In Prime, open **Settings → GitHub connection**, paste a token and click **Connect**. Use a token of its own for this PC; "How to make the token" is right below the field.

## Everyday use

- Closing the window keeps Prime in the tray, next to the clock. Click the icon to open it again. To really stop it, right-click the icon and choose **Quit**.
- It refreshes when you go to its window, and every 15 minutes.
- Updates download by themselves and install when you close the window. A message also offers **Restart now**.

## Turn off starting with Windows

**Settings → Windows → Start with Windows → Off.** To keep it starting but without its window, leave that on and set **Start hidden in the tray** to On.

## Remove it

**Windows Settings → Apps → Installed apps → Prime → Uninstall.** Click **Disconnect** in Prime's Settings first: that removes the token from Windows Credential Manager. Your data on GitHub is not touched.

## Publish a new version

1. Raise the version: `npm version 3.0.1 --no-git-tag-version`, commit and push.
2. Tag it with the same number: `git tag v3.0.1`, then `git push origin v3.0.1`.

`.github/workflows/windows.yml` builds the installer, installs and tests it on a Windows machine, and only then publishes the release. Installed copies pick it up within 15 minutes.

Updates are signed with a key that belongs to this app only. The secret half is the GitHub secret `TAURI_SIGNING_PRIVATE_KEY`; the public half is in `src-tauri/tauri.conf.json`. Keep a copy of the key file: without it, installed copies can't be updated and Prime has to be installed again by hand.
