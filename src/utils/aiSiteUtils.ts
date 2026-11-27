export type CloudflareSslMode = 'off' | 'flexible' | 'full' | 'strict';
export type CloudflareSecurityLevel =
  | 'essentially_off'
  | 'low'
  | 'medium'
  | 'high'
  | 'under_attack';

export const CLOUDFLARE_SSL_MODES: CloudflareSslMode[] = ['off', 'flexible', 'full', 'strict'];
export const CLOUDFLARE_SECURITY_LEVELS: CloudflareSecurityLevel[] = [
  'essentially_off',
  'low',
  'medium',
  'high',
  'under_attack',
];

export const AI_SITE_STYLE_PRESETS = [
  {
    id: 'gaming_clan',
    label: 'Gaming & Esports Hub',
    hint: 'High-contrast arena theme, tournament brackets, server IP join box, roster cards, and schedule.',
  },
  {
    id: 'saas_product',
    label: 'SaaS & Developer App',
    hint: 'Clean modern product page, pricing tiers, feature architecture grid, and changelog.',
  },
  {
    id: 'creator_portfolio',
    label: 'Creator & Studio Portfolio',
    hint: 'Editorial layout, featured projects, bio, testimonials, and contact details.',
  },
  {
    id: 'online_store',
    label: 'Online Storefront',
    hint: 'Product showcase cards, category highlights, shipping trust badges, and FAQ.',
  },
  {
    id: 'community_guild',
    label: 'Community & Guild Portal',
    hint: 'Event calendar, rules accordion, member perks, and announcement board.',
  },
] as const;

export type AiSiteStylePresetId = (typeof AI_SITE_STYLE_PRESETS)[number]['id'];

export function sanitizeGeneratedSiteHtml(rawHtml: string): string {
  const withoutScripts = rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, 'blocked:');

  const trimmed = withoutScripts.trim();
  if (!trimmed) {
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Site</title></head><body><main><h1>Empty site document</h1></main></body></html>';
  }
  if (!/<!doctype/i.test(trimmed)) {
    return `<!doctype html>\n${trimmed}`;
  }
  return trimmed;
}

export function isValidZoneSslMode(value: unknown): value is CloudflareSslMode {
  return typeof value === 'string' && CLOUDFLARE_SSL_MODES.includes(value as CloudflareSslMode);
}

export function isValidZoneSecurityLevel(value: unknown): value is CloudflareSecurityLevel {
  return (
    typeof value === 'string' &&
    CLOUDFLARE_SECURITY_LEVELS.includes(value as CloudflareSecurityLevel)
  );
}

export function makeCloudDocId(uid: string, fqdnOrSlug: string): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const cleanSlug = fqdnOrSlug.toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72);
  return `${cleanUid}_${cleanSlug}`;
}
