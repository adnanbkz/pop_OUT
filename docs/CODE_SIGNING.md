# Code signing policy

A signature on a Windows program says who vouches for it and that nobody changed it on the way. Windows asks for it before it trusts a download.

**Today the Windows packages are not signed.** We are asking [SignPath Foundation](https://signpath.org), which signs open-source projects for free. This page is the policy it asks for, and it applies from the first signed version:

> Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

So Windows will show **SignPath Foundation** as the publisher, not the name of a person.

## Who does what

| Role | Who |
|---|---|
| Committers and reviewers | [adnanbkz](https://github.com/adnanbkz), owner of the repository |
| Approvers (say yes to each signature) | [adnanbkz](https://github.com/adnanbkz) |

Changes, also the ones written with AI agents, come in by pull request, and the owner merges them. Whoever can merge or approve uses two-step sign-in on GitHub and on SignPath.

## What gets signed

Only what the [Release workflow](../.github/workflows/release.yml) builds on GitHub's machines from a version tag of this repository: the app (`pop-out-windows.exe`, also offered as the portable one), the `.exe` installer and the `.msi` installer. Nothing built on somebody's computer, and no program made by others. Each release is approved by hand.

The uninstaller that the `.exe` installer leaves on the PC is not signed on its own.

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. The one download is made by the installer: if the PC doesn't have Microsoft Edge WebView2, it gets it from Microsoft. The details are in the [privacy policy](PRIVACY.md).

## Something wrong?

If a file signed for pop_OUT does something it shouldn't, open an [issue](https://github.com/adnanbkz/pop_OUT/issues) or write to SignPath at support@signpath.io.

---

# For the owner: turning it on

Until these steps are done, releases come out unsigned, as always. Nothing breaks.

**Once SignPath accepts the project:**

1. In SignPath, open the project and check that **GitHub.com** is linked under *Trusted build systems*.
2. Add two artifact configurations, with these exact slugs, and paste the files of this repository:
   - `app`: [app.xml](../desktop/packaging/windows/signpath/app.xml)
   - `installers`: [installers.xml](../desktop/packaging/windows/signpath/installers.xml)
3. Check that there are two signing policies called `test-signing` and `release-signing`, that you are an approver of both, and create an API token for a user who can submit to both.
4. In GitHub, open **Settings → Secrets and variables → Actions**:
   - under *Secrets*, `SIGNPATH_API_TOKEN`: the token. Never write it anywhere else;
   - under *Variables*, `SIGNPATH_ORGANIZATION_ID` and `SIGNPATH_PROJECT_SLUG`, both shown in SignPath.
5. **Try it:** Actions → **Release** → *Run workflow*. It signs with the test certificate and releases nothing. Windows doesn't trust that certificate, and that is expected.
6. Change the sentences that say "not signed yet": `README.md`, `desktop/README.md`, `.github/release-notes.md`, `site/` and the top of this page.

**In each release**, after you push the tag, SignPath asks you to approve **twice**: first the app, and some minutes later the installers with the app inside. Each request waits two hours. If one runs out, the run fails and no draft is made: run it again from GitHub.

To stop signing, delete the variable `SIGNPATH_ORGANIZATION_ID`.

## Why twice

The app has to be signed before it goes into the installers. With only the installers signed, the program that stays on the PC would have no signature, and it is the one that asks for permission when you turn on Network Block. The `.exe` installer can't be opened to sign what is inside, so the app is signed first.

A signature covers the exact bytes of a file. [check-packages.ps1](../desktop/packaging/windows/check-packages.ps1) opens both installers on every pull request and checks that the app inside is identical to the one that was signed.

## What a signature doesn't do

SmartScreen can still warn about a new version for a while: besides the signature, it looks at how many people have downloaded the file.
