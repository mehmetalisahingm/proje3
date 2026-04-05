export const NEWS_CATEGORIES = [
  'politics',
  'business',
  'technology',
  'world',
  'health',
  'science',
  'sports',
  'entertainment',
  'general',
] as const;

export const SUPPORTED_LANGUAGES = ['en', 'tr'] as const;
export const AUTO_REFRESH_INTERVAL_OPTIONS = [15, 30, 45, 60] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export interface NewsSourceDefinition {
  id: string;
  name: string;
  feedUrl: string;
  websiteUrl: string;
  defaultCategory: NewsCategory;
  priority: number;
}

export interface NormalizedArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  sourceId: string;
  sourceName: string;
  publishedAt: string;
  category: NewsCategory;
  categories: NewsCategory[];
  rawCategories: string[];
  keywords: string[];
  imageUrl?: string;
  author?: string;
}

export interface SourceSyncResult {
  sourceId: string;
  sourceName: string;
  status: 'ok' | 'error';
  articleCount: number;
  fetchedAt: string;
  error?: string;
}

export interface NewsCacheSnapshot {
  refreshedAt: string;
  expiresAt: string;
  items: NormalizedArticle[];
  sourceStatus: SourceSyncResult[];
}

export interface BaseNewsFilters {
  q?: string;
  sources?: string[];
  categories?: NewsCategory[];
  hours?: number;
  from?: string;
  to?: string;
  lang: AppLanguage;
  refresh: boolean;
}

export interface NewsFilters extends BaseNewsFilters {
  limit: number;
  offset: number;
}

export interface StoryFilters extends BaseNewsFilters {
  limit: number;
  offset: number;
  minSourceCount: number;
  includeArticles: number;
}

export interface TrendFilters extends BaseNewsFilters {
  limit: number;
}

export interface BriefingFilters extends BaseNewsFilters {
  limit: number;
}

export interface NewsListResult {
  refreshedAt: string;
  total: number;
  limit: number;
  offset: number;
  sourceStatus: SourceSyncResult[];
  items: NormalizedArticle[];
}

export interface StoryClusterSource {
  sourceId: string;
  sourceName: string;
  articleCount: number;
}

export interface StoryCluster {
  id: string;
  headline: string;
  summary: string;
  category: NewsCategory;
  categories: NewsCategory[];
  articleCount: number;
  sourceCount: number;
  keywords: string[];
  sourceBreakdown: StoryClusterSource[];
  latestPublishedAt: string;
  firstPublishedAt: string;
  score: number;
  articles: NormalizedArticle[];
}

export interface StoryListResult {
  refreshedAt: string;
  total: number;
  limit: number;
  offset: number;
  sourceStatus: SourceSyncResult[];
  items: StoryCluster[];
}

export interface TrendPoint {
  keyword: string;
  score: number;
  mentions: number;
  sourceCount: number;
  categories: NewsCategory[];
  representativeHeadline: string;
}

export interface TrendResult {
  refreshedAt: string;
  total: number;
  timeframeHours: number;
  sourceStatus: SourceSyncResult[];
  items: TrendPoint[];
}

export interface CategoryBreakdownPoint {
  category: NewsCategory;
  articleCount: number;
}

export interface BriefingHighlight {
  clusterId: string;
  headline: string;
  summary: string;
  category: NewsCategory;
  sourceCount: number;
  articleCount: number;
  sources: string[];
  latestPublishedAt: string;
}

export interface BriefingResult {
  refreshedAt: string;
  generatedAt: string;
  timeframeHours: number;
  lead: string;
  highlights: BriefingHighlight[];
  trends: TrendPoint[];
  stats: {
    articleCount: number;
    sourceCount: number;
    clusterCount: number;
    categoryBreakdown: CategoryBreakdownPoint[];
  };
  sourceStatus: SourceSyncResult[];
}

export interface NewsServiceStatus {
  sourceCount: number;
  cachedArticleCount: number;
  lastRefreshAt?: string;
  cacheExpiresAt?: string;
  storagePath?: string;
  autoRefreshMinutes?: number;
  availableAutoRefreshMinutes: number[];
  nextRefreshAt?: string;
}

export interface NewsService {
  getAvailableSources(): NewsSourceDefinition[];
  getNews(filters: NewsFilters): Promise<NewsListResult>;
  getStories(filters: StoryFilters): Promise<StoryListResult>;
  getTrends(filters: TrendFilters): Promise<TrendResult>;
  getBriefing(filters: BriefingFilters): Promise<BriefingResult>;
  getStatus(): NewsServiceStatus;
  setAutoRefreshMinutes?(minutes: number): NewsServiceStatus;
  initialize?(): Promise<void>;
  dispose?(): Promise<void>;
}
