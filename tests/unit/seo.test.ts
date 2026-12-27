import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import type { PublicListing } from '@/features/marketplace/types';
import type { PublicProfile } from '@/features/profile/types';
import {
  buildFaqJsonLd,
  buildListingSeoData,
  buildLocaleAlternates,
  buildProfileSeoData,
  buildWebsiteJsonLd,
  DEFAULT_SITE_ORIGIN,
  escapeXmlText,
  getSiteOrigin,
  isIndexableEnvironment,
  serializeJsonLd,
} from '@/lib/seo';

const SAMPLE_LISTING: PublicListing = {
  id: '11111111-1111-4111-8111-111111111111',
  category: 'rackets',
  title: 'Bullpadel Vertex 04',
  status: 'active',
  brand_slug: 'bullpadel',
  brand_custom: null,
  model: 'Vertex 04',
  description: 'Used lightly for two matches in New Cairo. Includes overgrip.',
  governorate_slug: 'cairo',
  district_text: 'New Cairo',
  condition: 'used',
  condition_disclosure: 'Minor frame scuff',
  offer_type: 'sale',
  price_egp: 9500,
  is_negotiable: true,
  swap_preference: null,
  racket_damage_repair_disclosure: null,
  racket_year: 2024,
  racket_shape: 'diamond',
  racket_weight_grams: 365,
  racket_purchase_date: null,
  shoe_size_eu: null,
  balls_quantity_packaging: null,
  balls_availability_note: null,
  last_confirmed_available_at: '2026-12-01T10:00:00Z',
  published_at: '2026-12-01T10:00:00Z',
  media_ids: ['22222222-2222-4222-8222-222222222222'],
  seller: {
    display_name: 'Coach Karim',
    username: 'coach_karim',
    account_type: 'individual',
  },
};

const SAMPLE_PROFILE: PublicProfile = {
  public_id: '33333333-3333-4333-8333-333333333333',
  username: 'coach_karim',
  display_name: 'Coach Karim',
  account_type: 'business',
  bio: 'Certified padel coach & curated used rackets in Maadi.',
  governorate_slug: 'cairo',
  district_text: 'Maadi',
  favorite_racket: 'Bullpadel Vertex 04',
  avatar_preset: null,
  likes_count: 19,
  viewer_has_liked: false,
  is_own_profile: false,
  items: [SAMPLE_LISTING],
  total: 1,
};

test('getSiteOrigin and isIndexableEnvironment protect previews and normalize origins', () => {
  assert.equal(getSiteOrigin({}), DEFAULT_SITE_ORIGIN);
  assert.equal(getSiteOrigin({ PADELHUB_APP_ORIGIN: 'https://raketna.com/' }), 'https://raketna.com');
  assert.equal(getSiteOrigin({ PADELHUB_APP_ORIGIN: 'not-a-url' }), DEFAULT_SITE_ORIGIN);

  assert.equal(isIndexableEnvironment({ VERCEL_ENV: 'production', PADELHUB_APP_ORIGIN: 'https://raketna.com' }), true);
  assert.equal(isIndexableEnvironment({ VERCEL_ENV: 'preview', PADELHUB_APP_ORIGIN: 'https://raketna.com' }), false);
  assert.equal(
    isIndexableEnvironment({ VERCEL_ENV: 'production', PADELHUB_APP_ORIGIN: 'https://padel-hub-git-staging.vercel.app' }),
    false,
  );
  assert.equal(isIndexableEnvironment({}), true);
});

test('buildLocaleAlternates generates canonical and bilingual hreflang URLs', () => {
  const homeAr = buildLocaleAlternates('ar', '', 'https://raketna.com');
  assert.equal(homeAr.canonical, 'https://raketna.com/ar');
  assert.deepEqual(homeAr.languages, {
    en: 'https://raketna.com/en',
    ar: 'https://raketna.com/ar',
    'x-default': 'https://raketna.com/en',
  });

  const aboutEn = buildLocaleAlternates('en', '/about/', 'https://raketna.com');
  assert.equal(aboutEn.canonical, 'https://raketna.com/en/about');
  assert.equal(aboutEn.languages?.ar, 'https://raketna.com/ar/about');
});

test('serializeJsonLd and escapeXmlText escape unsafe characters safely', () => {
  const raw = serializeJsonLd({ title: '</script><script>alert(1)</script>' });
  assert.equal(raw.includes('</script>'), false);
  assert.equal(raw.includes('\\u003c/script>'), true);
  assert.equal(
    escapeXmlText('https://raketna.com/api/media/1?listing=2&variant=card'),
    'https://raketna.com/api/media/1?listing=2&amp;variant=card',
  );
});

test('buildListingSeoData builds OG card image, EGP Product Offer JSON-LD, and handles swap/sold', () => {
  const activeSeo = buildListingSeoData({
    listing: SAMPLE_LISTING,
    locale: 'en',
    origin: 'https://raketna.com',
    brandLabel: 'Bullpadel',
    governorateLabel: 'Cairo',
    conditionLabel: 'Used',
    priceDisplay: '9,500 EGP',
    brandName: 'Raketna',
  });

  assert.equal(activeSeo.metadata.title, 'Bullpadel Vertex 04 — 9,500 EGP | Raketna');
  assert.equal(activeSeo.metadata.alternates?.canonical, `https://raketna.com/en/equipment/${SAMPLE_LISTING.id}`);
  assert.deepEqual(activeSeo.metadata.twitter?.images, [
    `https://raketna.com/api/media/${SAMPLE_LISTING.media_ids[0]}?listing=${SAMPLE_LISTING.id}&variant=card&format=jpeg`,
  ]);
  const activeOgImages = activeSeo.metadata.openGraph?.images as Array<Record<string, unknown>>;
  assert.equal(activeOgImages[0]?.type, 'image/jpeg');
  const offers = activeSeo.jsonLd.offers as Record<string, unknown>;
  assert.equal(offers.priceCurrency, 'EGP');
  assert.equal(offers.price, 9500);
  assert.equal(offers.availability, 'https://schema.org/InStock');
  assert.equal(JSON.stringify(activeSeo).includes('+20'), false);

  const soldSwapListing: PublicListing = {
    ...SAMPLE_LISTING,
    status: 'sold',
    offer_type: 'swap',
    price_egp: null,
    media_ids: [],
    description: null,
  };
  const soldSeo = buildListingSeoData({
    listing: soldSwapListing,
    locale: 'ar',
    origin: 'https://raketna.com',
    brandLabel: 'Bullpadel',
    governorateLabel: 'القاهرة',
    conditionLabel: 'مستعمل',
    priceDisplay: 'للتبديل فقط',
    brandName: 'راكتنا',
  });
  const soldOffers = soldSeo.jsonLd.offers as Record<string, unknown>;
  assert.equal('price' in soldOffers, false);
  assert.equal(soldOffers.availability, 'https://schema.org/SoldOut');
  assert.deepEqual(soldSeo.metadata.twitter?.images, ['https://raketna.com/images/og/raketna-og-ar.jpg']);
});

test('buildProfileSeoData builds coach storefront OG metadata and ProfilePage JSON-LD', () => {
  const seo = buildProfileSeoData({
    profile: SAMPLE_PROFILE,
    locale: 'ar',
    origin: 'https://raketna.com',
    governorateLabel: 'القاهرة',
    brandName: 'راكتنا',
    adsSummary: 'إعلان واحد',
  });

  assert.equal(seo.metadata.title, 'Coach Karim (@coach_karim) — راكتنا');
  assert.equal(seo.metadata.alternates?.canonical, 'https://raketna.com/ar/@coach_karim');
  assert.deepEqual(seo.metadata.twitter?.images, [
    `https://raketna.com/api/media/${SAMPLE_LISTING.media_ids[0]}?listing=${SAMPLE_LISTING.id}&variant=card&format=jpeg`,
  ]);
  const profileOgImages = seo.metadata.openGraph?.images as Array<Record<string, unknown>>;
  assert.equal(profileOgImages[0]?.type, 'image/jpeg');
  const entity = seo.jsonLd.mainEntity as Record<string, unknown>;
  assert.equal(entity['@type'], 'Organization');
  assert.equal(entity.alternateName, '@coach_karim');

  const emptyProfileSeo = buildProfileSeoData({
    profile: { ...SAMPLE_PROFILE, bio: null, items: [], total: 0, account_type: 'individual' },
    locale: 'en',
    origin: 'https://raketna.com',
    governorateLabel: 'Cairo',
    brandName: 'Raketna',
    adsSummary: 'No ads',
  });
  assert.deepEqual(emptyProfileSeo.metadata.twitter?.images, ['https://raketna.com/images/og/raketna-og-en.jpg']);
  assert.equal(emptyProfileSeo.metadata.description, 'Coach Karim · Cairo · No ads');
  assert.equal((emptyProfileSeo.jsonLd.mainEntity as Record<string, unknown>)['@type'], 'Person');
});

test('buildWebsiteJsonLd and buildFaqJsonLd emit valid schema.org graphs', () => {
  const siteEn = buildWebsiteJsonLd('https://raketna.com', 'en', 'Raketna', 'Padel marketplace');
  const graphEn = siteEn['@graph'] as Array<Record<string, unknown>>;
  assert.equal(Array.isArray(graphEn), true);
  assert.equal(graphEn.length, 2);
  assert.equal(graphEn[1]?.['@type'], 'WebSite');
  assert.equal(graphEn[1]?.name, 'Raketna');
  assert.equal(graphEn[1]?.alternateName, 'راكتنا');
  assert.equal(graphEn[1]?.url, 'https://raketna.com/');

  const siteAr = buildWebsiteJsonLd('https://raketna.com', 'ar', 'راكتنا', 'سوق البادل');
  const graphAr = siteAr['@graph'] as Array<Record<string, unknown>>;
  assert.equal(graphAr[1]?.name, 'راكتنا');
  assert.equal(graphAr[1]?.alternateName, 'Raketna');
  assert.equal(graphAr[1]?.url, 'https://raketna.com/');

  const faq = buildFaqJsonLd([{ question: 'Q1?', answer: 'A1.' }]);
  assert.equal(faq['@type'], 'FAQPage');
  assert.equal((faq.mainEntity as Array<Record<string, unknown>>).length, 1);
});

test('public favicon and PWA icon assets match declared dimensions', async () => {
  const pub = (rel: string) => resolve(process.cwd(), 'public', rel);

  const fav96 = await sharp(pub('favicon-96x96.png')).metadata();
  assert.equal(fav96.format, 'png');
  assert.equal(fav96.width, 96);
  assert.equal(fav96.height, 96);

  const apple = await sharp(pub('apple-touch-icon.png')).metadata();
  assert.equal(apple.format, 'png');
  assert.equal(apple.width, 180);
  assert.equal(apple.height, 180);

  const appleCompat = await sharp(pub('apple-icon.png')).metadata();
  assert.equal(appleCompat.format, 'png');
  assert.equal(appleCompat.width, 180);
  assert.equal(appleCompat.height, 180);

  const pwa192 = await sharp(pub('icons/icon-192.png')).metadata();
  assert.equal(pwa192.width, 192);
  assert.equal(pwa192.height, 192);

  const pwa512 = await sharp(pub('icons/icon-512.png')).metadata();
  assert.equal(pwa512.width, 512);
  assert.equal(pwa512.height, 512);

  const ico = readFileSync(pub('favicon.ico'));
  const icoCount = ico.readUInt16LE(4);
  const icoSizes: string[] = [];
  for (let i = 0; i < icoCount; i += 1) {
    const off = 6 + i * 16;
    icoSizes.push(`${ico[off] || 256}x${ico[off + 1] || 256}`);
  }
  assert.deepEqual(icoSizes, ['16x16', '32x32', '48x48']);

  const svg = readFileSync(pub('icon.svg'), 'utf8');
  assert.match(svg, /<svg\b/);
  assert.match(svg, /#608FFF/i);
});
