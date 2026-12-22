import { describe, expect, it } from 'vitest';
import { canonicalInboxKey, inboxHash, mailboxHash } from './inbox-key';

describe('one mailbox, one key', () => {
  it.each([
    ['Alice@Gmail.com ', 'alice@gmail.com'],
    ['a.l.i.c.e@gmail.com', 'alice@gmail.com'],
    ['alice+trial2@gmail.com', 'alice@gmail.com'],
    ['alice@googlemail.com', 'alice@gmail.com'],
    ['alice+shop@outlook.com', 'alice@outlook.com'],
    // One domain, written with its accent or the way mail servers read it.
    ['jose@España.es', 'jose@xn--espaa-rta.es'],
  ])('%s is %s', (typed, key) => {
    expect(canonicalInboxKey(typed)).toBe(key);
    expect(inboxHash(typed)).toBe(inboxHash(key));
  });

  it.each([
    // Only Gmail ignores the dots.
    ['alice.martin@outlook.com', 'alice.martin@outlook.com'],
    // An alias of a company can be a mailbox of its own.
    ['team+billing@acme.com', 'team+billing@acme.com'],
    ['+@gmail.com', '+@gmail.com'],
    ['not an address', 'not an address'],
  ])('%s stays %s', (typed, key) => {
    expect(canonicalInboxKey(typed)).toBe(key);
  });
});

it('the aliases of a company are two accounts, but fill one mailbox', () => {
  expect(inboxHash('ann+1@acme.com')).not.toBe(inboxHash('ann+2@acme.com'));
  expect(mailboxHash('ann+1@acme.com')).toBe(mailboxHash('ann+2@acme.com'));
  expect(mailboxHash('ann@acme.com')).toBe(mailboxHash('ann+2@acme.com'));
  expect(mailboxHash('ann@acme.com')).not.toBe(mailboxHash('ann@acme.org'));
});
