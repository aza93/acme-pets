# Working on this repository

Claude Code reads this file before it touches anything. The commands come first, then the rules. Each rule comes from a mistake, in this product or in another one of mine, and I add one the day it happens.

## Commands

- `yarn` only, never `npm`.
- `yarn typecheck`, `yarn lint` and `yarn test` before every commit.
- `yarn test:e2e` after a change to a screen, a route or an e-mail. The app must be running.
- Never edit a migration that was applied. Write the next one.
- One subject per commit, one line per message.

## Rules

1. **Run it before you say it works.** Reading the code is not a test. Click, then read the e-mail and the row in the database.
   *The button of an e-mail stopped some readers at the login page. I had tried it while signed in.*
2. **Come in by the customer's door.** A state written by hand in the database shows what comes after it. It proves nothing about the screen that creates it.
3. **Test with what the page really sends.** Import the code that builds the request, or copy its output.
   *A view counter wrote nothing for eleven days. Its test sent a payload I had typed myself.*
4. **Break the line, and watch the test turn red.** A green suite says nothing about a line no test reads.
   *I once broke 29 lines behind a green suite. Two of the breaks went unnoticed.*
5. **Seen once is a bug.** If it does not come back, change the time zone, the hour, the language, the kind of account.
   *An error showed up once, then never again in 45 page loads from Paris. From New York it was there 6 times out of 6: a date was printed without its time zone.*
6. **A bug has brothers.** Search the whole code for the same line before you close it.
   *That date had four.*
7. **Test with the limits of production.** One database connection, not ten.
   *Ten of them hid a query that waited for the connection its own transaction was holding.*
8. **Two people save at the same time.** The comparison goes inside the write, not before it.
   *Between the two, a note could be erased.*
9. **Not measured is not zero.** Say that you do not know.
   *A page said that nobody had opened our e-mails. The mail provider had never been asked to tell us.*
10. **Look for what already does the job.**
    *I wrote an automatic refresh for a page that had one.*
11. **Look at the screen, do not imagine it.** 320 pixels wide, light and dark, in the language with the longest words.
    *Italian and Portuguese labels were cut where the English ones fitted.*
12. **Nothing that writes runs on production.** Not a test, not a quick check.
    *My own visits ended up in the statistics I was reading.*
13. **Say first what does not work.** Which browser, which kind of account, how many people.
    *I called a feature done. On an iPhone it worked in Safari only, and I had not said so.*
