/**
 * Catalog filter constants.
 *
 * The single source of truth for the catalog UI: category labels,
 * level pills, price bounds, duration buckets and the sort dropdown.
 * Mirrored values (category and level enum keys) MUST stay in sync
 * with the server's `COURSE_CATEGORIES` / `COURSE_LEVELS` enums in
 * `server/models/Course.model.js`.
 *
 * Centralising these lists here means the sidebar, the active-filter
 * chips, the URL serialiser and the empty-state helpers all share the
 * same vocabulary — no string drift between modules.
 */

export const CATEGORIES = Object.freeze([
  { id: 'programming', label: '编程', icon: 'Code2' },
  { id: 'design', label: '设计', icon: 'Palette' },
  { id: 'business', label: '商业', icon: 'Briefcase' },
  { id: 'marketing', label: '营销', icon: 'Megaphone' },
  { id: 'data-science', label: '数据科学', icon: 'LineChart' },
  { id: 'language', label: '语言', icon: 'Languages' },
  { id: 'other', label: '其他', icon: 'Sparkles' },
]);

export const LEVELS = Object.freeze([
  { id: 'beginner', label: '入门' },
  { id: 'intermediate', label: '进阶' },
  { id: 'advanced', label: '高级' },
]);

export const PRICE_LIMITS = Object.freeze({ min: 0, max: 200 });

export const DURATION_BUCKETS = Object.freeze([
  { id: 'short', label: '< 2小时', min: 0, max: 119 },
  { id: 'medium', label: '2 – 6小时', min: 120, max: 360 },
  { id: 'long', label: '6小时以上', min: 361, max: null },
]);

export const SORT_OPTIONS = Object.freeze([
  { value: 'popular', label: '最受欢迎' },
  { value: 'newest', label: '最新' },
  { value: 'price-asc', label: '价格：从低到高' },
  { value: 'price-desc', label: '价格：从高到低' },
]);

export const DEFAULT_SORT = 'popular';
export const DEFAULT_PRICE_MODE = 'all';

export const CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(CATEGORIES.map((category) => [category.id, category.label])),
);

export const LEVEL_LABELS = Object.freeze(
  Object.fromEntries(LEVELS.map((level) => [level.id, level.label])),
);

export const DURATION_LABELS = Object.freeze(
  Object.fromEntries(DURATION_BUCKETS.map((bucket) => [bucket.id, bucket.label])),
);

export const findDurationBucket = (id) =>
  DURATION_BUCKETS.find((bucket) => bucket.id === id) ?? null;
