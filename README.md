![TagLauncher — Tag apps in Finder. Launch them in Raycast.](docs/hero.svg)

# TagLauncher

TagLauncher is a Raycast extension for macOS. Every Finder tag on an app
becomes a category, including color tags. Tags used only on documents stay
out of the list.

Give a drawing app the Finder tags `Design` and `Work`. It now appears
in both categories. Change a tag in Finder and the next time you open
TagLauncher, the list follows.

**[Install from source](#install-from-source)** · [Try it](#try-it) · [Customize labels](#choose-your-tags)

## Try it

1. In Finder, select an app you can tag. Add the tag `Design`.
2. Run **Browse Apps by Tag** in Raycast and open **Design**.
3. Select the app and press **Return** to launch it.

| To… | Do this |
| --- | --- |
| Find any app | Start typing on the first screen |
| Search one group | Open the category, then type |
| Find apps to organize | Open **Untagged** |
| Pick up a Finder change | Press **⌘R** or reopen the command |

## Choose your tags

If you use lots of Finder tags, a shared prefix like `app.` can help you
spot app tags in Finder. You can keep the prefix there and hide it in Raycast.

1. Open **Raycast Settings → Extensions → TagLauncher → Hide Tag Prefix**.
2. Enter your prefix, such as `app.`, `apps/` or `#`, then reopen **Browse Apps by Tag**.
   Leave the field empty (the default) to show full names.

![With app. hidden, app.Design becomes Design. Both app.Music and Music keep their original names.](docs/prefix.svg)

Only the first matching prefix is hidden. Matching is case-sensitive.
All categories stay visible. If shortening a tag would leave an empty
name or match another tag on an app, TagLauncher keeps the full name.
For example, `app.Music` and `Music` each open their own list of apps.

Search by either the original tag or its shorter label. **Untagged** always
lists apps with no Finder tags. Changing this setting leaves Finder untouched.

**Quick access** · Open Raycast Settings → Extensions, find TagLauncher and
assign a hotkey or an alias to **Browse Apps by Tag**. The extension leaves
your existing shortcuts alone.

## Install from source

TagLauncher runs as a local Raycast development extension. You build it
on your Mac. The source archive includes the Swift reader's source code
and the Raycast command.

### Before you start

You need Raycast for macOS, Node.js with npm, and Xcode Command Line Tools.
The build has been tested with Node.js 25.9.0. Use a recent Node.js version
that can run TypeScript tests directly.

### Build and open TagLauncher

1. On GitHub, choose **Code → Download ZIP** and unzip the archive.
   If you already have a clone, use its project folder instead.
2. Open Terminal, type `cd` followed by a space, drag the project folder
   from Finder into Terminal, then press **Return**.
3. Run these commands in order. If a command fails, stop and check its output.

   ```sh
   npm ci --ignore-scripts
   npm run check
   npm run dev
   ```

   The first command downloads the dependencies pinned in the lockfile.
   The second compiles the Swift reader, checks types, runs the tests and
   builds the extension. The last registers the command in Raycast.
4. Once the build succeeds, open Raycast and search for **Browse Apps by Tag**.
   Choose the result labeled **TagLauncher**. You can now press **Control-C**
   in Terminal and close the window. The installed command stays available.

### Troubleshooting

- **No categories yet?** Add a Finder tag to an app, then press **⌘R** in
  TagLauncher. Open **All** to see apps without filtering by category.
- **Missing an app?** Check the folders listed below and look for a
  **Catalog status** warning. Open **Show Details** to see what failed.
- **Want to change the code?** Leave `npm run dev` running while editing
  TypeScript. Restart that command after changing the Swift reader.

<details>
<summary>How one app appears in two categories</summary>

![One app with two Finder tags](docs/preview.svg)

</details>

## What stays on your Mac

TagLauncher reads application metadata and Finder tags directly from the file
system. It makes no network requests, creates no tag database and never edits
tags. Launching an app opens it through Raycast.

The examples above use fictional data. Your app list and tags stay on your Mac.

The catalog covers user, shared and system Applications folders plus Finder.
It skips nested helpers and deduplicates symbolic links. If a tag cannot be
read, **Catalog status → Show Details** explains why the app was skipped.
Diagnostics can contain file paths. Remove personal details before sharing them.

## Development

See [Contributing](CONTRIBUTING.md) and the [changelog](CHANGELOG.md).
Licensed under [MIT](LICENSE).
