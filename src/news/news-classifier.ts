import { NEWS_CATEGORIES, type NewsCategory } from './news-types';

const KEYWORDS: Record<NewsCategory, string[]> = {
  politics: [
    'white house',
    'congress',
    'senate',
    'house',
    'campaign',
    'election',
    'trump',
    'biden',
    'governor',
    'supreme court',
  ],
  business: [
    'market',
    'stocks',
    'economy',
    'inflation',
    'fed',
    'earnings',
    'business',
    'nasdaq',
    'dow',
    'tariff',
    'bank',
    'finance',
  ],
  technology: [
    'technology',
    'tech',
    'ai',
    'artificial intelligence',
    'openai',
    'microsoft',
    'google',
    'apple',
    'meta',
    'chip',
    'software',
  ],
  world: [
    'world',
    'ukraine',
    'russia',
    'china',
    'europe',
    'middle east',
    'gaza',
    'israel',
    'global',
  ],
  health: ['health', 'medical', 'vaccine', 'disease', 'hospital', 'drug', 'fda', 'wellness'],
  science: ['science', 'space', 'nasa', 'research', 'study', 'climate', 'discovery'],
  sports: ['sports', 'nba', 'nfl', 'mlb', 'nhl', 'soccer', 'tennis', 'olympics'],
  entertainment: ['movie', 'music', 'tv', 'celebrity', 'hollywood', 'streaming', 'showbiz'],
  general: [],
};

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'from',
  'this',
  'into',
  'about',
  'after',
  'before',
  'under',
  'over',
  'more',
  'less',
  'news',
  'says',
  'will',
  'have',
  'has',
  'are',
  'was',
  'were',
  'their',
  'they',
  'them',
  'you',
  'your',
  'amid',
  'latest',
]);

const normalizeText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const uniq = <T>(values: T[]): T[] => Array.from(new Set(values));

export interface CategoryDetectionInput {
  title: string;
  summary: string;
  rawCategories: string[];
  defaultCategory: NewsCategory;
}

export interface CategoryDetectionResult {
  primaryCategory: NewsCategory;
  categories: NewsCategory[];
  keywords: string[];
}

export const detectCategories = ({
  title,
  summary,
  rawCategories,
  defaultCategory,
}: CategoryDetectionInput): CategoryDetectionResult => {
  const combinedText = normalizeText(`${title} ${summary} ${rawCategories.join(' ')}`);
  const scores = new Map<NewsCategory, number>();

  for (const category of NEWS_CATEGORIES) {
    let score = category === defaultCategory ? 1 : 0;

    for (const keyword of KEYWORDS[category]) {
      if (combinedText.includes(keyword)) {
        score += 2;
      }
    }

    for (const rawCategory of rawCategories) {
      const normalizedCategory = normalizeText(rawCategory);
      if (normalizedCategory.includes(category)) {
        score += 3;
      }
    }

    scores.set(category, score);
  }

  const orderedCategories = Array.from(scores.entries())
    .filter(([, score]) => score > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([category]) => category);

  const primaryCategory = orderedCategories[0] ?? defaultCategory;
  const categories = uniq([primaryCategory, ...orderedCategories]).slice(0, 3);

  const keywords = uniq(
    normalizeText(`${title} ${summary}`)
      .split(' ')
      .filter((token) => token.length >= 4 && !STOP_WORDS.has(token))
      .slice(0, 8),
  );

  return {
    primaryCategory,
    categories,
    keywords,
  };
};
