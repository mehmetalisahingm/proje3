import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { NewsCacheSnapshot } from './news-types';

export interface NewsCacheStore {
  load(): Promise<NewsCacheSnapshot | undefined>;
  save(snapshot: NewsCacheSnapshot): Promise<void>;
  getStoragePath(): string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isSnapshot = (value: unknown): value is NewsCacheSnapshot => {
  if (!isObject(value)) {
    return false;
  }

  return (
    typeof value.refreshedAt === 'string' &&
    typeof value.expiresAt === 'string' &&
    Array.isArray(value.items) &&
    Array.isArray(value.sourceStatus)
  );
};

export class JsonNewsCacheStore implements NewsCacheStore {
  constructor(private readonly storagePath: string) {}

  async load(): Promise<NewsCacheSnapshot | undefined> {
    try {
      const fileContents = await readFile(this.storagePath, 'utf8');
      const parsedValue = JSON.parse(fileContents) as unknown;
      return isSnapshot(parsedValue) ? parsedValue : undefined;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined;
      }

      throw error;
    }
  }

  async save(snapshot: NewsCacheSnapshot): Promise<void> {
    await mkdir(dirname(this.storagePath), { recursive: true });
    await writeFile(this.storagePath, JSON.stringify(snapshot, null, 2), 'utf8');
  }

  getStoragePath(): string {
    return this.storagePath;
  }
}
