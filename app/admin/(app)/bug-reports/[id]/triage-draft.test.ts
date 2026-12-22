import { beforeEach, expect, it, vi } from 'vitest';
import { keepDraft, readDraft, type Triage } from './triage-draft';

const LOADED: Triage = { status: 'new', severity: 'high', adminNote: '' };
const TYPED: Triage = { ...LOADED, adminNote: 'One invoice breaks the list' };

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  return () => vi.unstubAllGlobals();
});

it('gives back what was typed on this report, and on no other', () => {
  keepDraft('report-1', LOADED, TYPED);
  expect(readDraft('report-1', LOADED)).toEqual(TYPED);
  expect(readDraft('report-2', LOADED)).toBeNull();
});

it('keeps quiet when someone changed the report meanwhile', () => {
  keepDraft('report-1', LOADED, TYPED);
  expect(readDraft('report-1', { ...LOADED, status: 'fixed' })).toBeNull();
});

it('forgets a note that was saved, or typed and deleted', () => {
  keepDraft('report-1', LOADED, TYPED);
  keepDraft('report-1', TYPED, TYPED);
  expect(readDraft('report-1', LOADED)).toBeNull();
});

it('does without storage', () => {
  vi.stubGlobal('window', { get sessionStorage(): Storage { throw new Error('denied'); } });
  expect(() => keepDraft('report-1', LOADED, TYPED)).not.toThrow();
  expect(readDraft('report-1', LOADED)).toBeNull();
});
