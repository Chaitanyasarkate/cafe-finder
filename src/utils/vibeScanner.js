/**
 * Scans Google Places reviews for work-from-cafe & vibe keywords,
 * and formats Google Places priceLevel into Indian Rupees (₹ to ₹₹₹₹).
 */

const VIBE_RULES = [
  {
    tag: 'Good Wi-Fi',
    keywords: ['wifi', 'wi-fi'],
  },
  {
    tag: 'Laptop Friendly',
    keywords: ['outlet', 'plug', 'laptop', 'work'],
  },
  {
    tag: 'Quiet Spot',
    keywords: ['quiet', 'peaceful'],
  },
  {
    tag: 'Outdoor Seating',
    keywords: ['outdoor', 'patio'],
  },
  {
    tag: 'Parking Available',
    keywords: ['parking'],
  },
];

export const WORK_FRIENDLY_TAGS = new Set([
  'Laptop Friendly',
  'Good Wi-Fi',
  'Quiet Spot',
]);

export const VIBE_CHECK_OPTIONS = [
  'Quiet Study Spot',
  'Date Vibe',
  'Quick Grab',
  'Creative Hub',
  'Chill Patio',
];

export function scanVibeTags(reviews = [], extraText = '') {
  const combinedText = [
    extraText,
    ...(reviews ?? []).map((rev) => rev?.text ?? ''),
  ]
    .join(' ')
    .toLowerCase();

  if (!combinedText.trim()) return [];

  const matched = [];
  for (const rule of VIBE_RULES) {
    if (rule.keywords.some((kw) => combinedText.includes(kw))) {
      matched.push(rule.tag);
    }
  }
  return matched;
}

export function isWorkFriendlyCafe(cafe) {
  const tags = cafe?.vibeTags ?? [];
  return tags.some((tag) => WORK_FRIENDLY_TAGS.has(tag));
}

export function formatPriceLevelInr(priceLevel) {
  if (priceLevel == null || priceLevel === '') return '';

  const normalized = String(priceLevel).toUpperCase();
  if (normalized === '1' || normalized.includes('INEXPENSIVE')) return '₹';
  if (normalized === '2' || normalized.includes('MODERATE')) return '₹₹';
  if (normalized === '3' || normalized === 'EXPENSIVE' || normalized === 'PRICE_LEVEL_EXPENSIVE') {
    return '₹₹₹';
  }
  if (normalized === '4' || normalized.includes('VERY_EXPENSIVE')) return '₹₹₹₹';
  return '';
}
