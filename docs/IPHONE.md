# Prime for iPhone

Prime isn't in the App Store, so it is signed with your own free Apple ID. That signature lasts **7 days**. After that Prime doesn't open until it is signed again. Your data, your token and your settings stay.

**AltStore Classic** installs Prime and signs it again on the iPhone itself. The PC and the cable are only needed for the setup. AltStore needs iOS 17.4 or newer (on iOS 16, use iloader, below).

## Set up AltStore, once

1. On the PC, install [iTunes from the Microsoft Store](https://apps.microsoft.com/detail/9pb2mz1zmb1s).
2. Download [AltServer](https://cdn.altstore.io/file/altstore/altinstaller.zip), unzip it and run `Setup.exe`. Then start **AltServer** as administrator and allow private networks if Windows asks.
3. Connect the iPhone with the cable, unlock it and tap **Trust**. Sign in to iTunes with your Apple ID.
4. Click the AltServer icon next to the clock → **Install AltStore** → your iPhone, and sign in with your Apple ID.
5. On the iPhone: **Settings → General → VPN & Device Management** → your Apple ID → **Trust**.
6. On the iPhone: **Settings → Privacy & Security → Developer Mode → On**. The iPhone restarts.
7. In AltStore: **Settings → Set up Remote AltServer**, and follow the steps. It has you install LocalDevVPN.

> **"Invalid anisette data" in step 4?** AltServer 1.8.6 had this problem on Windows in December 2026 ([report](https://github.com/altstoreio/AltStore/issues/1906)). Uninstall it, install [1.8.4](https://cdn.altstore.io/file/altstore/altserver-windows/1_8_4.msi) and don't accept the update.

## Install Prime

1. On the iPhone, download the file that ends in `.ipa` from the [newest release](https://github.com/jakub-adam/prime/releases/latest).
2. Turn on Wi-Fi and connect LocalDevVPN.
3. In AltStore: **My Apps → +**, and pick the file.
4. Open Prime. Tap the gear → **GitHub connection**, paste a token and tap **Connect**. Use a token of its own for the iPhone; "How to make the token" is right below the field.

You can delete the old Prime icon that Safari made. The app and that icon don't share anything.

## Every week: refresh

With Wi-Fi and LocalDevVPN on, open AltStore → **My Apps → Refresh All** before the 7 days are over. AltStore also tries this by itself in the background, but don't rely on it.

**Never delete Prime first.** Refreshing or installing over it keeps everything. A free Apple ID can have 3 such apps on the iPhone at a time, and AltStore is one of them.

## If AltStore doesn't work

**iloader** signs Prime from the PC, with the cable, every week:

1. Install [iTunes from Apple](https://www.apple.com/itunes/download/win64) and [iloader](https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi). Only get iloader from [iloader.app](https://iloader.app) or its GitHub page.
2. Download the Prime `.ipa` on the PC and connect the iPhone.
3. In iloader, sign in with the **same Apple ID**, pick the iPhone, choose to import an IPA and pick the file. The first time, do steps 5 and 6 of the AltStore setup too.
4. Every week, repeat step 3 with the same file.

**SideStore** works like AltStore, but [signing in was broken for many people](https://github.com/SideStore/SideStore/issues/1745) in December 2026. Its source link for Prime is `sidestore://source?url=https://github.com/jakub-adam/prime/releases/latest/download/iphone.json`.

## If Prime has already expired

Nothing is lost. It won't open, but everything is still in it. Sign it again as above, with the same Apple ID, and don't delete it.

If you did delete it: install it again and connect it if it asks. All your data is on GitHub. Only edits that were not sent yet are gone.

## New versions

- **Almost everything comes by itself.** Prime downloads new web code from prime.jakubadam.com when you open it, and uses it the next time it starts, or when you come back after half an hour.
- **A new IPA** is only needed when the iPhone part itself changes. The release notes say so.

## Health data

An app signed this way can't read Apple Health in Prime yet, so the numbers keep coming from the Shortcut ([SHORTCUT.md](SHORTCUT.md)). If your Shortcut opens Prime at the end, change that action to **Open App → Prime**.
