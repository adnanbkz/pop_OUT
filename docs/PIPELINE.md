# From a change to the stores

What GitHub does by itself, and what it leaves for you. It is all in `.github/workflows/`.

| When | Workflow | What it does |
|---|---|---|
| A pull request, or a merge to `main` | `ci.yml` | Looks at which files changed and runs the checks of those parts. It ends in one check: **All checks passed** |
| A tag such as `v0.4.1` | `release.yml` | Builds and tries every package, and leaves a **draft** release |
| You press **Publish release** | `publish-stores.yml` | Sends that version to the stores that are switched on |
| Once a month | `dependabot.yml` | One pull request with the new versions of the GitHub actions |

The website is apart: Vercel publishes `main`.

In plain words: CI (*continuous integration*) is a reader who tries every change before you accept it. CD
(*continuous delivery*) is the courier. The courier never leaves without you: a person presses "Publish release".

## Require the checks before merging (once)

Settings → Rules → Rulesets → New branch ruleset: target the default branch, turn on **Require a pull request
before merging** and **Require status checks to pass**, and add **All checks passed**. Only that one. The others are
skipped when their part didn't change.

A new part of the project goes in `.github/scripts/ci-areas.mjs` and gets a job in `ci.yml`. A test fails if one is
there and the other isn't.

## The stores

Each store is off until you switch it on, and you can do one at a time. **The first version of each app is always sent
by hand**: the store's page, the pictures and the questions about privacy can't be filled in from here.

First make a place for the keys. Settings → Environments → New environment, called `stores`. Under **Deployment
branches and tags** choose *Selected branches and tags* and add the tag rule `v*`. A pull request can't open it then.

In the tables, a *secret* goes in that environment. A *variable* goes in Settings → Secrets and variables → Actions →
Variables, in the repository.

### Firefox Add-ons

Make the keys at <https://addons.mozilla.org/developers/addon/api/key/>.

| Kind | Name | Value |
|---|---|---|
| Secret | `AMO_JWT_ISSUER` | "JWT issuer" |
| Secret | `AMO_JWT_SECRET` | "JWT secret" |
| Variable | `PUBLISH_FIREFOX` | `true` |

The source code Mozilla asks for goes with it. After the first automatic version, look in the store at which kinds of
Firefox it is offered to: Mozilla reads that from the package.

### The Google robot (Chrome and Google Play)

One *service account*, a Google user that is a program, does for both.

1. In [Google Cloud](https://console.cloud.google.com/) make a project. Turn on the **Chrome Web Store API** and the
   **Google Play Android Developer API**.
2. IAM → Service accounts → create one, with no roles. Under Keys, add a JSON key. A file is downloaded.
3. Put the whole text of that file in the secret `GOOGLE_SERVICE_ACCOUNT_JSON`, and delete the file.

### Chrome Web Store

In the [developer dashboard](https://chrome.google.com/webstore/devconsole), Account, add the e-mail of the service
account. Google only lets you have one.

| Kind | Name | Value |
|---|---|---|
| Variable | `CHROME_PUBLISHER_ID` | The publisher ID, in the dashboard |
| Variable | `CHROME_EXTENSION_ID` | The 32 letters of the extension |
| Variable | `PUBLISH_CHROME` | `true` |

Google reviews it, and it goes out by itself when it is approved.

### Google Play

In the [Play Console](https://play.google.com/console), Users and permissions, invite the e-mail of the service
account and let it manage releases of pop_OUT.

| Kind | Name | Value |
|---|---|---|
| Secret (repository) | `POPOUT_UPLOAD_KEYSTORE_BASE64`, `POPOUT_UPLOAD_STORE_PASSWORD`, `POPOUT_UPLOAD_KEY_ALIAS`, `POPOUT_UPLOAD_KEY_PASSWORD` | The upload key, see [android/README.md](../android/README.md) |
| Variable | `GOOGLE_PLAY_TRACK` | Who gets it. `internal` if you leave it out; `production` is everybody |
| Variable | `GOOGLE_PLAY_STATUS` | `draft` if you leave it out: you send it from the Console. `completed` sends it at once |
| Variable | `PUBLISH_GOOGLE_PLAY` | `true` |

The upload key goes in the repository and not in the environment, because the checks sign the app with it too.
Google asks for a higher `versionCode` each time (`android/app/build.gradle.kts`). To give everybody the version the
testers have, change the track and run it again with the same tag: the same file goes, without a second upload.

### If something fails

Open the run in the Actions tab: the error says what the store answered. **Re-run failed jobs** tries again, and a
store that already has the version is left alone. To send a version by hand: Actions → Publish to the stores → Run
workflow, and choose its **tag**. With `main` it does nothing.

## What is still by hand

- **App Store and a checked Mac app**: they need a paid Apple developer account.
- **Windows signature**: ready and off, until SignPath accepts the project. See [CODE_SIGNING.md](CODE_SIGNING.md).
