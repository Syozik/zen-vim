# Contributing

Issues and pull requests are welcome. For anything larger than a small fix, open an issue first so we can discuss the approach.

## Setup

1. Follow the [manual install](README.md#manual-without-sine-using-fx-autoconfig) so your clone is the `chrome` folder of a Zen profile. A separate profile for development is a good idea.
2. Run `npm install` to get ESLint.

There is no build step. Edit a file, then restart Zen to load it. If your change doesn't show up, clear the startup cache from `about:support`.

## Layout

- `JS/`: the mod itself. `main.uc.mjs` is the entry point.
- `userChrome.css`: styles.
- `theme.json`: the Sine manifest.
- `utils/`, `program/`: the fx-autoconfig loader. Please don't change these.

## Before opening a pull request

- Test in Zen with the sidebar on the left and on the right, and with split view if your change touches it.
- If you add or change a key or a command, update the tables in `README.md` and `index.html`.
- Leave `version` and `updatedAt` in `theme.json` alone. They are bumped on release.
