import { expect, it } from 'vitest';
import { pageWithin } from './pagination';

it.each([
  [undefined, 61, { page: 1, totalPages: 3 }],
  ['2', 61, { page: 2, totalPages: 3 }],
  // The list got shorter since the link was made.
  ['99', 61, { page: 3, totalPages: 3 }],
  ['99', 0, { page: 1, totalPages: 1 }],
  ['0', 61, { page: 1, totalPages: 3 }],
  ['-4', 61, { page: 1, totalPages: 3 }],
  ['abc', 61, { page: 1, totalPages: 3 }],
])('page %s of %i rows', (asked, total, expected) => {
  expect(pageWithin(asked, total, 30)).toEqual(expected);
});
