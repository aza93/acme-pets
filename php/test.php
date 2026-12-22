<?php

declare(strict_types=1);

// docker compose -f php/compose.yml run --rm --build test
require __DIR__ . '/queue.php';

const EMAILS = 300;
const WORKERS = 4;

$db = connect();
$failed = false;

function check(string $what, bool $holds): void
{
    global $failed;
    echo $holds ? '  ok    ' : '  FAIL  ', $what, "\n";
    $failed = $failed || !$holds;
}

function fill_queue(mysqli $db, string ...$recipients): void
{
    run($db, 'DELETE FROM email_queue');
    run($db, 'DELETE FROM deliveries');
    foreach ($recipients as $recipient) {
        run($db, "INSERT INTO email_queue (recipient, subject, body) VALUES (?, 'Your order has shipped', '...')", [$recipient]);
    }
}

/** Starts them together, like the same line in the crontab of several servers. */
function start_workers(int $count, string ...$arguments): void
{
    $workers = [];
    for ($i = 0; $i < $count; $i++) {
        $workers[] = proc_open(['php', __DIR__ . '/worker.php', ...$arguments], [2 => STDERR], $pipes);
    }
    foreach ($workers as $worker) {
        if (proc_close($worker) !== 0) {
            throw new RuntimeException('A worker stopped on an error.');
        }
    }
}

/** What left: how many e-mails, how many of them twice or more, from how many workers. */
function deliveries(mysqli $db): array
{
    return run($db, '
        SELECT COUNT(DISTINCT email_id) AS emails,
               (SELECT COUNT(*) FROM (SELECT 1 FROM deliveries GROUP BY email_id HAVING COUNT(*) > 1) AS again) AS twice,
               COUNT(DISTINCT worker) AS workers
          FROM deliveries
    ')->get_result()->fetch_assoc();
}

$only = fn (mysqli $db): array => run($db, 'SELECT * FROM email_queue')->get_result()->fetch_assoc();
$customers = array_map(fn (int $i): string => "customer$i@example.com", range(1, EMAILS));

echo WORKERS, ' workers start together on ', EMAILS, " e-mails\n";
fill_queue($db, ...$customers);
start_workers(WORKERS);
$left = deliveries($db);
check('every e-mail left', $left['emails'] === EMAILS);
check('none left twice', $left['twice'] === 0);
check('the workers shared the queue', $left['workers'] === WORKERS);

echo "A worker dies with an e-mail in hand\n";
fill_queue($db, 'customer@example.com');
$lost = claim_next($db);
check('nobody else takes it while its claim runs', claim_next($db) === null);
run($db, 'UPDATE email_queue SET claimed_until = NOW() - INTERVAL 1 SECOND');
$taken = claim_next($db);
check('the next worker takes it once the claim has expired', $taken !== null && $taken['id'] === $lost['id']);
check('the first one, back from the dead, can no longer close it', mark_sent($db, $lost) === false);
check('the second one can', mark_sent($db, $taken) === true);

echo "The mail server refuses an e-mail\n";
fill_queue($db, 'refused@example.com');
start_workers(1);
$waits = run($db, 'SELECT TIMESTAMPDIFF(MINUTE, NOW(), next_try_at + INTERVAL 5 SECOND) AS minutes FROM email_queue')->get_result()->fetch_assoc();
check('it waits 15 minutes, with the reason', $waits['minutes'] === 15 && $only($db)['last_error'] === '550 Mailbox unavailable');
for ($i = 0; $i < 10; $i++) {
    run($db, 'UPDATE email_queue SET next_try_at = NOW() WHERE next_try_at IS NOT NULL');
    start_workers(1);
}
$given_up = $only($db);
check('it is given up after ' . MAX_ATTEMPTS . ' tries, and stays there to be read', $given_up['attempts'] === MAX_ATTEMPTS && $given_up['next_try_at'] === null && $given_up['sent_at'] === null);

echo "An e-mail kills its worker every time\n";
fill_queue($db, 'customer@example.com');
for ($deaths = 0; $deaths < 10 && claim_next($db) !== null; $deaths++) {
    run($db, 'UPDATE email_queue SET claimed_until = NOW() - INTERVAL 1 SECOND');
}
check('it is given up too, instead of killing them all day', $deaths === MAX_ATTEMPTS);

echo "For comparison, the obvious version: read a row, then mark it as taken\n";
fill_queue($db, ...$customers);
start_workers(WORKERS, 'naive');
echo '        ', deliveries($db)['twice'], ' of the ', EMAILS, " e-mails left twice or more\n";

exit($failed ? 1 : 0);
