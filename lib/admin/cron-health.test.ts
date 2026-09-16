import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CRON_REGISTRY } from './cron-health';

// The health page can only report on jobs it knows about. These tests are the
// reason it cannot silently fall out of date: a cron added to vercel.json but
// not to the registry would never appear on /admin/sante — invisible in the
// exact way the Google Ads conversion was invisible for 17 days.

const repoRoot = path.resolve(__dirname, '..', '..');

function declaredCrons(): { slug: string; schedule: string }[] {
  const raw = fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8');
  const parsed = JSON.parse(raw) as { crons?: { path: string; schedule: string }[] };
  return (parsed.crons ?? []).map((entry) => ({
    slug: entry.path.replace('/api/crons/', ''),
    schedule: entry.schedule,
  }));
}

function routeSlugs(): string[] {
  const cronsDir = path.join(repoRoot, 'app', 'api', 'crons');
  return fs
    .readdirSync(cronsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => fs.existsSync(path.join(cronsDir, entry.name, 'route.ts')))
    .map((entry) => entry.name);
}

describe('cron registry parity', () => {
  it('keeps the morning daily sequence in chronological order', () => {
    const start = CRON_REGISTRY.findIndex((entry) => entry.slug === 'beta-transition');
    const end = CRON_REGISTRY.findIndex((entry) => entry.slug === 'trial-start-reminder');
    const minutes = CRON_REGISTRY.slice(start, end + 1).map((entry) => {
      const [minute, hour] = entry.schedule.split(' ').map(Number);
      return hour * 60 + minute;
    });
    expect(minutes).toHaveLength(10);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
  });

  it('lists every cron declared in vercel.json', () => {
    const known = new Set(CRON_REGISTRY.map((c) => c.slug));
    const missing = declaredCrons()
      .map((c) => c.slug)
      .filter((slug) => !known.has(slug));
    expect(missing, 'crons scheduled on Vercel but absent from CRON_REGISTRY').toEqual([]);
  });

  it('mirrors the schedule of every declared cron', () => {
    const bySlug = new Map(CRON_REGISTRY.map((c) => [c.slug, c]));
    const drifted = declaredCrons()
      .filter((declared) => {
        const known = bySlug.get(declared.slug);
        return known && known.schedule !== declared.schedule;
      })
      .map((declared) => declared.slug);
    expect(drifted, 'schedule changed in vercel.json but not in CRON_REGISTRY').toEqual([]);
  });

  it('flags as unscheduled exactly the registered crons vercel.json does not schedule', () => {
    const declared = new Set(declaredCrons().map((c) => c.slug));
    const mismatched = CRON_REGISTRY.filter(
      (c) => declared.has(c.slug) === Boolean(c.unscheduled),
    ).map((c) => c.slug);
    expect(mismatched, 'registry `unscheduled` flag disagrees with vercel.json').toEqual([]);
  });

  it('has a route on disk for every registered cron', () => {
    const routes = new Set(routeSlugs());
    const orphans = CRON_REGISTRY.filter((c) => !routes.has(c.slug)).map((c) => c.slug);
    expect(orphans, 'registered cron with no app/api/crons/<slug>/route.ts').toEqual([]);
  });

  it('registers every cron route that exists on disk', () => {
    const known = new Set(CRON_REGISTRY.map((c) => c.slug));
    const unregistered = routeSlugs().filter((slug) => !known.has(slug));
    expect(unregistered, 'cron route with no CRON_REGISTRY entry').toEqual([]);
  });

  it('never schedules a cron whose route is missing', () => {
    const routes = new Set(routeSlugs());
    const dead = declaredCrons()
      .map((c) => c.slug)
      .filter((slug) => !routes.has(slug));
    expect(dead, 'vercel.json schedules a path that would 404 on every run').toEqual([]);
  });

  it('gives every scheduled cron a non-zero silence tolerance', () => {
    const bad = CRON_REGISTRY.filter((c) => !c.unscheduled && c.maxSilenceHours <= 0).map((c) => c.slug);
    expect(bad, 'a scheduled cron with no tolerance would always read as late').toEqual([]);
  });

  it('uses unique slugs', () => {
    const slugs = CRON_REGISTRY.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
