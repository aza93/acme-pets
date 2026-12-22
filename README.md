# The back office of a SaaS

I built a SaaS alone and I run it in production. It is sold in five languages, on a monthly or yearly plan. Its code is private, so I took one part of it out to show how I work: the back office where customer reports arrive, where every action leaves a trace, and where a scheduled job that stopped shows up in red.

It runs on its own, with invented data. The product's name is not in it.

![A customer report, opened in the back office](docs/bug-report.png)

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

1. Open http://localhost:4610, sign in as a customer and report a bug.
2. Open http://localhost:8046. Two e-mails left: one for the team, one receipt for the customer, in the language of the account.
3. Open http://localhost:4610/admin and sign in. The report is on top. Open it in two tabs. Change its status and write a note in the first one, then try to save the second: it refuses, because it would erase your note.
4. Open the audit log, then the details of your change: who made it, and what changed, before and after. Open the preview of the password e-mail too: its one-time link was removed before anything was stored.
5. Open Health. The GDPR purge is red because it left no trace for three days. Because of that, a report fixed 92 days ago is still in the list, and it should be gone after 90. Run `yarn job:purge` and reload: the line is green and the report is deleted. `yarn job:retry` sends the e-mail that waits in the retry queue. The other one stays there: it was given up after five tries.

![The health page, with a job that stopped](docs/health.png)

## Where to look first

- `lib/cron-run.ts` and `lib/admin/cron-health.ts`. A scheduled job that no longer runs raises no error, so nobody sees it. Every run that ends leaves a row, and the page looks for the missing ones. It comes from a real failure: Google Ads refused every sign-up conversion for 17 days. The error was in the logs, where nobody was looking.
- `app/api/crons/email-dlq/route.ts`. The retry of failed e-mails. Two runs at the same time cannot send the same e-mail twice. A run killed halfway delays the e-mail to the next day, it does not lose it. And it checks again that the person did not unsubscribe in between.
- `app/api/admin/bug-reports/[id]/route.ts`. Saving a report. The comparison with what the page showed is part of the write, so two people cannot erase each other's note.
- `lib/admin-page-guard.ts`. In Next.js a layout and its page render at the same time, so a redirect in the layout does not protect the page. Remove the guard from the list of reports and two tests turn red: one reads the source of every page, the other finds customer addresses in the answer sent to a plain customer.
- `lib/audit.ts` and `lib/email/audit.ts`. IP addresses are shortened and one-time links removed when the row is written, not when it is shown.
- `lib/rate-limit.ts`. When Redis is down in production it refuses with a 503 instead of letting everybody through.
- `lib/email-queue.ts` and `lib/prisma-retry.ts`. The sending of large campaigns, and the retry of database transactions that lost a race. Nothing calls them here. I kept them with their tests because they are worth reading.

## Limits I know about

- A job that stops shows up in red, but nothing warns anybody. Someone has to open the page.
- The audit row is written next to the action, not in the same transaction. I prefer a missing row to a refused report. The error goes to the logs.
- The retry runs once a day, so an e-mail refused at noon leaves the next morning.

## Tests

```bash
yarn test       # 169 tests, no database needed
yarn test:e2e   # 6 journeys in a real browser, with the app running
yarn typecheck
yarn lint
```

The first time, `yarn playwright install chromium` downloads the browser. `yarn test:e2e` loads the demo data again before it starts.

## History

The first 168 commits are the real ones, with their real dates. I filtered the private repository down to the files of this back office, so the messages often speak of parts you will not find here. I kept the first line of each message. In every version I replaced the product's name, one customer's nickname, a few business figures and the address of one page.

The commits of 22 December turn those files into something that runs alone, then fix what a last review found. Before them, a checkout does not build. A few files were cut too much to keep their history, so they only appear there: the database schema, the validation, the e-mails, the rate limits and the data purge.

## What is not in the product

- Written for this extract: the sign-in (`lib/auth.ts`, one click instead of a password and a two-factor code), the customer page, the user page, the navigation frame (the product's back office has 37 pages), the demo data and the jobs' command.
- Cut down: the database schema (9 tables out of 84), the data purge (7 deletions out of 23), the rate limits (2 profiles out of 76), the e-mails (2 out of 74), the scheduled jobs (3 out of 36), and the parts of each screen that need the rest of the product.
- Translated: the back office is in French in the product. The customer side was already in five languages.
- Tested here: the tests of the scheduled jobs, the campaigns and the transactions come from the product. I wrote the test of the e-mail retry again, and all the other ones for this extract.

## How it was written

With Claude Code. It tests my changes in a real browser with Playwright, and I check the results before I commit. When the AI makes a mistake, I write it down and turn it into a rule. Many comments in this code come from there: they say what went wrong once, and why the line is written that way.

You may read this code and run it to see how I work. It is not open source.

Abdellah Azabar
