import { config as loadEnv } from 'dotenv';

loadEnv({ quiet: true });

const readString = (name: string, fallback: string): string => {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
};

const readNumber = (
  name: string,
  fallback: number,
  { min, max }: { min?: number; max?: number } = {},
): number => {
  const rawValue = process.env[name];

  if (!rawValue) {
    return fallback;
  }

  const parsedValue = Number(rawValue);

  if (!Number.isFinite(parsedValue)) {
    throw new Error(`${name} must be a valid number.`);
  }

  if (min !== undefined && parsedValue < min) {
    throw new Error(`${name} must be >= ${min}.`);
  }

  if (max !== undefined && parsedValue > max) {
    throw new Error(`${name} must be <= ${max}.`);
  }

  return parsedValue;
};

export interface AppEnv {
  host: string;
  port: number;
  cacheTtlMinutes: number;
  autoRefreshMinutes: number;
  requestTimeoutMs: number;
  requestRetryCount: number;
  maxArticlesPerSource: number;
  defaultNewsLimit: number;
  storagePath: string;
  nodeEnv: string;
}

export const env: AppEnv = {
  host: readString('HOST', '0.0.0.0'),
  port: readNumber('PORT', 3000, { min: 1, max: 65535 }),
  cacheTtlMinutes: readNumber('NEWS_CACHE_TTL_MINUTES', 15, { min: 1, max: 120 }),
  autoRefreshMinutes: readNumber('NEWS_AUTO_REFRESH_MINUTES', 15, { min: 15, max: 60 }),
  requestTimeoutMs: readNumber('NEWS_REQUEST_TIMEOUT_MS', 12000, { min: 1000, max: 60000 }),
  requestRetryCount: readNumber('NEWS_REQUEST_RETRY_COUNT', 2, { min: 0, max: 5 }),
  maxArticlesPerSource: readNumber('NEWS_MAX_ARTICLES_PER_SOURCE', 25, { min: 5, max: 100 }),
  defaultNewsLimit: readNumber('DEFAULT_NEWS_LIMIT', 25, { min: 1, max: 100 }),
  storagePath: readString('NEWS_STORAGE_PATH', 'data/news-cache.json'),
  nodeEnv: readString('NODE_ENV', 'development'),
};
