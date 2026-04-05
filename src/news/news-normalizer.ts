import { createHash } from 'node:crypto';

import { detectCategories } from './news-classifier';
import type { NewsSourceDefinition, NormalizedArticle } from './news-types';

interface ParsedFeedItem {
  title?: unknown;
  link?: unknown;
  guid?: unknown;
  pubDate?: unknown;
  isoDate?: unknown;
  content?: unknown;
  contentSnippet?: unknown;
  summary?: unknown;
  description?: unknown;
  creator?: unknown;
  author?: unknown;
  mediaContent?: Array<{ $?: { url?: string } }>;
  mediaThumbnail?: Array<{ $?: { url?: string } }>;
  enclosure?: { url?: string };
  categories?: unknown[];
  dcCreator?: unknown;
}

const coerceFeedValue = (value: unknown): string => {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => coerceFeedValue(item)).find(Boolean) ?? '';
  }

  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;

    return (
      coerceFeedValue(record._) ||
      coerceFeedValue(record['#text']) ||
      coerceFeedValue(record.value) ||
      coerceFeedValue(record.href) ||
      coerceFeedValue(record.url)
    );
  }

  return '';
};

const decodeHtmlEntities = (value: string): string =>
  value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');

const stripHtml = (value: string): string =>
  decodeHtmlEntities(value)
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const excerpt = (value: string, maxLength = 240): string => {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
};

const normalizeDate = (value?: string): string => {
  if (!value) {
    return new Date().toISOString();
  }

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();
};

const normalizeUrl = (value?: string): string => {
  if (!value) {
    return '';
  }

  try {
    const url = new URL(value);

    const trackingKeys = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'cmpid',
      'taid',
      'ref',
      'cid',
      'ocid',
    ];

    for (const key of trackingKeys) {
      url.searchParams.delete(key);
    }

    url.hash = '';
    return url.toString();
  } catch {
    return value.trim();
  }
};

const normalizeTitleKey = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const extractImageUrl = (item: ParsedFeedItem): string | undefined => {
  const mediaContentUrl = item.mediaContent?.[0]?.$?.url;
  const mediaThumbnailUrl = item.mediaThumbnail?.[0]?.$?.url;
  const enclosureUrl = item.enclosure?.url;

  return mediaContentUrl ?? mediaThumbnailUrl ?? enclosureUrl;
};

export const normalizeFeedItem = (
  source: NewsSourceDefinition,
  item: ParsedFeedItem,
): NormalizedArticle | null => {
  const title = stripHtml(coerceFeedValue(item.title));
  const url = normalizeUrl(coerceFeedValue(item.link) || coerceFeedValue(item.guid));

  if (!title || !url) {
    return null;
  }

  const rawSummary = stripHtml(
    coerceFeedValue(item.contentSnippet) ||
      coerceFeedValue(item.summary) ||
      coerceFeedValue(item.description) ||
      coerceFeedValue(item.content),
  );
  const rawCategories = Array.isArray(item.categories)
    ? item.categories.map((category) => stripHtml(coerceFeedValue(category))).filter(Boolean)
    : [];

  const { primaryCategory, categories, keywords } = detectCategories({
    title,
    summary: rawSummary,
    rawCategories,
    defaultCategory: source.defaultCategory,
  });

  const publishedAt = normalizeDate(coerceFeedValue(item.isoDate) || coerceFeedValue(item.pubDate));
  const id = createHash('sha1')
    .update(`${source.id}:${url}:${normalizeTitleKey(title)}:${publishedAt.slice(0, 10)}`)
    .digest('hex');

  return {
    id,
    title,
    summary: excerpt(rawSummary || title),
    url,
    sourceId: source.id,
    sourceName: source.name,
    publishedAt,
    category: primaryCategory,
    categories,
    rawCategories,
    keywords,
    imageUrl: extractImageUrl(item),
    author: stripHtml(
      coerceFeedValue(item.dcCreator) ||
        coerceFeedValue(item.creator) ||
        coerceFeedValue(item.author),
    ),
  };
};

export const dedupeArticles = (articles: NormalizedArticle[]): NormalizedArticle[] => {
  const seenUrls = new Set<string>();
  const seenTitleKeys = new Set<string>();
  const deduped: NormalizedArticle[] = [];

  for (const article of articles) {
    const titleKey = normalizeTitleKey(article.title);

    if (seenUrls.has(article.url) || seenTitleKeys.has(titleKey)) {
      continue;
    }

    seenUrls.add(article.url);
    seenTitleKeys.add(titleKey);
    deduped.push(article);
  }

  return deduped.sort(
    (left, right) =>
      new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime(),
  );
};
