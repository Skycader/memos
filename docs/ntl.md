# npm / ntl scripts

This project uses `npm` scripts and [`ntl`](https://github.com/ruyadorno/ntl) as a small interactive menu.

## How to run

```bash
npm start
```

`npm start` opens the `ntl` menu (arrow keys + Enter). It shows script descriptions and hides helper/internal scripts.

Run a script directly (without menu):

```bash
npm run <script>
npm run serve
npm run deploy-to-github-pages
```

> Note: scripts run local binaries from `node_modules/.bin` first (local Angular CLI / local `ntl`), not global ones.

## Scripts

| Script | What it does | In ntl menu |
|---|---|---|
| `start` | Opens interactive `ntl` menu (`ntl -d -s 20 --exclude start ng upload build:ghpages`). | no (it is the menu itself) |
| `serve` | Starts Angular dev server at `http://localhost:3500`. | yes |
| `build` | Production build (`ng build`). Output: `dist/memos/`. | yes |
| `build:ghpages` | Production build for GitHub Pages with correct base href: `ng build --base-href https://skycader.github.io/memos/`. | no (helper for deploy) |
| `upload` | Publishes built files to GitHub Pages: `npx angular-cli-ghpages --dir=dist/memos/browser`. | no (helper for deploy) |
| `deploy-to-github-pages` | **Build + deploy** to GitHub Pages: runs `build:ghpages`, then `upload`. | yes |
| `watch` | Development build in watch mode. | yes |
| `test` | Runs unit tests (Karma) in watch mode. | yes |
| `test:headless` | Runs unit tests once in headless Chrome (`--watch=false --browsers=ChromeHeadless`). | yes |
| `typecheck` | Type-checks app with TypeScript (`tsc -p tsconfig.app.json --noEmit`), no JS output. | yes |
| `ng` | Runs local Angular CLI (`ng ...`) for commands that need extra args. | no (needs args) |

### Why `ng` is hidden from ntl

`ntl` runs a selected script as-is and does not let you append flags. For Angular CLI commands with arguments, run:

```bash
npm run ng -- version
npm run ng -- g c my-component
# or
npx ng g c my-component
```

## Deploy to GitHub Pages

### Command

```bash
npm run deploy-to-github-pages
```

This is a **dependent/composite script** (it calls other scripts):

```json
"deploy-to-github-pages": "npm run build:ghpages && npm run upload"
```

`&&` means: run `upload` only if `build:ghpages` succeeded.

### What happens

1. **`build:ghpages`** builds the Angular app for production.
   - Command: `ng build --base-href https://skycader.github.io/memos/`
   - `--base-href` is required because GitHub Pages serves this repo under `/memos/` (not domain root). Without it, script/style/asset URLs break.
   - Output: `dist/memos/browser/` (plus server build artifacts from Angular config).

2. **`upload`** publishes the static browser build.
   - Command: `npx angular-cli-ghpages --dir=dist/memos/browser`
   - `angular-cli-ghpages` takes the built directory and pushes its contents to the `gh-pages` branch of the repository.
   - GitHub Pages serves that branch as the site.

### Dependency: `angular-cli-ghpages`

`upload` uses `npx angular-cli-ghpages ...`, so the package is fetched/run via `npx` (no separate install step required). It can also be installed as a dev dependency if you want a pinned local version.

Checked CLI help (`npx angular-cli-ghpages --help`, version 3.1.2):

```text
Usage: angular-cli-ghpages [options]

Options:
  -V, --version            output the version number
  -d, --dir <dir>          Directory for all published sources, relative to the current working directory. (default: "dist")
  -r, --repo <repo>        Provide the repository URL. If no value is provided, a remote of the current working directory is used (defaults to `origin`; see --remote for details).
  -R, --remote <remote>    Provide the remote name. If no value is provided, `origin` is used. Has no function if --repo is set. (default: "origin")
  -m, --message <message>  The commit message, must be wrapped in quotes. (default: "Auto-generated commit")
  -b, --branch <branch>    The git branch to push your pages to. (default: "gh-pages")
  -n, --name <name>        The git user-name which is associated with this commit.
  -e, --email <email>      The git user-email which is associated with this commit.
  -S, --no-silent          Deprecated! This parameter is no longer needed. It will be ignored.
  -T, --no-dotfiles        Includes dotfiles by default. Otherwise files starting with `.` are ignored.
  --no-notfound            By default a 404.html file is created, because this is the only known workaround to avoid 404 error messages on GitHub Pages. For Cloudflare Pages we highly recommend to disable the 404.html file by setting this switch to true!
  --no-nojekyll            By default a .nojekyll file is created, because we assume you don't want to compile the build again with Jekyll.
  -c, --cname <domain>     Generate a CNAME file for the specified domain.
  -a, --add                Only add, and never remove existing files from the GitHub pages branch. (default: false)
  --dry-run                For testing: Run through without making any changes. (default: false)
  -h, --help               output usage information
```

### Useful examples

```bash
# Real deploy (build + publish)
npm run deploy-to-github-pages

# Publish an already built folder (manual)
npx angular-cli-ghpages --dir=dist/memos/browser

# Dry run (no changes pushed)
npx angular-cli-ghpages --dir=dist/memos/browser --dry-run

# Custom commit message
npx angular-cli-ghpages --dir=dist/memos/browser --message "Deploy memos"
```

## ng build flags (reference used here)

`build:ghpages` relies on Angular CLI `ng build` options. The important one for GitHub Pages is:

- `--base-href <url>` ? sets `<base href="...">` for the built app.

For the full, version-specific list of build options, use:

```bash
npm run ng -- build --help
```
