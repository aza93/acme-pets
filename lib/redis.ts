import IoRedis, { RedisOptions } from 'ioredis';
import { Redis as UpstashRedis } from '@upstash/redis';
import { logger } from './logger';

// Unified Redis client interface used across the app. Both backends (Upstash
// REST for serverless and ioredis TCP for local Docker) implement this.
export interface RedisClient {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options?: { px?: number; ex?: number; nx?: boolean; xx?: boolean },
  ): Promise<'OK' | null>;
  setex(key: string, seconds: number, value: string): Promise<'OK'>;
  del(key: string): Promise<number>;
  exists(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
  flushdb(): Promise<'OK'>;
  ping(): Promise<string>;
}

type Backend = 'upstash' | 'ioredis' | 'none';

let backend: Backend = 'none';
let client: RedisClient | null = null;
let ioredisStatus: string = 'unknown';
let ioredisInstance: IoRedis | null = null;

// ============================================
// Upstash adapter (REST, stateless, serverless-friendly)
// ============================================

class UpstashAdapter implements RedisClient {
  constructor(private readonly redis: UpstashRedis) {}

  async get(key: string): Promise<string | null> {
    // `@upstash/redis` auto-deserializes JSON-shaped responses, so a value
    // stored as `JSON.stringify({ foo: 1 })` comes back as `{ foo: 1 }`.
    // Calling `String(...)` on that object yields `"[object Object]"` and
    // crashes downstream `JSON.parse` (cf. 2FA challenge rejection
    // `malformed_payload_json` Sentry Issue 2026-05-20). Re-encode objects
    // back to JSON so callers always receive a string they can `JSON.parse`.
    const value = await this.redis.get<unknown>(key);
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value;
    return JSON.stringify(value);
  }

  async set(
    key: string,
    value: string,
    options?: { px?: number; ex?: number; nx?: boolean; xx?: boolean },
  ): Promise<'OK' | null> {
    // Upstash's SET typing uses a discriminated union we don't need to model
    // exhaustively. The runtime accepts the options bag verbatim.
    const result = await (this.redis as unknown as {
      set: (k: string, v: string, o?: unknown) => Promise<string | null>;
    }).set(key, value, options);
    return result === 'OK' ? 'OK' : null;
  }

  async setex(key: string, seconds: number, value: string): Promise<'OK'> {
    await this.redis.setex(key, seconds, value);
    return 'OK';
  }

  async del(key: string): Promise<number> {
    return this.redis.del(key);
  }

  async exists(key: string): Promise<number> {
    return this.redis.exists(key);
  }

  async incr(key: string): Promise<number> {
    return this.redis.incr(key);
  }

  async expire(key: string, seconds: number): Promise<number> {
    const result = await this.redis.expire(key, seconds);
    return Number(result);
  }

  async ttl(key: string): Promise<number> {
    return this.redis.ttl(key);
  }

  async flushdb(): Promise<'OK'> {
    await this.redis.flushdb();
    return 'OK';
  }

  async ping(): Promise<string> {
    return this.redis.ping();
  }
}

// ============================================
// ioredis adapter (TCP, used by local Docker)
// ============================================

class IoredisAdapter implements RedisClient {
  constructor(private readonly redis: IoRedis) {}

  async get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(
    key: string,
    value: string,
    options?: { px?: number; ex?: number; nx?: boolean; xx?: boolean },
  ): Promise<'OK' | null> {
    if (!options) {
      const result = await this.redis.set(key, value);
      return result === 'OK' ? 'OK' : null;
    }
    // Translate the options bag into ioredis positional arguments.
    const args: (string | number)[] = [];
    if (options.px !== undefined) args.push('PX', options.px);
    if (options.ex !== undefined) args.push('EX', options.ex);
    if (options.nx) args.push('NX');
    if (options.xx) args.push('XX');
    // ioredis types are over-restrictive on positional args; this matches the
    // SET ... [PX|EX] [NX|XX] redis protocol exactly.
    const result = await (this.redis.set as unknown as (
      ...a: (string | number)[]
    ) => Promise<string | null>)(key, value, ...args);
    return result === 'OK' ? 'OK' : null;
  }

  async setex(key: string, seconds: number, value: string): Promise<'OK'> {
    await this.redis.setex(key, seconds, value);
    return 'OK';
  }

  async del(key: string): Promise<number> {
    return this.redis.del(key);
  }

  async exists(key: string): Promise<number> {
    return this.redis.exists(key);
  }

  async incr(key: string): Promise<number> {
    return this.redis.incr(key);
  }

  async expire(key: string, seconds: number): Promise<number> {
    return this.redis.expire(key, seconds);
  }

  async ttl(key: string): Promise<number> {
    return this.redis.ttl(key);
  }

  async flushdb(): Promise<'OK'> {
    return this.redis.flushdb();
  }

  async ping(): Promise<string> {
    return this.redis.ping();
  }
}

// ============================================
// Initialization — Upstash first, ioredis fallback
// ============================================

const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const tcpUrl = process.env.REDIS_URL;

if (upstashUrl && upstashToken) {
  try {
    const upstash = new UpstashRedis({ url: upstashUrl, token: upstashToken });
    client = new UpstashAdapter(upstash);
    backend = 'upstash';
    logger.info('REDIS', `Backend selected: upstash (REST) - host: ${maskUrl(upstashUrl)}`);
  } catch (error) {
    logger.error(
      'REDIS',
      'Failed to initialize Upstash client',
      error instanceof Error ? error : new Error(String(error)),
    );
  }
} else if (tcpUrl) {
  try {
    const redisOptions: RedisOptions = {
      // In-flight commands fail fast (and callers fall back or fail-closed)
      // without ever tearing down the client itself.
      maxRetriesPerRequest: 3,
      // Never give up: returning null would make ioredis emit 'end' and stop
      // reconnecting for the whole lifetime of the process, so a one-second
      // Redis blip would permanently degrade the instance. Retry forever with
      // a capped backoff instead.
      retryStrategy: (times) => {
        const delay = Math.min(times * 200, 5000);
        // Keep the logs readable: every attempt for the first few, then one
        // line per minute of downtime (a 5000ms cap means ~12 attempts/min).
        if (times <= 5 || times % 12 === 0) {
          logger.info('REDIS', `Retrying connection in ${delay}ms (attempt ${times})`);
        }
        return delay;
      },
      enableOfflineQueue: true,
      connectTimeout: 10000,
      commandTimeout: 5000,
    };
    if (process.env.NODE_ENV === 'production' && tcpUrl.includes('upstash')) {
      Object.assign(redisOptions, { tls: {}, family: 6 });
    }

    ioredisInstance = new IoRedis(tcpUrl, redisOptions);
    client = new IoredisAdapter(ioredisInstance);
    backend = 'ioredis';

    ioredisInstance.on('connect', () => {
      ioredisStatus = 'connect';
      logger.info('REDIS', 'Connected successfully');
    });
    ioredisInstance.on('ready', () => {
      ioredisStatus = 'ready';
      logger.info('REDIS', 'Ready to accept commands');
    });
    ioredisInstance.on('error', (err) => {
      logger.error('REDIS', 'Connection error', err);
    });
    ioredisInstance.on('close', () => {
      ioredisStatus = 'close';
      logger.info('REDIS', 'Connection closed');
    });
    ioredisInstance.on('reconnecting', (delay: number) => {
      logger.info('REDIS', `Reconnecting in ${delay}ms`);
    });
    ioredisInstance.on('end', () => {
      ioredisStatus = 'end';
      logger.info('REDIS', 'Connection ended');
    });

    logger.info('REDIS', `Backend selected: ioredis (TCP) - host: ${maskUrl(tcpUrl)}`);
  } catch (error) {
    logger.error(
      'REDIS',
      'Failed to initialize ioredis client',
      error instanceof Error ? error : new Error(String(error)),
    );
  }
} else {
  logger.warn(
    'REDIS',
    'No Redis credentials found (set UPSTASH_REDIS_REST_URL+TOKEN for serverless or REDIS_URL for TCP). Cache and rate-limit will fail-closed in production.',
  );
}

// ============================================
// Public API
// ============================================

export const redis: RedisClient | null = client;

export function getRedisBackend(): Backend {
  return backend;
}

export const isRedisAvailable = (): boolean => {
  if (!client) return false;
  // Upstash REST is stateless — if the client was constructed, treat it as
  // available. Network failures surface as exceptions on each call, which
  // consumers already catch.
  if (backend === 'upstash') return true;
  // ioredis only accepts commands once the socket is ready.
  return ioredisStatus === 'ready';
};

// Health probe used by /api/health and observability tooling.
export async function pingRedis(): Promise<{ ok: boolean; backend: Backend; latencyMs: number; error?: string }> {
  if (!client) {
    return { ok: false, backend, latencyMs: 0, error: 'no client' };
  }
  const start = Date.now();
  try {
    const reply = await client.ping();
    const latencyMs = Date.now() - start;
    const ok = reply === 'PONG' || reply === 'pong';
    if (!ok) {
      logger.warn('REDIS', `Ping returned unexpected reply: ${reply}`);
    }
    return { ok, backend, latencyMs };
  } catch (error) {
    const latencyMs = Date.now() - start;
    const message = error instanceof Error ? error.message : String(error);
    logger.error('REDIS', 'Ping failed', error instanceof Error ? error : new Error(message));
    return { ok: false, backend, latencyMs, error: message };
  }
}

// Mask credentials when logging connection strings (Upstash URL contains the
// token, ioredis URL may contain auth).
function maskUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.password) url.password = '***';
    if (url.username) url.username = '***';
    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      const parts = url.hostname.split('.');
      url.hostname = parts.length > 2 ? `***.${parts.slice(-2).join('.')}` : '***';
    }
    return url.toString();
  } catch {
    return value.replace(/:[^:@/]+@/, ':***@');
  }
}
