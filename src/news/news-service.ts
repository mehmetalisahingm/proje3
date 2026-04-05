import Parser from 'rss-parser';

import { env } from '../config/env';
import type { HttpClient } from '../lib/http-client';
import { ResilientHttpClient } from '../lib/http-client';
import {
  buildBriefing,
  buildTrendPoints,
  clusterArticles,
} from './news-analysis';
import { JsonNewsCacheStore, type NewsCacheStore } from './news-cache-store';
import { dedupeArticles, normalizeFeedItem } from './news-normalizer';
import { NEWS_SOURCES } from './news-sources';
import type {
  BaseNewsFilters,
  BriefingFilters,
  BriefingResult,
  NewsCacheSnapshot,
  NewsFilters,
  NewsListResult,
  NewsService,
  NewsServiceStatus,
  NewsSourceDefinition,
  NormalizedArticle,
  SourceSyncResult,
  StoryCluster,
  StoryFilters,
  StoryListResult,
  TrendFilters,
  TrendResult,
} from './news-types';
import { AUTO_REFRESH_INTERVAL_OPTIONS as AUTO_REFRESH_OPTIONS } from './news-types';

interface ParsedFeedItem {
  [key: string]: unknown;
}

interface ParsedFeed {
  items?: ParsedFeedItem[];
}

interface RssNewsServiceOptions {
  sources?: NewsSourceDefinition[];
  httpClient?: HttpClient;
  cacheStore?: NewsCacheStore;
  cacheTtlMinutes?: number;
  autoRefreshMinutes?: number;
  maxArticlesPerSource?: number;
}

const parseCsv = (value?: string[]): Set<string> | undefined =>
  value && value.length > 0 ? new Set(value.map((item) => item.toLowerCase())) : undefined;

const filterArticles = (
  articles: NormalizedArticle[],
  filters: BaseNewsFilters,
): NormalizedArticle[] => {
  const sourceFilter = parseCsv(filters.sources);
  const categoryFilter = parseCsv(filters.categories);
  const query = filters.q?.trim().toLowerCase();
  const fromTime = filters.from ? new Date(filters.from).getTime() : undefined;
  const toTime = filters.to ? new Date(filters.to).getTime() : undefined;
  const sinceTime =
    filters.hours !== undefined ? Date.now() - filters.hours * 60 * 60 * 1000 : undefined;

  return articles.filter((article) => {
    const publishedTime = new Date(article.publishedAt).getTime();

    if (sourceFilter && !sourceFilter.has(article.sourceId.toLowerCase())) {
      return false;
    }

    if (
      categoryFilter &&
      !article.categories.some((category) => categoryFilter.has(category.toLowerCase()))
    ) {
      return false;
    }

    if (query) {
      const haystack = `${article.title} ${article.summary} ${article.keywords.join(' ')}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }

    if (fromTime !== undefined && publishedTime < fromTime) {
      return false;
    }

    if (toTime !== undefined && publishedTime > toTime) {
      return false;
    }

    if (sinceTime !== undefined && publishedTime < sinceTime) {
      return false;
    }

    return true;
  });
};

const paginate = <T>(items: T[], offset: number, limit: number): T[] =>
  items.slice(offset, offset + limit);

const trimStoryArticles = (stories: StoryCluster[], includeArticles: number): StoryCluster[] =>
  stories.map((story) => ({
    ...story,
    articles: story.articles.slice(0, includeArticles),
  }));

const deriveTimeframeHours = (filters: BaseNewsFilters, fallbackHours: number): number => {
  if (filters.hours !== undefined) {
    return filters.hours;
  }

  if (filters.from && filters.to) {
    const diffMs = new Date(filters.to).getTime() - new Date(filters.from).getTime();
    return Math.max(1, Math.round(diffMs / (60 * 60 * 1000)));
  }

  return fallbackHours;
};

export class RssNewsService implements NewsService {
  private readonly sources: NewsSourceDefinition[];
  private readonly parser: Parser<ParsedFeed, ParsedFeedItem>;
  private readonly httpClient: HttpClient;
  private readonly cacheStore: NewsCacheStore;
  private readonly cacheTtlMs: number;
  private readonly availableAutoRefreshMinutes = [...AUTO_REFRESH_OPTIONS];
  private autoRefreshMs: number;
  private readonly maxArticlesPerSource: number;
  private cache?: NewsCacheSnapshot;
  private refreshPromise?: Promise<NewsCacheSnapshot>;
  private autoRefreshTimer?: ReturnType<typeof setInterval>;
  private nextRefreshAt?: string;
  private initialized = false;

  constructor(options: RssNewsServiceOptions = {}) {
    this.sources = options.sources ?? NEWS_SOURCES;
    this.httpClient =
      options.httpClient ??
      new ResilientHttpClient({
        timeoutMs: env.requestTimeoutMs,
        retryCount: env.requestRetryCount,
      });
    this.cacheStore =
      options.cacheStore ?? new JsonNewsCacheStore(env.storagePath);
    this.cacheTtlMs = (options.cacheTtlMinutes ?? env.cacheTtlMinutes) * 60 * 1000;
    this.autoRefreshMs =
      this.validateAutoRefreshMinutes(options.autoRefreshMinutes ?? env.autoRefreshMinutes) *
      60 *
      1000;
    this.maxArticlesPerSource = options.maxArticlesPerSource ?? env.maxArticlesPerSource;
    this.parser = new Parser({
      customFields: {
        item: [
          ['media:content', 'mediaContent', { keepArray: true }],
          ['media:thumbnail', 'mediaThumbnail', { keepArray: true }],
          ['content:encoded', 'contentEncoded'],
          ['dc:creator', 'dcCreator'],
        ],
      },
    });
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    this.initialized = true;

    try {
      const snapshot = await this.cacheStore.load();
      if (snapshot) {
        this.cache = snapshot;
      }
    } catch {
      // Ignore corrupted or unavailable persisted cache and continue live operation.
    }

    this.restartAutoRefresh();
  }

  async dispose(): Promise<void> {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = undefined;
    }

    this.nextRefreshAt = undefined;
  }

  getAvailableSources(): NewsSourceDefinition[] {
    return this.sources;
  }

  getStatus(): NewsServiceStatus {
    return {
      sourceCount: this.sources.length,
      cachedArticleCount: this.cache?.items.length ?? 0,
      lastRefreshAt: this.cache?.refreshedAt,
      cacheExpiresAt: this.cache?.expiresAt,
      storagePath: this.cacheStore.getStoragePath(),
      autoRefreshMinutes: this.autoRefreshMs / (60 * 1000),
      availableAutoRefreshMinutes: this.availableAutoRefreshMinutes,
      nextRefreshAt: this.nextRefreshAt,
    };
  }

  setAutoRefreshMinutes(minutes: number): NewsServiceStatus {
    this.autoRefreshMs = this.validateAutoRefreshMinutes(minutes) * 60 * 1000;
    this.restartAutoRefresh();
    return this.getStatus();
  }

  async getNews(filters: NewsFilters): Promise<NewsListResult> {
    const { snapshot, articles } = await this.getFilteredArticles(filters);

    return {
      refreshedAt: snapshot.refreshedAt,
      total: articles.length,
      limit: filters.limit,
      offset: filters.offset,
      sourceStatus: snapshot.sourceStatus,
      items: paginate(articles, filters.offset, filters.limit),
    };
  }

  async getStories(filters: StoryFilters): Promise<StoryListResult> {
    const { snapshot, articles } = await this.getFilteredArticles(filters);
    const stories = clusterArticles(articles)
      .filter((story) => story.sourceCount >= filters.minSourceCount);
    const pagedStories = paginate(
      trimStoryArticles(stories, filters.includeArticles),
      filters.offset,
      filters.limit,
    );

    return {
      refreshedAt: snapshot.refreshedAt,
      total: stories.length,
      limit: filters.limit,
      offset: filters.offset,
      sourceStatus: snapshot.sourceStatus,
      items: pagedStories,
    };
  }

  async getTrends(filters: TrendFilters): Promise<TrendResult> {
    const { snapshot, articles } = await this.getFilteredArticles(filters);
    const timeframeHours = deriveTimeframeHours(filters, 24);

    return {
      refreshedAt: snapshot.refreshedAt,
      total: articles.length,
      timeframeHours,
      sourceStatus: snapshot.sourceStatus,
      items: buildTrendPoints(articles, filters.limit),
    };
  }

  async getBriefing(filters: BriefingFilters): Promise<BriefingResult> {
    const { snapshot, articles } = await this.getFilteredArticles(filters);

    return buildBriefing({
      refreshedAt: snapshot.refreshedAt,
      timeframeHours: deriveTimeframeHours(filters, 24),
      articles,
      sourceStatus: snapshot.sourceStatus,
      limit: filters.limit,
      lang: filters.lang,
    });
  }

  private validateAutoRefreshMinutes(minutes: number): number {
    if (!this.availableAutoRefreshMinutes.some((option) => option === minutes)) {
      throw new Error(
        `Auto refresh interval must be one of: ${this.availableAutoRefreshMinutes.join(', ')} minutes.`,
      );
    }

    return minutes;
  }

  private restartAutoRefresh(): void {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
      this.autoRefreshTimer = undefined;
    }

    this.nextRefreshAt = new Date(Date.now() + this.autoRefreshMs).toISOString();
    this.autoRefreshTimer = setInterval(() => {
      this.nextRefreshAt = new Date(Date.now() + this.autoRefreshMs).toISOString();
      void this.getSnapshot(true).catch(() => undefined);
    }, this.autoRefreshMs);
    this.autoRefreshTimer.unref?.();
  }

  private async getFilteredArticles(
    filters: BaseNewsFilters,
  ): Promise<{ snapshot: NewsCacheSnapshot; articles: NormalizedArticle[] }> {
    const snapshot = await this.getSnapshot(filters.refresh);
    const filteredArticles = filterArticles(snapshot.items, filters);

    return {
      snapshot,
      articles: filteredArticles,
    };
  }

  private async getSnapshot(forceRefresh = false): Promise<NewsCacheSnapshot> {
    if (!this.initialized) {
      await this.initialize();
    }

    const currentCache = this.cache;
    const cacheIsFresh =
      currentCache !== undefined && new Date(currentCache.expiresAt).getTime() > Date.now();

    if (!forceRefresh && cacheIsFresh) {
      return currentCache;
    }

    if (!this.refreshPromise) {
      this.refreshPromise = this.refreshAll().finally(() => {
        this.refreshPromise = undefined;
      });
    }

    const activeRefresh = this.refreshPromise;

    if (!activeRefresh) {
      throw new Error('Refresh pipeline could not be created.');
    }

    return activeRefresh;
  }

  private async refreshAll(): Promise<NewsCacheSnapshot> {
    const results = await Promise.all(
      this.sources.map(async (source) => this.fetchSourceArticles(source)),
    );

    const articles = dedupeArticles(results.flatMap((result) => result.items));
    const sourceStatus = results
      .map((result) => result.status)
      .sort((left, right) => left.sourceName.localeCompare(right.sourceName));

    const snapshot: NewsCacheSnapshot = {
      refreshedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + this.cacheTtlMs).toISOString(),
      items: articles,
      sourceStatus,
    };

    this.cache = snapshot;

    try {
      await this.cacheStore.save(snapshot);
    } catch {
      // Persisted snapshot is best-effort. In-memory cache remains authoritative.
    }

    return snapshot;
  }

  private async fetchSourceArticles(
    source: NewsSourceDefinition,
  ): Promise<{ items: NormalizedArticle[]; status: SourceSyncResult }> {
    const fetchedAt = new Date().toISOString();

    try {
      const xml = await this.httpClient.getText(source.feedUrl);
      const parsedFeed = await this.parser.parseString(xml);
      const items = (parsedFeed.items ?? [])
        .map((item) => normalizeFeedItem(source, item))
        .filter((item): item is NormalizedArticle => item !== null)
        .slice(0, this.maxArticlesPerSource);

      return {
        items,
        status: {
          sourceId: source.id,
          sourceName: source.name,
          status: 'ok',
          articleCount: items.length,
          fetchedAt,
        },
      };
    } catch (error) {
      return {
        items: [],
        status: {
          sourceId: source.id,
          sourceName: source.name,
          status: 'error',
          articleCount: 0,
          fetchedAt,
          error: error instanceof Error ? error.message : 'Unknown source error',
        },
      };
    }
  }
}

export const createNewsService = (): NewsService => new RssNewsService();
