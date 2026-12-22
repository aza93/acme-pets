# Acme Pets

I built a SaaS alone and I run it in production. It works out home-made meals for dogs and cats, it speaks five languages, and it is sold on a monthly or yearly plan. Its repository is private because it is live, so I cut out the part I can show: the public site, the accounts, and the back office behind them.

It runs on your machine, with invented data. The name and the logo are not the real ones. This repository is new, but the back office comes with its original commits, since July.

![The home page, and the kibble check on a phone](docs/site.png)

## Run it

You need Node 22.13 or later (not 23), Yarn 1 and Docker.

```bash
cp .env.example .env
yarn install
yarn setup   # starts PostgreSQL, Redis and a mail catcher, then loads the demo data
yarn dev     # http://localhost:4610
```

The ports are unusual on purpose, so nothing collides with what you already run. `docker compose down -v` removes everything.

## Try it in five minutes

1. Open http://localhost:4610 and check the kibble of a dog: 10 kg, 4 years, 200 g a day. It should get about 148 g. Change the language at the top: the answer stays.
2. Create an account with any address. No mail leaves your machine: open http://localhost:8046, click the link and choose a password. Click the same link again: it is used up.
3. Report a problem, from your menu or from the foot of the page. Two more e-mails arrive: one for the team, and a receipt in your language.
4. Open http://localhost:4610/admin and choose "Sign in as the demo admin". Your report is on top. Open it in two tabs. Change its status and write a note in the first one, then try to save the second: it refuses, because it would erase your note.
5. Open the audit log, then the line "Bug report updated": who did it, and the status before and after. Go back, and open the e-mail preview on the line with your address and "no account". It is your activation e-mail, and its one-time link was removed before anything was stored.
6. Open Health. The purge of old data is red, because it has left no trace for three days. That is why a report fixed 92 days ago, about a cat's birth date, is still in the list: it should be gone after 90. Leave the app running, and in another terminal run `yarn job:purge`. Reload: the line is green and the report is gone. `yarn job:retry` sends the e-mail that waits in the retry queue. The other one stays: it was given up after five tries.

![The reports of the customers, in the back office](docs/back-office.png)

## Three places to start

**A job that stops says nothing.** Google Ads once refused every sign-up conversion for 17 days. The error was in the logs, where nobody was looking. Now every run that ends leaves a row, and the health page looks for the missing ones: `lib/cron-run.ts` and `lib/admin/cron-health.ts`.

**The same e-mail must not leave twice.** Two runs of the retry job can overlap. The write itself takes the e-mail, so only one of them gets it: `app/api/crons/email-dlq/route.ts`. My PHP work belongs to my clients, so I wrote this queue again in plain PHP, with mysqli and MariaDB: `php/queue.php`. Its test starts four workers on 300 e-mails, and each e-mail leaves once. Then it runs the obvious version, which reads a row and then marks it as taken: dozens of them leave twice.

```bash
docker compose -f php/compose.yml run --rm --build test
docker compose -f php/compose.yml down   # stops its MariaDB
```

**A redirect that protected nothing.** In Next.js a layout and its page render at the same time. Sending a visitor to the login page from the layout does not stop the page from reading its rows and putting them in the answer. Now each page asks first: `lib/admin-page-guard.ts`. Remove the guard from the list of reports, and `yarn test` turns red because it reads the source of every page. So does `yarn test:e2e`, because it finds customer addresses in the answer sent to a plain customer.

## If you have more time

- `app/api/admin/bug-reports/[id]/route.ts`: two people on the same report cannot erase each other's note. The comparison with what the page showed is part of the write.
- `lib/signup.ts`: anybody can type your address, only the person who reads the mail gets the account. Opening the link writes nothing, because mail filters open links before people do. The page answers the same thing whether the address is taken or not, and only its owner is told.
- `lib/login.ts`: password guesses are counted per network, per mailbox and network, and per mailbox. A stranger who hammers your account gets blocked, and you can still sign in from home.
- `lib/ration/energy.ts`: what a dog or a cat needs in a day, from the equations of the European pet food federation. The comments say where the obvious version goes wrong.
- `lib/audit.ts` and `lib/email/audit.ts`: IP addresses are shortened and one-time links removed when the row is written, not when it is shown.
- `lib/rate-limit.ts`: when Redis is down in production it refuses with a 503 instead of letting everybody through.
- `lib/email-queue.ts` and `lib/prisma-retry.ts`: the sending of large campaigns, and the retry of transactions that lost a race. Nothing calls them here: I kept them, with their tests, to be read.

![The health page, with a job that stopped](docs/health.png)

## Limits I know about

- The pages of the site describe the whole product. The recipes, the shopping list and the customer's own space are not here: once signed in, you are back on the home page.
- A job that stops shows up in red, but nothing warns anybody. Someone has to open the page.
- A run that is killed never loses an e-mail, but it may send one twice if it dies right after the send.
- The retry runs once a day, so an e-mail refused at noon leaves the next morning.
- The audit row is written next to the action, not in the same transaction: I prefer a missing row to a refused report.

## Tests

```bash
yarn test        # 423 tests, no database needed
yarn typecheck
yarn lint
yarn playwright install chromium   # once
yarn test:e2e    # 25 journeys in a real browser, with the app running
```

`yarn test:e2e` loads the demo data again before it starts.

## History

The first 168 commits are the real ones, with their real dates. I kept the files of the back office only, so the messages often speak of parts you will not find here. In every version I replaced the product's name, one customer's nickname, a few business figures and the address of one page.

The commits of 22 December turn those files into something that runs alone, fix what a last review found, then bring the site and the accounts in. Before them, a checkout does not build. The site comes without its history, because its older versions hold the brand, the words of real customers and the names of other companies. So do the database schema, the e-mails, the rate limits and the data purge, which I cut down the most.

## What differs from the product

- Written for this extract: the one-click demo accounts, the user page and the navigation frame of the back office (the product's has 37 pages), the demo data, the command that starts a job, and `php/`.
- Changed: in the product the link of the mail opens the account, and the password comes next. Here one form does both.
- Cut down: the database schema (10 tables out of 84), the data purge (8 deletions out of 23), the rate limits (9 profiles out of 76), the e-mails (4 out of 74) and the scheduled jobs (3 out of 36).
- Left out: the recipe engine, the payment, the sign-in with Google, the two-factor code, the password reset, the advertising and the audience measurement.
- Translated: the back office is in French in the product. The site was already in five languages.
- Tests: those of the scheduled jobs, the campaigns and the transactions come from the product. I wrote the others for this extract.

## How it was written

With Claude Code. It tests my changes in a real browser with Playwright, and I check the results before I commit. When the AI makes a mistake, I write it down and turn it into a rule: some of them are in `CLAUDE.md`. Many comments in this code come from there too: they say what went wrong once, and why the line is written that way.

You may read this code and run it to see how I work. It is not open source.

Abdellah Azabar
