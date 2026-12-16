import { copy, type Lang } from './copy';

export const slugs = ['', 'how-it-works', 'vendors', 'vendors/apply', 'faq', 'contact', 'about', 'privacy', 'terms', 'delete-account'] as const;
export type Slug = (typeof slugs)[number];

/** English lives at /, Hindi at /hi/. Always ends in a slash (trailingSlash: always). */
export function href(lang: Lang, slug: string = ''): string {
  const base = lang === 'hi' ? '/hi/' : '/';
  return slug ? `${base}${slug}/` : base;
}

export function meta(lang: Lang, slug: Slug): { title: string; description: string } {
  const c = copy[lang];
  const d = c.meta.defaultDesc;
  switch (slug) {
    case '': return { title: `${c.meta.siteName}: ${c.home.title}`, description: c.home.desc };
    case 'how-it-works': return { title: c.how.title, description: c.how.desc };
    case 'vendors': return { title: c.vendors.title, description: c.vendors.desc };
    case 'vendors/apply': return { title: c.apply.title, description: c.apply.desc };
    case 'faq': return { title: c.faq.title, description: c.faq.desc };
    case 'contact': return { title: c.contact.title, description: c.contact.desc };
    case 'about': return { title: c.about.title, description: c.about.desc };
    case 'privacy': return { title: c.legal.privacy.title, description: c.legal.privacy.desc };
    case 'terms': return { title: c.legal.terms.title, description: c.legal.terms.desc };
    case 'delete-account': return { title: c.legal.del.title, description: c.legal.del.desc };
    default: return { title: c.meta.siteName, description: d };
  }
}

export const env = {
  api: (import.meta.env.PUBLIC_API_URL as string | undefined) || 'https://api.scrapwale.tech',
  customerApp: (import.meta.env.PUBLIC_CUSTOMER_APP_URL as string | undefined) || '',
  vendorApp: (import.meta.env.PUBLIC_VENDOR_APP_URL as string | undefined) || '',
  email: (import.meta.env.PUBLIC_SUPPORT_EMAIL as string | undefined) || 'support@scrapwale.tech',
};

export const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
