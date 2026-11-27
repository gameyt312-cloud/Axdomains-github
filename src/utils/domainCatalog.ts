export interface TldCatalogEntry {
  tld: string;
  category:
    | 'Popular'
    | 'Tech & Dev'
    | 'Business'
    | 'E-Commerce'
    | 'Creative & Media'
    | 'Country & Geo'
    | 'Finance & Web3';
  registerUsd: number;
  renewUsd: number;
  providers: Array<'Hostinger' | 'Porkbun'>;
  popular?: boolean;
}

export const AXDOMAINS_SUBDOMAIN_ZONES = [
  'axdomains.net',
  'axdomains.com',
  'axdomains.fun',
  'axdomains.io',
  'axdomains.ai',
  'axdomains.store',
  'axdomains.org',
  'axdomains.gg',
  'axdomains.ax',
  'axdomains.dev',
  'axdomains.cloud',
  'axdomains.app',
] as const;

export const DOMAIN_TLD_CATALOG: TldCatalogEntry[] = [
  // Popular (14)
  { tld: 'com', category: 'Popular', registerUsd: 9.99, renewUsd: 13.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'net', category: 'Popular', registerUsd: 11.99, renewUsd: 14.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'org', category: 'Popular', registerUsd: 10.99, renewUsd: 13.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'io', category: 'Popular', registerUsd: 34.99, renewUsd: 44.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'ai', category: 'Popular', registerUsd: 74.99, renewUsd: 79.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'co', category: 'Popular', registerUsd: 24.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'xyz', category: 'Popular', registerUsd: 2.99, renewUsd: 13.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'info', category: 'Popular', registerUsd: 3.99, renewUsd: 18.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'biz', category: 'Popular', registerUsd: 5.99, renewUsd: 17.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'me', category: 'Popular', registerUsd: 6.99, renewUsd: 19.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'online', category: 'Popular', registerUsd: 1.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'site', category: 'Popular', registerUsd: 1.99, renewUsd: 27.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'top', category: 'Popular', registerUsd: 1.99, renewUsd: 8.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'vip', category: 'Popular', registerUsd: 5.99, renewUsd: 16.99, providers: ['Hostinger', 'Porkbun'] },

  // Tech & Dev (22)
  { tld: 'dev', category: 'Tech & Dev', registerUsd: 12.99, renewUsd: 14.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'app', category: 'Tech & Dev', registerUsd: 14.99, renewUsd: 16.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'tech', category: 'Tech & Dev', registerUsd: 4.99, renewUsd: 44.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'cloud', category: 'Tech & Dev', registerUsd: 4.99, renewUsd: 21.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'sh', category: 'Tech & Dev', registerUsd: 39.99, renewUsd: 42.99, providers: ['Porkbun'] },
  { tld: 'so', category: 'Tech & Dev', registerUsd: 49.99, renewUsd: 54.99, providers: ['Porkbun'] },
  { tld: 'gg', category: 'Tech & Dev', registerUsd: 54.99, renewUsd: 59.99, providers: ['Porkbun'] },
  { tld: 'software', category: 'Tech & Dev', registerUsd: 24.99, renewUsd: 34.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'codes', category: 'Tech & Dev', registerUsd: 19.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'engineering', category: 'Tech & Dev', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'systems', category: 'Tech & Dev', registerUsd: 14.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'network', category: 'Tech & Dev', registerUsd: 12.99, renewUsd: 24.99, providers: ['Porkbun'] },
  { tld: 'security', category: 'Tech & Dev', registerUsd: 149.99, renewUsd: 199.99, providers: ['Porkbun'] },
  { tld: 'data', category: 'Tech & Dev', registerUsd: 19.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'host', category: 'Tech & Dev', registerUsd: 9.99, renewUsd: 79.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'domains', category: 'Tech & Dev', registerUsd: 24.99, renewUsd: 34.99, providers: ['Porkbun'] },
  { tld: 'email', category: 'Tech & Dev', registerUsd: 12.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'chat', category: 'Tech & Dev', registerUsd: 16.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'digital', category: 'Tech & Dev', registerUsd: 6.99, renewUsd: 32.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'bot', category: 'Tech & Dev', registerUsd: 49.99, renewUsd: 59.99, providers: ['Porkbun'] },
  { tld: 'tools', category: 'Tech & Dev', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'run', category: 'Tech & Dev', registerUsd: 12.99, renewUsd: 22.99, providers: ['Porkbun'] },

  // Business & Enterprise (20)
  { tld: 'agency', category: 'Business', registerUsd: 8.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'solutions', category: 'Business', registerUsd: 9.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'services', category: 'Business', registerUsd: 14.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'consulting', category: 'Business', registerUsd: 19.99, renewUsd: 34.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'company', category: 'Business', registerUsd: 9.99, renewUsd: 18.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'group', category: 'Business', registerUsd: 12.99, renewUsd: 21.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'team', category: 'Business', registerUsd: 14.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'works', category: 'Business', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'global', category: 'Business', registerUsd: 14.99, renewUsd: 64.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'center', category: 'Business', registerUsd: 12.99, renewUsd: 22.99, providers: ['Porkbun'] },
  { tld: 'support', category: 'Business', registerUsd: 12.99, renewUsd: 22.99, providers: ['Porkbun'] },
  { tld: 'expert', category: 'Business', registerUsd: 19.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'management', category: 'Business', registerUsd: 14.99, renewUsd: 24.99, providers: ['Porkbun'] },
  { tld: 'partners', category: 'Business', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'enterprises', category: 'Business', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'limited', category: 'Business', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'inc', category: 'Business', registerUsd: 999.0, renewUsd: 1299.0, providers: ['Porkbun'] },
  { tld: 'llc', category: 'Business', registerUsd: 24.99, renewUsd: 34.99, providers: ['Porkbun'] },
  { tld: 'pro', category: 'Business', registerUsd: 4.99, renewUsd: 18.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'industries', category: 'Business', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },

  // E-Commerce & Retail (14)
  { tld: 'shop', category: 'E-Commerce', registerUsd: 1.99, renewUsd: 34.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'store', category: 'E-Commerce', registerUsd: 2.99, renewUsd: 44.99, providers: ['Hostinger', 'Porkbun'], popular: true },
  { tld: 'market', category: 'E-Commerce', registerUsd: 19.99, renewUsd: 34.99, providers: ['Porkbun'] },
  { tld: 'sale', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'deals', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'shopping', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'boutique', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'fashion', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'jewelry', category: 'E-Commerce', registerUsd: 24.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'gifts', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'supply', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 24.99, providers: ['Porkbun'] },
  { tld: 'direct', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'express', category: 'E-Commerce', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'delivery', category: 'E-Commerce', registerUsd: 19.99, renewUsd: 44.99, providers: ['Porkbun'] },

  // Creative & Media (16)
  { tld: 'studio', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'design', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 44.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'blog', category: 'Creative & Media', registerUsd: 4.99, renewUsd: 27.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'news', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 24.99, providers: ['Porkbun'] },
  { tld: 'media', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 34.99, providers: ['Porkbun'] },
  { tld: 'live', category: 'Creative & Media', registerUsd: 4.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'tv', category: 'Creative & Media', registerUsd: 29.99, renewUsd: 34.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'fm', category: 'Creative & Media', registerUsd: 69.99, renewUsd: 79.99, providers: ['Porkbun'] },
  { tld: 'art', category: 'Creative & Media', registerUsd: 5.99, renewUsd: 14.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'gallery', category: 'Creative & Media', registerUsd: 12.99, renewUsd: 22.99, providers: ['Porkbun'] },
  { tld: 'photo', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'video', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 24.99, providers: ['Porkbun'] },
  { tld: 'music', category: 'Creative & Media', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'press', category: 'Creative & Media', registerUsd: 9.99, renewUsd: 64.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'fun', category: 'Creative & Media', registerUsd: 2.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'games', category: 'Creative & Media', registerUsd: 14.99, renewUsd: 24.99, providers: ['Porkbun'] },

  // Country & Geo (14)
  { tld: 'us', category: 'Country & Geo', registerUsd: 7.99, renewUsd: 9.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'uk', category: 'Country & Geo', registerUsd: 7.99, renewUsd: 8.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'ca', category: 'Country & Geo', registerUsd: 11.99, renewUsd: 13.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'de', category: 'Country & Geo', registerUsd: 7.99, renewUsd: 8.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'fr', category: 'Country & Geo', registerUsd: 9.99, renewUsd: 11.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'nl', category: 'Country & Geo', registerUsd: 7.99, renewUsd: 9.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'eu', category: 'Country & Geo', registerUsd: 6.99, renewUsd: 9.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'in', category: 'Country & Geo', registerUsd: 8.99, renewUsd: 11.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'cc', category: 'Country & Geo', registerUsd: 9.99, renewUsd: 12.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'to', category: 'Country & Geo', registerUsd: 39.99, renewUsd: 44.99, providers: ['Porkbun'] },
  { tld: 'ly', category: 'Country & Geo', registerUsd: 79.99, renewUsd: 89.99, providers: ['Porkbun'] },
  { tld: 'ac', category: 'Country & Geo', registerUsd: 39.99, renewUsd: 44.99, providers: ['Porkbun'] },
  { tld: 'vc', category: 'Country & Geo', registerUsd: 29.99, renewUsd: 34.99, providers: ['Porkbun'] },
  { tld: 'world', category: 'Country & Geo', registerUsd: 5.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },

  // Finance & Other Extensions (12) -> Total: 112 TLDs + 12 subdomains = 124!
  { tld: 'finance', category: 'Finance & Web3', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'capital', category: 'Finance & Web3', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'ventures', category: 'Finance & Web3', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'fund', category: 'Finance & Web3', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'money', category: 'Finance & Web3', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'exchange', category: 'Finance & Web3', registerUsd: 19.99, renewUsd: 29.99, providers: ['Porkbun'] },
  { tld: 'trade', category: 'Finance & Web3', registerUsd: 9.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'holdings', category: 'Finance & Web3', registerUsd: 29.99, renewUsd: 49.99, providers: ['Porkbun'] },
  { tld: 'academy', category: 'Finance & Web3', registerUsd: 14.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'space', category: 'Finance & Web3', registerUsd: 2.99, renewUsd: 24.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'club', category: 'Finance & Web3', registerUsd: 4.99, renewUsd: 14.99, providers: ['Hostinger', 'Porkbun'] },
  { tld: 'life', category: 'Finance & Web3', registerUsd: 5.99, renewUsd: 29.99, providers: ['Hostinger', 'Porkbun'] },
];

export function findTldEntry(tld: string): TldCatalogEntry | undefined {
  const normalized = tld.trim().toLowerCase().replace(/^\./, '');
  return DOMAIN_TLD_CATALOG.find((entry) => entry.tld === normalized);
}
