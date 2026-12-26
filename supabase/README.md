# The leaderboard's database

The extension's leaderboard with friends keeps its data in a free project of [Supabase](https://supabase.com),
which is a Postgres database with a web address. This folder has all of it: one file of SQL and its tests.

Until a server is written in [`extension/src/shared/board-server.ts`](../extension/src/shared/board-server.ts), the
extension shows no leaderboard and never goes online.

## Turn it on

1. In Supabase, make a new project on the **Free** plan, in a region of the **European Union** (Paris, `eu-west-3`, is
   the nearest to Spain). The privacy policy says that the data is in the EU, so another region would make it false.
2. Open **SQL Editor**, paste [`migrations/20261226120000_leaderboard.sql`](migrations/20261226120000_leaderboard.sql)
   and press **Run**. (Or, with their command line tool: `supabase link` and `supabase db push`.)
3. In **Settings → API Keys**, copy the **publishable** key (`sb_publishable_…`), and the address of the project
   (`https://….supabase.co`). Write both in `extension/src/shared/board-server.ts`. That key is made to be public.
   The **secret** one is not: it opens everything. Never write it in this repository.
4. Check it from a terminal. It should answer `{"error": "code"}`, which means "no group has that code":

   ```bash
   curl -X POST "https://YOUR-PROJECT.supabase.co/rest/v1/rpc/board_join" \
     -H "apikey: YOUR-PUBLISHABLE-KEY" -H "content-type: application/json" \
     -d '{"p_secret":"0000000000000000000000000000000000000000","p_code":"AAAAAAAAAA","p_name":"Test","p_pet":"pip"}'
   ```

Supabase's security advisor will warn about five functions that anybody can call with the rights of their owner
(`SECURITY DEFINER`). That is on purpose: they are the only doors, and each one asks for the person's secret.

## What the free plan means

- It costs nothing and has no card to charge: at a limit, Supabase stops the project instead of sending a bill.
- **A free project goes to sleep after a week in which nobody uses it.** The extension then says that the leaderboard
  doesn't answer, and everything else works as always. It is woken up by hand, from Supabase's page.
- There are no backups. If it were lost, people would start a group again: the diary of each one is in their browser.
- 500 MB. A person takes less than 2 KB, so that is far away.

## Before publishing a version with it

- **Merge the policy with that version, not before.** The apps already published link to `docs/PRIVACY.md` in `main`.
- **Data processing agreement.** The GDPR (article 28) asks for one with whoever keeps data for you. Supabase's is at
  <https://supabase.com/legal/dpa>.
- **Chrome Web Store → Privacy practices.** Tick *Personally identifiable information* (the nickname) and *User activity*
  (the minutes of focus), and the three statements about not selling and not using it for anything else. The answers
  about the permissions don't change. Say what it is for: "An optional leaderboard. Only if the person starts or joins
  a group, the extension sends a nickname they choose, the id of their pet and their minutes of focus per day."
- **Firefox Add-ons.** `npm run build -- --firefox-amo` writes the declaration by itself once there is a server.
- **Description in both stores.** Take out "100% local", "no server" and "never goes online".
- Google Play, Windows, macOS and Linux: nothing changes, because those apps don't have it.

## By hand

In **SQL Editor**. Somebody writes to have their data deleted, with their nickname and the code of their group:

```sql
delete from board.players p using board.groups g
where p.group_id = g.id and g.code = 'ABCDEFGHJK' and p.name = 'Ana';
```

How many people use it: `select count(*) from board.players;`

## Tests

They use a real Postgres and [PostgREST](https://github.com/PostgREST/postgrest/releases), the same program Supabase
puts in front of the database. Each run makes a database of its own and deletes it.

```bash
export DATABASE_URL=postgres://user:password@127.0.0.1:5432/postgres POSTGREST=/path/to/postgrest
node --test supabase/tests/*.test.mjs                   # the database
cd extension && node --test e2e/friends.e2e.ts          # two real browsers that compete through it
```

To try it by hand, `node supabase/tests/server.mjs` stays open and says how to build an extension that uses it.
