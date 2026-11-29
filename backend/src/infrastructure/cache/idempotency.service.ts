import Redis from 'ioredis';
import { defaultCentralConfig } from '../../config/env';

export class IdempotencyService {
  private redisClient: Redis | null = null;
  private memoryStore: Map<string, number> = new Map();
  private cleanupTimer: NodeJS.Timeout | null = null;
  private isRedisConnected: boolean = false;
  private redisInitAttempted: boolean = false;

  constructor() {
    this.startMemoryCleanup();
    if (defaultCentralConfig.REDIS_ENABLED) {
      this.initRedis();
    }
  }

  private initRedis(): void {
    if (this.redisInitAttempted) return;
    this.redisInitAttempted = true;

    try {
      this.redisClient = new Redis(defaultCentralConfig.REDIS_URL, {
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        lazyConnect: true,
      });

      this.redisClient.on('connect', () => {
        this.isRedisConnected = true;
      });

      this.redisClient.on('error', () => {
        this.isRedisConnected = false;
      });

      this.redisClient.on('close', () => {
        this.isRedisConnected = false;
      });

      this.redisClient.connect().catch(() => {
        this.isRedisConnected = false;
      });
    } catch {
      this.isRedisConnected = false;
    }
  }

  private startMemoryCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, expiry] of this.memoryStore.entries()) {
        if (expiry <= now) {
          this.memoryStore.delete(key);
        }
      }
    }, 60000);

    if (this.cleanupTimer && typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Checks whether eventId is unique and locks it with a TTL.
   * Returns true if event is NEW (unique and recorded).
   * Returns false if event is a DUPLICATE (already processed).
   */
  async checkAndSet(
    eventId: string,
    ttlSeconds: number = defaultCentralConfig.IDEMPOTENCY_TTL_SECONDS
  ): Promise<boolean> {
    if (!eventId || typeof eventId !== 'string' || eventId.trim() === '') {
      return false;
    }

    const key = `webhook:processed:${eventId.trim()}`;

    if (this.redisClient && this.isRedisConnected) {
      try {
        const result = await this.redisClient.set(key, '1', 'EX', ttlSeconds, 'NX');
        return result === 'OK';
      } catch {
        return this.checkAndSetMemory(key, ttlSeconds);
      }
    }

    return this.checkAndSetMemory(key, ttlSeconds);
  }

  private checkAndSetMemory(key: string, ttlSeconds: number): boolean {
    const now = Date.now();
    const existingExpiry = this.memoryStore.get(key);

    if (existingExpiry && existingExpiry > now) {
      return false;
    }

    this.memoryStore.set(key, now + ttlSeconds * 1000);
    return true;
  }

  async isDuplicate(eventId: string): Promise<boolean> {
    if (!eventId || typeof eventId !== 'string' || eventId.trim() === '') return false;
    const key = `webhook:processed:${eventId.trim()}`;

    if (this.redisClient && this.isRedisConnected) {
      try {
        const exists = await this.redisClient.exists(key);
        return exists === 1;
      } catch {
        return this.isDuplicateMemory(key);
      }
    }

    return this.isDuplicateMemory(key);
  }

  private isDuplicateMemory(key: string): boolean {
    const now = Date.now();
    const expiry = this.memoryStore.get(key);
    return Boolean(expiry && expiry > now);
  }

  async clear(): Promise<void> {
    this.memoryStore.clear();
    if (this.redisClient && this.isRedisConnected) {
      try {
        const keys = await this.redisClient.keys('webhook:processed:*');
        if (keys.length > 0) {
          await this.redisClient.del(...keys);
        }
      } catch {
        // Ignore test flush errors
      }
    }
  }

  async close(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }

    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch {
        // Ignore disconnect errors
      }
      this.redisClient = null;
      this.isRedisConnected = false;
    }
  }

  getStatus(): { backend: 'redis' | 'in-memory'; memorySize: number } {
    return {
      backend: this.redisClient && this.isRedisConnected ? 'redis' : 'in-memory',
      memorySize: this.memoryStore.size,
    };
  }
}

export const idempotencyService = new IdempotencyService();
