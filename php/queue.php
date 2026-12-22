<?php

declare(strict_types=1);

// The e-mail retry queue of this repository (app/api/crons/email-dlq/route.ts),
// written again in plain PHP with mysqli and MariaDB. Several workers can run
// at the same time.

const MAX_ATTEMPTS = 5;
// Longer than one e-mail can take. When a worker dies, its e-mail is free again
// after that: nobody has to repair the table by hand.
const CLAIM_MINUTES = 15;
// Before the 2nd try, the 3rd, the 4th and the 5th. After that, none.
const WAIT_MINUTES = [15, 60, 240, 720];

function connect(): mysqli
{
    mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);
    $db = new mysqli('mariadb', 'queue', 'queue', 'queue');
    $db->set_charset('utf8mb4');
    return $db;
}

/** Runs one statement, with its values kept apart from the SQL. */
function run(mysqli $db, string $sql, array $values = []): mysqli_stmt
{
    for ($try = 1; ; $try++) {
        try {
            $statement = $db->prepare($sql);
            $statement->execute($values);
            return $statement;
        } catch (mysqli_sql_exception $error) {
            // 1213: two workers waited for each other, and MariaDB cancelled
            // this statement so that the other one could finish. Ask again.
            if ($error->getCode() !== 1213 || $try === 5) {
                throw $error;
            }
        }
    }
}

/**
 * Takes the next e-mail to send, or null when there is none.
 *
 * The obvious version reads a row, then marks it as taken. Between the two,
 * another worker reads the same row, and the customer gets the e-mail twice.
 * Here one UPDATE does both: a second worker waits for the first, sees that the
 * row is taken, and gets the next one.
 */
function claim_next(mysqli $db): ?array
{
    $claim = bin2hex(random_bytes(8));
    // The attempt is counted before the send: an e-mail that kills its worker
    // every time is given up after five, instead of blocking the queue for good.
    $update = run($db, '
        UPDATE email_queue
           SET claim = ?, claimed_until = NOW() + INTERVAL ? MINUTE, attempts = attempts + 1
         WHERE sent_at IS NULL
           AND next_try_at <= NOW()
           AND attempts < ?
           AND (claimed_until IS NULL OR claimed_until < NOW())
         ORDER BY next_try_at, id
         LIMIT 1
    ', [$claim, CLAIM_MINUTES, MAX_ATTEMPTS]);
    if ($update->affected_rows === 0) {
        return null;
    }
    return run($db, 'SELECT * FROM email_queue WHERE claim = ?', [$claim])->get_result()->fetch_assoc();
}

/** False when the claim has expired and another worker has the e-mail now. */
function mark_sent(mysqli $db, array $email): bool
{
    return run($db, '
        UPDATE email_queue
           SET sent_at = NOW(), claim = NULL, claimed_until = NULL, last_error = NULL
         WHERE claim = ?
    ', [$email['claim']])->affected_rows === 1;
}

function mark_failed(mysqli $db, array $email, string $error): void
{
    // After the last try there is no next one. NULL plus an interval is NULL:
    // the row stays in the table to be read, and out of the search for good.
    $wait = WAIT_MINUTES[$email['attempts'] - 1] ?? null;
    run($db, '
        UPDATE email_queue
           SET next_try_at = NOW() + INTERVAL ? MINUTE, claim = NULL, claimed_until = NULL, last_error = ?
         WHERE claim = ?
    ', [$wait, mb_substr($error, 0, 500), $email['claim']]);
}

/** What the cron starts. Returns how many e-mails left. */
function work(mysqli $db, callable $send): int
{
    $sent = 0;
    while ($email = claim_next($db)) {
        try {
            $send($email);
        } catch (Throwable $error) {
            mark_failed($db, $email, $error->getMessage());
            continue;
        }
        // Outside the try: an e-mail that left is not a failed one, even if the
        // database goes away right now. It may then leave a second time, once
        // the claim expires. Twice is a nuisance, never is a lost customer.
        mark_sent($db, $email);
        $sent++;
    }
    return $sent;
}
