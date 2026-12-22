import { execFileSync } from 'node:child_process';
import Redis from 'ioredis';

export const APP_URL = 'http://localhost:4610';
export const MAILPIT_URL = 'http://localhost:8046';

export default async function setup(): Promise<void> {
  const answers = await fetch(APP_URL).then((response) => response.ok, () => false);
  if (!answers) throw new Error(`Nothing answers on ${APP_URL}. Start the app first: yarn dev`);
  // Every run starts from the same data. The seed refuses a remote database.
  execFileSync('node_modules/.bin/tsx', ['prisma/seed.ts'], { stdio: 'inherit' });
  // And with no request counted yet: the limits last an hour, a run a few seconds.
  const redis = new Redis('redis://localhost:6391');
  await redis.flushdb();
  redis.disconnect();
}
