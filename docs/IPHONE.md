# Prime for iPhone

Prime isn't in the App Store, so it is signed with your own free Apple ID. That signature lasts **7 days**. After that Prime doesn't open until it is signed again, and that takes a minute or two. Your data, your token and your settings stay.

You need iOS 16 or newer, a cable and your Windows PC.

## First install

**On the PC**, once:

1. Install [iTunes from Apple](https://www.apple.com/itunes/download/win64). It is only there for the connection to the iPhone.
2. Install [iloader](https://github.com/nab138/iloader/releases/latest/download/iloader-windows-x64.msi). It signs and installs the app. Only get it from [iloader.app](https://iloader.app) or its GitHub page.
3. Download the file that ends in `.ipa` from the [newest release](https://github.com/jakub-adam/prime/releases/latest).

**Then:**

4. Connect the iPhone with the cable, unlock it and tap **Trust**.
5. Open iloader, sign in with your Apple ID and pick your iPhone. Apple sends a code to your devices.
6. Choose to import an IPA and pick the Prime file.
7. On the iPhone: **Settings → General → VPN & Device Management** → your Apple ID → **Trust**.
8. On the iPhone: **Settings → Privacy & Security → Developer Mode → On**. The iPhone restarts. This entry only shows up after step 6.
9. Open Prime. Tap the gear → **GitHub connection**, paste a token and tap **Connect**. Use a token of its own for the iPhone; "How to make the token" is right below the field.

You can delete the old Prime icon that Safari made. The app and that icon don't share anything.

## Every week: sign it again

Do this before the 7 days are over, or when Prime no longer opens:

1. Connect the iPhone and open iloader.
2. Import the same Prime IPA again, with the **same Apple ID**. It installs over the old one.

**Never delete Prime first.** Installing over it keeps everything. A free Apple ID can have 3 such apps on the iPhone at a time.

## Without the cable: SideStore

[SideStore](https://docs.sidestore.io) signs Prime again on the iPhone itself, so the PC is only needed for the setup.

> **On 22 December 2026 this was broken for many people:** signing in inside SideStore fails with error 503 or -45061, because Apple changed something. The state of it is in [this report](https://github.com/SideStore/SideStore/issues/1745). Use iloader until it is solved.

1. In iloader: **Install SideStore (Stable)**. It takes one of the 3 places.
2. On the iPhone, install [LocalDevVPN](https://apps.apple.com/app/localdevvpn/id6755608044) from the App Store, open it and tap **Connect**. Nothing leaves the iPhone through it. It has to be on, together with Wi-Fi, whenever SideStore installs or refreshes something.
3. Open SideStore and sign in with the same Apple ID as in iloader.
4. Add Prime's source, so SideStore can install it and show new versions: open this link on the iPhone: `sidestore://source?url=https://github.com/jakub-adam/prime/releases/latest/download/iphone.json`
5. Install Prime from there. Under **My Apps**, the number of days left is also the button that refreshes it.

After an iOS update, SideStore may ask for a new pairing file. That needs the cable once: iloader → **Manage Pairing File** → **Place** next to SideStore.

## If Prime has already expired

Nothing is lost. It won't open, but everything is still in it. Sign it again as above, with the same Apple ID, and don't delete it.

If you did delete it: install it again and connect it if it asks. All your data is on GitHub. Only edits that were not sent yet are gone.

## New versions

- **Almost everything comes by itself.** Prime downloads new web code from prime.jakubadam.com when you open it, and uses it the next time it starts, or when you come back after half an hour.
- **A new IPA** is only needed when the iPhone part itself changes. The release notes say so.

## Health data

An app signed this way can't read Apple Health in Prime yet, so the numbers keep coming from the Shortcut ([SHORTCUT.md](SHORTCUT.md)). If your Shortcut opens Prime at the end, change that action to **Open App → Prime**.
