# The database of the leaderboard and the accounts

The extension's leaderboard with friends and its optional account keep their data in a free project of [Supabase](https://supabase.com),
which is a Postgres database with a web address. This folder has all of it: two files of
SQL, the e-mail with the code, and the tests.

Until a server is written in [`extension/src/shared/board-server.ts`](../extension/src/shared/board-server.ts), the
extension shows neither and never goes online. The accounts have a switch of their own there, `accounts`, because they
also need a way to send e-mails.

## Turn on the leaderboard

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

## Turn on the accounts

After the steps above, in the same project. All of it is free and none of it asks for a card.

1. **The tables.** In **SQL Editor**, paste [`migrations/20261226150000_accounts.sql`](migrations/20261226150000_accounts.sql)
   and press **Run**. The security advisor will name its three functions too. They only answer to who has signed in, and
   each one looks only at that person's rows.
2. **Who sends the e-mails.** Supabase's own post only writes to the members of the project. Make a free account in
   [Brevo](https://www.brevo.com) (French, 300 e-mails a day) with an address made for pop_OUT, and get an SMTP key.
   - Its [terms](https://www.brevo.com/legal/termsofuse/) (1.3) are only for *professional activity*, not for consumers, and
     Mailjet's say the same. Read them and decide if publishing pop_OUT is that for you, before you accept.
   - In Brevo, **Settings → Transactional emails → Retention rules**: keep the logs **1 month**, and never store the
     previews. The policy says so.
   - In Supabase, **Authentication → Emails → SMTP Settings**: host `smtp-relay.brevo.com`, port `587`, and the user and
     key that Brevo gives. The key is a secret: it goes there and nowhere else.
   - Without a domain of our own, Brevo sends from an address of its own and some codes may land in spam. A domain
     fixes that, but costs money, so it is not needed to start.
3. **What the e-mail says.** In **Authentication → Emails → Templates**, paste [`emails/code.html`](emails/code.html) in
   *Magic link or OTP* and in *Confirm sign up*. Subject for both: `pop_OUT: {{ .Token }}`. The ones that come with
   Supabase send a link, and the extension needs the code.
4. **Sign-in settings.** In **Authentication → Sign In / Providers → Email**: on, code of **6** digits that lasts
   **3600** seconds. Turn off every other way of signing in. In **Rate Limits**, keep the e-mails per hour low (30), so that nobody can
   spend the day's 300 or use us to fill somebody's mailbox.
5. **Fewer notes about people.** In **Authentication → Audit Logs**, turn off *Write audit logs to the database*. If
   it stayed on, the database deletes them after 30 days by itself.
6. Try it with your own e-mail in an extension built with `accounts: true`. If all is well, commit that line in
   `extension/src/shared/board-server.ts`.

## What the free plan means

- It costs nothing and has no card to charge: at a limit, Supabase stops the project instead of sending a bill.
- **A free project goes to sleep after a week in which nobody uses it.** The extension then says that the leaderboard
  doesn't answer, and everything else works as always. It is woken up by hand, from Supabase's page.
- There are no backups. If it were lost, people would start a group or an account again: the diary of each one is in
  their browser. What would be lost is the progress of who had already uninstalled.
- 500 MB. A person takes a few KB, so that is far away.

## Before publishing a version with it

- **Merge the policy with that version, not before.** The apps already published link to `docs/PRIVACY.md` in `main`.
- **Data processing agreement.** The GDPR (article 28) asks for one with whoever keeps data for you. Supabase's is at
  <https://supabase.com/legal/customer-resources/data-processing-addendum>. With accounts, one with Brevo too: it is in
  the terms you accept when you make the account; keep a copy of both. Supabase's comes with its terms and needs no signature.
- **Chrome Web Store → Privacy practices.** Tick *Personally identifiable information* (the nickname) and *User activity*
  (the minutes of focus), and the three statements about not selling and not using it for anything else. The answers
  about the permissions don't change. Say what it is for: "An optional leaderboard. Only if the person starts or joins
  a group, the extension sends a nickname they choose, the id of their pet and their minutes of focus per day."
  With accounts, tick *Authentication information* too (the code), and add: "An optional account. Only if the person signs
  in with their e-mail, the extension saves the daily numbers of their diary, their pets' progress and their achievements."
- **Firefox Add-ons.** `npm run build -- --firefox-amo` writes the declaration by itself once there is a server.
- **Description in both stores.** Take out "100% local", "no server" and "never goes online".
- Google Play, Windows, macOS and Linux: nothing changes, because those apps don't have it.

## By hand

In **SQL Editor**. Somebody writes to have their data deleted, with their nickname and the code of their group:

```sql
delete from board.players p using board.groups g
where p.group_id = g.id and g.code = 'ABCDEFGHJK' and p.name = 'Ana';
```

The same for an account. First check that they write from the e-mail of the account. Everything else goes with it:

```sql
delete from auth.audit_log_entries where payload->>'actor_id' = (select id::text from auth.users where email = 'ana@example.com');
delete from auth.users where email = 'ana@example.com';
```

How many people use it: `select count(*) from board.players;` and `select count(*) from progress.people;`

## If data leaks

If somebody sees, takes or loses what they shouldn't (a leaked secret key counts), the GDPR gives **72 hours** from when
you find out to tell the [AEPD](https://sedeagpd.gob.es), unless it is unlikely to harm anyone. If the harm could be
serious, the people have to be told too, by e-mail. First change the keys in Supabase, and write down what happened and
when, also when there is no need to tell anyone.

## Tests

They use a real Postgres, [PostgREST](https://github.com/PostgREST/postgrest/releases) and
[Auth](https://github.com/supabase/auth/releases), the same programs Supabase puts in front of the database. The e-mails
go to a pretend mailbox. Each run makes a database of its own and deletes it.

```bash
export DATABASE_URL=postgres://user:password@127.0.0.1:5432/postgres POSTGREST=/path/to/postgrest
export GOTRUE=/path/to/folder   # where Auth was unpacked: the program and its migrations
node --test supabase/tests/*.test.mjs                   # the database
cd extension && node --test e2e/friends.e2e.ts          # two real browsers that compete through it
node --test e2e/account.e2e.ts                          # two real browsers with the same account
```

To try it by hand, `node supabase/tests/server.mjs` stays open and says how to build an extension that uses it.
