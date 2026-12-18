# Microsoft Store package

Everything to make the `.msix` package of the desktop app, and to fill in its
page in the Microsoft Store.

```
msix/
  .env.example           settings of the package; copy it to .env
  build.mjs, config.mjs  make the package
  make-art.mjs           draws the package's images from build/icon.svg
  make-screenshots.mjs   takes the screenshots of the Store page, with made-up accounts
  generate-store-art.py  draws the art of the Store page, from the icon and a screenshot
  privacy-policy.md      the Store asks for its address
  appx/                  icons and tiles inside the package (the name is electron-builder's)
  store-listing/         the Store page: art, screenshots and store-listing.md (its texts,
                         and the notes for the reviewers), as in the desktop_apps repository
```

## Commands

Run them in `desktop-client`, on Windows. Packaging needs Go 1.27, like the
installers.

| Command | What it does |
|---|---|
| `npm run msix -- --test` | Installs a test copy on this computer. Needs no account or `.env` |
| `npm run msix` | Makes the package to upload, in `dist/msix/` |
| `npm run msix:art` | Draws the images again. Needs ImageMagick 7, and Python with Pillow |
| `npm run msix:screenshots` | Takes the screenshots again. Needs `npm run build:core` once. Run `msix:art` after it |

### Test copy

It needs **Developer Mode** (Windows Settings → System → For developers), and is
called **AI Instances (Test)**. It can be installed next to the normal app, but it manages
the same instances: yours. To remove it:

```powershell
Get-AppxPackage AIInstances.Test | Remove-AppxPackage
```

## Publishing

1. Open a [Partner Center](https://partner.microsoft.com/dashboard) developer
   account, and reserve the name of the app.
2. Copy `.env.example` to `.env`, and fill in the three values from the app's
   **Product identity** page.
3. Run `npm run msix`, and upload the files of `dist/msix/` that end in `.msix`.
   They are not signed, and don't need to be: the Store signs them. For the same
   reason, don't offer them for download elsewhere: Windows won't install them.
4. Fill in the Store page with [`store-listing/store-listing.md`](store-listing/store-listing.md).

**Versions:** the Store does not take versions that start with 0, so the package
is always one major version ahead of the app: 0.9.0 is 1.9.0.0 in the Store, and
1.0.0 will be 2.0.0.0. The app itself shows its own version. Every upload needs a
higher version than the last one.

## What is different in the Store version

- **Updates** come from the Store. The app does not look for them on GitHub, and
  its settings for that are hidden (`isStoreApp` in `src/main/paths.ts`).
- **The `ai-instances` command** is not installed with the app. The app offers to
  install it when it starts, as it does on Linux.
- **Uninstalling** removes only the app and its settings. It has no page to
  delete the instances, as the normal installer does: remove them in the app first.
- **New files in `AppData`** go to a private folder of the package, also those of
  programs the app starts itself. `.ai-instances`, `.claude`, `.local\bin` and the
  temp folder are not affected.
