export const AVATAR_ASSET_VERSION = 'v1';

export const AVATAR_PRESET_KEYS = [
  'tariq',
  'youssef',
  'karim',
  'omar',
  'hany',
  'nour',
  'salma',
  'amira',
  'mariam',
  'farah',
  'kimo',
  'boody',
  'tota',
  'zizo',
  'mekhallil',
] as const;

export type AvatarPresetKey = (typeof AVATAR_PRESET_KEYS)[number];

const AVATAR_PRESET_SET: ReadonlySet<string> = new Set(AVATAR_PRESET_KEYS);

export function isAvatarPresetKey(value: unknown): value is AvatarPresetKey {
  return typeof value === 'string' && AVATAR_PRESET_SET.has(value);
}

/**
 * Resolves a validated static SVG path under /avatars/v1/.
 * Returns null for missing or unknown keys so callers cleanly fall back to initials.
 */
export function getAvatarPresetSrc(key: string | null | undefined): string | null {
  if (!isAvatarPresetKey(key)) return null;
  return `/avatars/${AVATAR_ASSET_VERSION}/${key}.svg`;
}
