import type { AppLanguage, NewsCategory } from './news-types';

export const normalizeLanguage = (value?: string): AppLanguage =>
  value === 'tr' ? 'tr' : 'en';

const CATEGORY_LABELS: Record<AppLanguage, Record<NewsCategory, string>> = {
  en: {
    politics: 'Politics',
    business: 'Business',
    technology: 'Technology',
    world: 'World',
    health: 'Health',
    science: 'Science',
    sports: 'Sports',
    entertainment: 'Entertainment',
    general: 'General',
  },
  tr: {
    politics: 'Politika',
    business: 'Ekonomi',
    technology: 'Teknoloji',
    world: 'Dunya',
    health: 'Saglik',
    science: 'Bilim',
    sports: 'Spor',
    entertainment: 'Yasam',
    general: 'Genel',
  },
};

export const localizeCategory = (category: NewsCategory, lang: AppLanguage): string =>
  CATEGORY_LABELS[lang][category] ?? CATEGORY_LABELS.en[category];

export const buildBriefingLead = ({
  lang,
  timeframeHours,
  headline,
  clusterCount,
  sourceCount,
}: {
  lang: AppLanguage;
  timeframeHours: number;
  headline?: string;
  clusterCount: number;
  sourceCount: number;
}): string => {
  if (!headline) {
    return lang === 'tr'
      ? `Son ${timeframeHours} saatte secilen filtrelere uyan haber bulunamadi.`
      : `Past ${timeframeHours} hours: no stories matched the current filters.`;
  }

  return lang === 'tr'
    ? `Son ${timeframeHours} saatte: ${headline}. ${clusterCount} ana hikaye kumesi ${sourceCount} kaynakta one cikti.`
    : `Past ${timeframeHours} hours: ${headline}. ${clusterCount} major story clusters stood out across ${sourceCount} sources.`;
};
