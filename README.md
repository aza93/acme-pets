# Acme Pets

I built a SaaS alone and I run it in production. It works out home-made meals for dogs and cats, it speaks five languages, and it is sold on a monthly or yearly plan. Its repository is private because it is live, so I cut out the part I can show: the public site, the accounts, and the back office behind them.

It runs on your machine, with invented data. The name and the logo are not the real ones. This repository is new, but the back office comes with its original commits, since July.

![The home page, and the kibble check on a phone](docs/site.png)

## Run it

You need Node 22 or later, Yarn 1 and Docker.

```bash
cp .env.example .env
yarn install
yarn setup   # starts PostgreSQL, Redis and a mail catcher, then loads the demo data
yarn dev     # http://localhost:4610
```

The ports are unusual on purpose (5546, 6391, 1046, 8046, 4610), so nothing collides with what you already run. `docker compose down -v` removes everything.

## Try it in five minutes

1. Open http://localhost:4610 and ask how much kibble a dog needs: 10 kg, 4 years, 200 g a day. It should get 150 g. Change the language at the top: your answers are still there.
2. Create an account with any address. No mail leaves your machine: open http://localhost:8046, click the link and choose a password. Click the same link again: it is used up.
3. Report a problem, from your menu or from the foot of the page. Two more e-mails: one for the team, one receipt in the language of the account.
4. Open http://localhost:4610/admin and sign in. Your report is on top. Open it in two tabs. Change its status and write a note in the first one, then try to save the second: it refuses, because it would erase your note.
5. Open the audit log, then the details of your change: who made it, and what changed, before and after. Then open the e-mail preview on the row that says "no account": it is your activation e-mail, and its one-time link was removed before anything was stored.
6. Open Health. The GDPR purge is red because it left no trace for three days. Because of that, a report fixed 92 days ago is still in the list, and it should be gone after 90. Run `yarn job:purge` and reload: the line is green and the report is deleted. `yarn job:retry` sends the e-mail that waits in the retry queue. The other one stays there: it was given up after five tries.

![The reports of the customers, in the back office](docs/back-office.png)

## Where to look first

- `lib/cron-run.ts` and `lib/admin/cron-health.ts`. A scheduled job that no longer runs raises no error, so nobody sees it. Every run that ends leaves a row, and the page looks for the missing ones. It comes from a real failure: Google Ads refused every sign-up conversion for 17 days. The error was in the logs, where nobody was looking.
- `app/api/crons/email-dlq/route.ts`. The retry of failed e-mails. Two runs at the same time cannot send the same e-mail twice. A run killed halfway delays the e-mail to the next day, it does not lose it. And it checks again that the person did not unsubscribe in between.
- `app/api/admin/bug-reports/[id]/route.ts`. Saving a report. The comparison with what the page showed is part of the write, so two people cannot erase each other's note.
- `lib/signup.ts`. Anybody can type your address, only the person who reads the mail gets the account. Opening the link writes nothing, because mail filters open links before people do: the password form uses it up. The page answers the same thing whether the address is taken or not, and only its owner is told.
- `lib/login.ts`. Password guesses are counted three ways: per network, per mailbox and network, per mailbox. So a stranger who hammers your account gets blocked, and you can still sign in from home.
- `lib/admin-page-guard.ts`. In Next.js a layout and its page render at the same time, so a redirect in the layout does not protect the page. Remove the guard from the list of reports and two tests turn red: one reads the source of every page, the other finds customer addresses in the answer sent to a plain customer.
- `lib/ration/energy.ts`. What a dog or a cat needs in a day, from the equations of the European pet food federation. The comments say where the obvious version goes wrong: a puppy that outgrows its owner's estimate would be fed less for every gram it gains.
- `lib/audit.ts` and `lib/email/audit.ts`. IP addresses are shortened and one-time links removed when the row is written, not when it is shown.
- `lib/rate-limit.ts`. When Redis is down in production it refuses with a 503 instead of letting everybody through.
- `lib/email-queue.ts` and `lib/prisma-retry.ts`. The sending of large campaigns, and the retry of database transactions that lost a race. Nothing calls them here. I kept them with their tests because they are worth reading.

![The health page, with a job that stopped](docs/health.png)

## Limits I know about

- The pages of the site describe the whole product. The recipes, the shopping list and the customer's own space are not here: once signed in, you are back on the home page.
- A job that stops shows up in red, but nothing warns anybody. Someone has to open the page.
- The audit row is written next to the action, not in the same transaction. I prefer a missing row to a refused report. The error goes to the logs.
- The retry runs once a day, so an e-mail refused at noon leaves the next morning.

## Tests

```bash
yarn test       # 403 tests, no database needed
yarn test:e2e   # 24 journeys in a real browser, with the app running
yarn typecheck
yarn lint
```

The first time, `yarn playwright install chromium` downloads the browser. `yarn test:e2e` loads the demo data again before it starts.

## History

The first 168 commits are the real ones, with their real dates. I filtered the private repository down to the files of the back office, so the messages often speak of parts you will not find here. I kept the first line of each message. In every version I replaced the product's name, one customer's nickname, a few business figures and the address of one page.

The commits of 22 December turn those files into something that runs alone, fix what a last review found, then bring the site and the accounts in. Before them, a checkout does not build. The site comes without its history: its older versions hold the brand, the words of real customers and the names of other companies. A few files were cut too much to keep theirs: the database schema, the validation, the e-mails, the rate limits and the data purge.

## What is not in the product

- Written for this extract: the one-click demo accounts, the user page and the navigation frame of the back office (the product's has 37 pages), the demo data and the jobs' command.
- Changed: in the product the link of the mail opens the account, and the password comes next. Here one form does both.
- Cut down: the database schema (10 tables out of 84), the data purge (8 deletions out of 23), the rate limits (9 profiles out of 76), the e-mails (4 out of 74), the scheduled jobs (3 out of 36), and the parts of each screen that need the rest of the product.
- Left out: the recipe engine, the payment, the sign-in with Google, the two-factor code, the password reset, the advertising and the audience measurement.
- Translated: the back office is in French in the product. The site was already in five languages.
- Tested here: the tests of the scheduled jobs, the campaigns and the transactions come from the product. I wrote the other ones for this extract.

## How it was written

With Claude Code. It tests my changes in a real browser with Playwright, and I check the results before I commit. When the AI makes a mistake, I write it down and turn it into a rule. Many comments in this code come from there: they say what went wrong once, and why the line is written that way.

You may read this code and run it to see how I work. It is not open source.

Abdellah Azabar
