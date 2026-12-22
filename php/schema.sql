CREATE TABLE email_queue (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  recipient VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  -- NULL once the e-mail is given up.
  next_try_at DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
  -- One value per claim, not per worker: a worker that comes back too late
  -- cannot be taken for the one that replaced it.
  claim CHAR(16) NULL,
  claimed_until DATETIME NULL,
  sent_at DATETIME NULL,
  last_error VARCHAR(500) NULL,
  UNIQUE KEY claim (claim),
  -- In the order of the search: what is left to send, the oldest first.
  KEY due (sent_at, next_try_at, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- Only for the test: what really left, and which worker sent it.
CREATE TABLE deliveries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email_id INT UNSIGNED NOT NULL,
  worker INT UNSIGNED NOT NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
