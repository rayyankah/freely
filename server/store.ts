import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { env } from './env.js';

/** The few storage commands Freely needs. Production uses Upstash Redis over REST; local runs use a JSON file. */
export interface Store {
  readonly kind: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  /** Sets the key only if it has no value yet, and returns the value it has now. */
  setOnce(key: string, value: string): Promise<string>;
  del(key: string): Promise<void>;
  incr(key: string, ttlSeconds?: number): Promise<number>;
  rpush(key: string, value: string): Promise<number>;
  lrange(key: string): Promise<string[]>;
  llen(key: string): Promise<number>;
}

type Data = Record<string, { v: string | string[]; exp?: number }>;

export class MemoryStore implements Store {
  readonly kind: string = 'memory';
  protected data: Data = {};

  protected alive(key: string) {
    const item = this.data[key];
    if (!item) return undefined;
    if (item.exp && item.exp < Date.now()) {
      delete this.data[key];
      return undefined;
    }
    return item;
  }
  protected changed(): void {}

  async get(key: string) {
    const item = this.alive(key);
    return typeof item?.v === 'string' ? item.v : null;
  }
  async set(key: string, value: string, ttlSeconds?: number) {
    this.data[key] = { v: value, exp: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined };
    this.changed();
  }
  async setOnce(key: string, value: string) {
    const item = this.alive(key);
    if (typeof item?.v === 'string') return item.v;
    this.data[key] = { v: value };
    this.changed();
    return value;
  }
  async del(key: string) {
    delete this.data[key];
    this.changed();
  }
  async incr(key: string, ttlSeconds?: number) {
    const item = this.alive(key);
    const next = (typeof item?.v === 'string' ? Number(item.v) || 0 : 0) + 1;
    this.data[key] = { v: String(next), exp: item?.exp ?? (ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined) };
    this.changed();
    return next;
  }
  async rpush(key: string, value: string) {
    const item = this.alive(key);
    const list = Array.isArray(item?.v) ? item.v : [];
    list.push(value);
    this.data[key] = { v: list, exp: item?.exp };
    this.changed();
    return list.length;
  }
  async lrange(key: string) {
    const item = this.alive(key);
    return Array.isArray(item?.v) ? item.v.slice() : [];
  }
  async llen(key: string) {
    const item = this.alive(key);
    return Array.isArray(item?.v) ? item.v.length : 0;
  }
}

export class FileStore extends MemoryStore {
  readonly kind = 'file';
  constructor(private path: string) {
    super();
    if (existsSync(path)) {
      try {
        this.data = JSON.parse(readFileSync(path, 'utf8')) as Data;
      } catch {
        this.data = {};
      }
    }
  }
  protected changed(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(this.data));
  }
}

export class UpstashStore implements Store {
  readonly kind = 'upstash';
  constructor(
    private url: string,
    private token: string,
  ) {}

  private async run<T>(...command: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(command),
    });
    const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
    if (!res.ok || body.error) throw new Error(`Storage error: ${body.error ?? res.status}`);
    return body.result as T;
  }

  async get(key: string) {
    return (await this.run<string | null>('GET', key)) ?? null;
  }
  async set(key: string, value: string, ttlSeconds?: number) {
    if (ttlSeconds) await this.run('SET', key, value, 'EX', ttlSeconds);
    else await this.run('SET', key, value);
  }
  async setOnce(key: string, value: string) {
    await this.run('SET', key, value, 'NX');
    return (await this.get(key)) ?? value;
  }
  async del(key: string) {
    await this.run('DEL', key);
  }
  async incr(key: string, ttlSeconds?: number) {
    const n = await this.run<number>('INCR', key);
    if (n === 1 && ttlSeconds) await this.run('EXPIRE', key, ttlSeconds);
    return n;
  }
  async rpush(key: string, value: string) {
    return this.run<number>('RPUSH', key, value);
  }
  async lrange(key: string) {
    return this.run<string[]>('LRANGE', key, 0, -1);
  }
  async llen(key: string) {
    return this.run<number>('LLEN', key);
  }
}

let shared: Store | undefined;

export function getStore(): Store {
  if (shared) return shared;
  const url = env('KV_REST_API_URL') ?? env('UPSTASH_REDIS_REST_URL');
  const token = env('KV_REST_API_TOKEN') ?? env('UPSTASH_REDIS_REST_TOKEN');
  if (url && token) shared = new UpstashStore(url, token);
  else if (process.env.VERCEL) shared = new MemoryStore();
  else shared = new FileStore(resolve(process.cwd(), '.data', 'store.json'));
  return shared;
}

export function setStoreForTests(store: Store): void {
  shared = store;
}
