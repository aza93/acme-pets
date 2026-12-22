<?php

declare(strict_types=1);

// php worker.php: what one line of the crontab starts. A real worker would talk
// to the mail server here. This one writes down what left, for the test to count.
require __DIR__ . '/queue.php';

$db = connect();

$send = function (array $email) use ($db): void {
    if ($email['recipient'] === 'refused@example.com') {
        throw new RuntimeException('550 Mailbox unavailable');
    }
    run($db, 'INSERT INTO deliveries (email_id, worker) VALUES (?, ?)', [$email['id'], getmypid()]);
    usleep(2_000); // about what a mail server takes to answer
};

if (($argv[1] ?? '') !== 'naive') {
    work($db, $send);
    exit;
}

// The obvious version, only to show what it costs: read a row, then mark it.
$next = 'SELECT * FROM email_queue WHERE sent_at IS NULL AND claimed_until IS NULL ORDER BY next_try_at, id LIMIT 1';
while ($email = run($db, $next)->get_result()->fetch_assoc()) {
    run($db, 'UPDATE email_queue SET claimed_until = NOW() + INTERVAL 15 MINUTE WHERE id = ?', [$email['id']]);
    $send($email);
    run($db, 'UPDATE email_queue SET sent_at = NOW() WHERE id = ?', [$email['id']]);
}
