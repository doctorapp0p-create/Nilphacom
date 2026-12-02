import { PharmacyStore } from '../../types';

export interface ShopThemeStyle {
  id: NonNullable<PharmacyStore['theme_color']>;
  label: string;
  gradient: string;
  softBg: string;
  border: string;
  text: string;
  badgeBg: string;
  accentHex: string;
}

export const SHOP_THEMES: Record<NonNullable<PharmacyStore['theme_color']>, ShopThemeStyle> = {
  blue: {
    id: 'blue',
    label: 'নীল মেডিক্যাল',
    gradient: 'from-blue-600 via-blue-700 to-indigo-700',
    softBg: 'bg-blue-50/70',
    border: 'border-blue-200',
    text: 'text-blue-700',
    badgeBg: 'bg-blue-600',
    accentHex: '#2563eb'
  },
  emerald: {
    id: 'emerald',
    label: 'সবুজ ফার্মেসি',
    gradient: 'from-emerald-600 via-teal-600 to-emerald-700',
    softBg: 'bg-emerald-50/70',
    border: 'border-emerald-200',
    text: 'text-emerald-700',
    badgeBg: 'bg-emerald-600',
    accentHex: '#059669'
  },
  indigo: {
    id: 'indigo',
    label: 'ইন্ডিগো প্রো',
    gradient: 'from-indigo-600 via-violet-600 to-purple-700',
    softBg: 'bg-indigo-50/70',
    border: 'border-indigo-200',
    text: 'text-indigo-700',
    badgeBg: 'bg-indigo-600',
    accentHex: '#4f46e5'
  },
  rose: {
    id: 'rose',
    label: 'গোলাপি কেয়ার',
    gradient: 'from-rose-600 via-pink-600 to-rose-700',
    softBg: 'bg-rose-50/70',
    border: 'border-rose-200',
    text: 'text-rose-700',
    badgeBg: 'bg-rose-600',
    accentHex: '#e11d48'
  },
  amber: {
    id: 'amber',
    label: 'সোনালি গোল্ড',
    gradient: 'from-amber-500 via-orange-500 to-amber-600',
    softBg: 'bg-amber-50/70',
    border: 'border-amber-200',
    text: 'text-amber-700',
    badgeBg: 'bg-amber-600',
    accentHex: '#d97706'
  },
  teal: {
    id: 'teal',
    label: 'টিল ফ্রেশ',
    gradient: 'from-teal-600 via-cyan-600 to-teal-700',
    softBg: 'bg-teal-50/70',
    border: 'border-teal-200',
    text: 'text-teal-700',
    badgeBg: 'bg-teal-600',
    accentHex: '#0d9488'
  }
};

export function getShopTheme(themeColor?: PharmacyStore['theme_color']): ShopThemeStyle {
  if (themeColor && SHOP_THEMES[themeColor]) {
    return SHOP_THEMES[themeColor];
  }
  return SHOP_THEMES.blue;
}

export function getShopMapUrl(shop: Partial<PharmacyStore>): string {
  const rawUrl = (shop.map_url || '').trim();
  if (rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))) {
    return rawUrl;
  }
  if (
    typeof shop.latitude === 'number' &&
    typeof shop.longitude === 'number' &&
    !Number.isNaN(shop.latitude) &&
    !Number.isNaN(shop.longitude) &&
    (shop.latitude !== 0 || shop.longitude !== 0)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${shop.latitude},${shop.longitude}`;
  }
  const queryText = [shop.shop_name, shop.address, shop.district].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText || 'Pharmacy Bangladesh')}`;
}

export function getShopDirectionsUrl(shop: Partial<PharmacyStore>): string {
  if (
    typeof shop.latitude === 'number' &&
    typeof shop.longitude === 'number' &&
    !Number.isNaN(shop.latitude) &&
    !Number.isNaN(shop.longitude) &&
    (shop.latitude !== 0 || shop.longitude !== 0)
  ) {
    return `https://www.google.com/maps/dir/?api=1&destination=${shop.latitude},${shop.longitude}`;
  }
  const rawUrl = (shop.map_url || '').trim();
  if (rawUrl && (rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))) {
    return rawUrl;
  }
  const queryText = [shop.shop_name, shop.address, shop.district].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(queryText || 'Pharmacy Bangladesh')}`;
}

export function generateShopCouponCode(shopName: string, fallbackSuffix?: string): string {
  const ascii = (shopName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const prefix = ascii.length >= 2 ? ascii : 'SHOP';
  const rand = (fallbackSuffix || Math.floor(1000 + Math.random() * 9000).toString()).toUpperCase();
  return `${prefix}${rand}`;
}
