# Two repositories: the open one and the app

pop_OUT is made in two places, so that nothing gets mixed up.

| | This repository | The app |
|---|---|---|
| Who can see it | Everybody | Only its owner |
| What is in it | All of pop_OUT: the extension, Windows, Linux, macOS, Android, iOS, the pets, the rules and the website | The same, and what needs a server of ours |
| Goes online | Never | Only for who asks for it: the leaderboard with friends and the optional account |
| License | [MIT](../LICENSE): use it, change it, share it, also in things you sell | Its owner's. The parts that come from here are still MIT |

In plain words: this is a whole house, with nothing missing, and the app is the same house with one more room.

## Where does a change go?

Ask one question: **does it need a server of ours, or a payment?**

- **No:** it goes here. A mended mistake, a pet, a language, the achievements, the look. The app gets it afterwards.
- **Yes:** it goes in the app, and never here.

Changes only go one way, **from here to the app**. Nobody copies code from the app to this repository. If something in
the app would be good for everybody, and works without a server, it is written here first.

## What keeps them apart

- The privacy tests of each part (`extension/tests/privacy.test.ts` and its sisters) fail if something here goes online.
- Keys, passwords and addresses of servers have no place here. The keys of the stores are in GitHub's settings.
- [PRIVACY.md](PRIVACY.md) is the policy of what is made from this repository. Apps that are already published lead to
  that address, so the file doesn't move. The app has a policy of its own, at an address of its own.
- The downloads of the GitHub releases are built from this repository and nothing else, so whoever wants to can read
  the code of what they install.

## The checks in a private copy

GitHub's machines are free for a public repository and limited for a private one, and those with macOS cost about ten
times more than those with Linux. So in a private repository `ci.yml` leaves out the parts that need macOS or Windows:
their code comes from here, already checked. Actions → CI → Run workflow still tries everything.
