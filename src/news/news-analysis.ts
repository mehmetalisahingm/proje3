import type {
  BriefingHighlight,
  BriefingResult,
  CategoryBreakdownPoint,
  NewsCategory,
  NormalizedArticle,
  StoryCluster,
  TrendPoint,
} from './news-types';
import { buildBriefingLead, normalizeLanguage } from './news-localization';

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'by',
  'for',
  'from',
  'has',
  'have',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'this',
  'to',
  'was',
  'were',
  'will',
  'with',
  'after',
  'amid',
  'into',
  'over',
  'under',
  'about',
  'latest',
  'says',
  'say',
  'news',
]);

const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const uniq = <T>(values: T[]): T[] => Array.from(new Set(values));

const tokenize = (value: string): string[] =>
  normalizeText(value)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));

const tokenizeArticle = (article: NormalizedArticle): string[] =>
  uniq([...tokenize(article.title), ...tokenize(article.summary), ...article.keywords]);

const jaccardSimilarity = (left: Set<string>, right: Set<string>): number => {
  if (left.size === 0 || right.size === 0) {
    return 0;
  }

  let intersection = 0;

  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }

  return intersection / (left.size + right.size - intersection);
};

const takeSentences = (value: string, count: number): string[] =>
  value
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .slice(0, count);

const summarizeCluster = (articles: NormalizedArticle[]): string => {
  const sentences = uniq(
    articles
      .flatMap((article) => takeSentences(article.summary, 2))
      .filter((sentence) => sentence.length >= 24),
  );

  const summary = sentences.slice(0, 2).join(' ');
  return summary || articles[0]?.summary || articles[0]?.title || '';
};

const scoreArticleForCluster = (article: NormalizedArticle): number => {
  const hoursOld = Math.max(
    1,
    (Date.now() - new Date(article.publishedAt).getTime()) / (60 * 60 * 1000),
  );

  return 10 / hoursOld + article.keywords.length;
};

interface InternalCluster {
  articles: NormalizedArticle[];
  tokens: Set<string>;
}

const clusterSortScore = (cluster: StoryCluster): number => cluster.score;

export const clusterArticles = (
  articles: NormalizedArticle[],
  {
    similarityThreshold = 0.28,
    maxTimeGapHours = 72,
  }: { similarityThreshold?: number; maxTimeGapHours?: number } = {},
): StoryCluster[] => {
  const internalClusters: InternalCluster[] = [];
  const sortedArticles = [...articles].sort(
    (left, right) =>
      new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime(),
  );

  for (const article of sortedArticles) {
    const articleTokens = new Set(tokenizeArticle(article));
    const articleTime = new Date(article.publishedAt).getTime();
    let matchedCluster: InternalCluster | undefined;

    for (const cluster of internalClusters) {
      const latestClusterTime = Math.max(
        ...cluster.articles.map((item) => new Date(item.publishedAt).getTime()),
      );
      const ageGapHours = Math.abs(latestClusterTime - articleTime) / (60 * 60 * 1000);

      if (ageGapHours > maxTimeGapHours) {
        continue;
      }

      const similarity = jaccardSimilarity(articleTokens, cluster.tokens);

      if (similarity >= similarityThreshold) {
        matchedCluster = cluster;
        break;
      }
    }

    if (!matchedCluster) {
      internalClusters.push({
        articles: [article],
        tokens: new Set(articleTokens),
      });
      continue;
    }

    matchedCluster.articles.push(article);
    for (const token of articleTokens) {
      matchedCluster.tokens.add(token);
    }
  }

  return internalClusters
    .map((cluster, index): StoryCluster => {
      const articlesByScore = [...cluster.articles].sort(
        (left, right) => scoreArticleForCluster(right) - scoreArticleForCluster(left),
      );
      const leadArticle = articlesByScore[0] ?? cluster.articles[0];
      const uniqueSources = uniq(cluster.articles.map((article) => article.sourceId));
      const sourceBreakdown = uniqueSources
        .map((sourceId) => {
          const sourceArticles = cluster.articles.filter((article) => article.sourceId === sourceId);
          const sourceName = sourceArticles[0]?.sourceName ?? sourceId;

          return {
            sourceId,
            sourceName,
            articleCount: sourceArticles.length,
          };
        })
        .sort((left, right) => right.articleCount - left.articleCount);

      const categories = uniq(cluster.articles.flatMap((article) => article.categories));
      const categoryCounts = new Map<NewsCategory, number>();
      for (const category of categories) {
        categoryCounts.set(
          category,
          cluster.articles.filter((article) => article.categories.includes(category)).length,
        );
      }

      const primaryCategory =
        [...categoryCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ??
        leadArticle?.category ??
        'general';

      const keywords = uniq(cluster.articles.flatMap((article) => article.keywords)).slice(0, 10);
      const publicationTimes = cluster.articles.map((article) =>
        new Date(article.publishedAt).getTime(),
      );
      const latestPublishedAt = new Date(Math.max(...publicationTimes)).toISOString();
      const firstPublishedAt = new Date(Math.min(...publicationTimes)).toISOString();
      const clusterScore =
        uniqueSources.length * 4 +
        cluster.articles.length * 1.5 +
        (leadArticle ? scoreArticleForCluster(leadArticle) : 0);

      return {
        id: `story-${index + 1}-${leadArticle?.id ?? 'unknown'}`,
        headline: leadArticle?.title ?? 'Untitled story',
        summary: summarizeCluster(articlesByScore),
        category: primaryCategory,
        categories,
        articleCount: cluster.articles.length,
        sourceCount: uniqueSources.length,
        keywords,
        sourceBreakdown,
        latestPublishedAt,
        firstPublishedAt,
        score: Number(clusterScore.toFixed(2)),
        articles: articlesByScore,
      };
    })
    .sort((left, right) => clusterSortScore(right) - clusterSortScore(left));
};

export const buildTrendPoints = (
  articles: NormalizedArticle[],
  limit: number,
): TrendPoint[] => {
  const trendMap = new Map<
    string,
    {
      score: number;
      mentions: number;
      sources: Set<string>;
      categories: Set<NewsCategory>;
      headline: string;
    }
  >();

  for (const article of articles) {
    const hoursOld = Math.max(
      1,
      (Date.now() - new Date(article.publishedAt).getTime()) / (60 * 60 * 1000),
    );
    const recencyWeight = Math.max(0.5, 12 / hoursOld);
    const tokens = uniq([...article.keywords, ...tokenize(article.title)]).slice(0, 10);

    for (const token of tokens) {
      if (token.length < 4) {
        continue;
      }

      const currentPoint = trendMap.get(token) ?? {
        score: 0,
        mentions: 0,
        sources: new Set<string>(),
        categories: new Set<NewsCategory>(),
        headline: article.title,
      };

      currentPoint.score += recencyWeight;
      currentPoint.mentions += 1;
      currentPoint.sources.add(article.sourceId);
      article.categories.forEach((category) => currentPoint.categories.add(category));

      if (article.title.length < currentPoint.headline.length) {
        currentPoint.headline = article.title;
      }

      trendMap.set(token, currentPoint);
    }
  }

  return [...trendMap.entries()]
    .map(([keyword, value]) => ({
      keyword,
      score: Number((value.score + value.sources.size * 1.5).toFixed(2)),
      mentions: value.mentions,
      sourceCount: value.sources.size,
      categories: [...value.categories].slice(0, 3),
      representativeHeadline: value.headline,
    }))
    .filter((trend) => trend.sourceCount >= 2 || trend.mentions >= 3)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
};

export const buildCategoryBreakdown = (
  articles: NormalizedArticle[],
): CategoryBreakdownPoint[] => {
  const counts = new Map<NewsCategory, number>();

  for (const article of articles) {
    counts.set(article.category, (counts.get(article.category) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([category, articleCount]) => ({ category, articleCount }))
    .sort((left, right) => right.articleCount - left.articleCount);
};

export const buildBriefing = ({
  refreshedAt,
  timeframeHours,
  articles,
  sourceStatus,
  limit,
  lang,
}: {
  refreshedAt: string;
  timeframeHours: number;
  articles: NormalizedArticle[];
  sourceStatus: BriefingResult['sourceStatus'];
  limit: number;
  lang?: string;
}): BriefingResult => {
  const storyClusters = clusterArticles(articles).slice(0, limit);
  const trends = buildTrendPoints(articles, Math.max(5, Math.min(10, limit * 2)));
  const categoryBreakdown = buildCategoryBreakdown(articles);
  const leadStory = storyClusters[0];
  const normalizedLanguage = normalizeLanguage(lang);
  const lead = buildBriefingLead({
    lang: normalizedLanguage,
    timeframeHours,
    headline: leadStory?.headline,
    clusterCount: storyClusters.length,
    sourceCount: new Set(articles.map((article) => article.sourceId)).size,
  });

  const highlights: BriefingHighlight[] = storyClusters.map((cluster) => ({
    clusterId: cluster.id,
    headline: cluster.headline,
    summary: cluster.summary,
    category: cluster.category,
    sourceCount: cluster.sourceCount,
    articleCount: cluster.articleCount,
    sources: cluster.sourceBreakdown.map((source) => source.sourceName),
    latestPublishedAt: cluster.latestPublishedAt,
  }));

  return {
    refreshedAt,
    generatedAt: new Date().toISOString(),
    timeframeHours,
    lead,
    highlights,
    trends,
    stats: {
      articleCount: articles.length,
      sourceCount: new Set(articles.map((article) => article.sourceId)).size,
      clusterCount: storyClusters.length,
      categoryBreakdown,
    },
    sourceStatus,
  };
};
