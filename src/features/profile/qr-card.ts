import {
  AKETNA_WORDMARK_PATH,
  R_BODY_PATH,
  R_KICK_PATH,
} from '@/components/layout/brand-logo';

export interface QrCardBrandPalette {
  accent: string;
  brandInk: string;
  muted: string;
  surfaceSoft: string;
  border: string;
}

const DEFAULT_LIGHT_PALETTE: QrCardBrandPalette = {
  accent: '#2455d6',
  brandInk: '#14234b',
  muted: '#53617d',
  surfaceSoft: '#f7f9ff',
  border: '#dbe3f3',
};

function resolveCssColorValue(
  raw: string,
  rootVars: Map<string, string>,
  depth = 0,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed || depth > 6) return null;
  const varMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/.exec(trimmed);
  if (varMatch) {
    const target = rootVars.get(varMatch[1]);
    if (target) {
      return resolveCssColorValue(target, rootVars, depth + 1);
    }
    if (varMatch[2]) {
      return resolveCssColorValue(varMatch[2], rootVars, depth + 1);
    }
    return null;
  }
  if (trimmed.includes('var(')) return null;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', trimmed) ? trimmed : null;
  }
  return trimmed;
}

/**
 * Reads `:root` light-theme brand tokens from loaded stylesheets so exported/shared
 * QR and story cards always receive concrete, canvas-safe colors even while browsing in dark mode.
 */
export function resolveLightQrPalette(doc?: Document): QrCardBrandPalette {
  if (!doc) return DEFAULT_LIGHT_PALETTE;
  const rootVars = new Map<string, string>();
  try {
    for (const sheet of Array.from(doc.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        const styleRule = rule as CSSStyleRule;
        if (styleRule.selectorText === ':root' && styleRule.style) {
          for (let i = 0; i < styleRule.style.length; i += 1) {
            const prop = styleRule.style.item(i);
            if (prop.startsWith('--')) {
              const val = styleRule.style.getPropertyValue(prop).trim();
              if (val) rootVars.set(prop, val);
            }
          }
        }
      }
    }
  } catch {
    return DEFAULT_LIGHT_PALETTE;
  }

  const pick = (prop: string, fallback: string): string => {
    const raw = rootVars.get(prop);
    if (!raw) return fallback;
    return resolveCssColorValue(raw, rootVars) ?? fallback;
  };

  return {
    accent: pick('--accent', DEFAULT_LIGHT_PALETTE.accent),
    brandInk: pick('--brand-ink', DEFAULT_LIGHT_PALETTE.brandInk),
    muted: pick('--muted', DEFAULT_LIGHT_PALETTE.muted),
    surfaceSoft: pick('--surface-soft', DEFAULT_LIGHT_PALETTE.surfaceSoft),
    border: pick('--border', DEFAULT_LIGHT_PALETTE.border),
  };
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}

export function formatShareHostPath(origin: string, username: string): string {
  try {
    const parsed = new URL(origin);
    const cleanHost = parsed.host.replace(/^www\./i, '');
    return `${cleanHost}/@${username}`;
  } catch {
    return `raketna.com/@${username}`;
  }
}

export async function buildRaketnaQrCardDataUrl({
  origin,
  publicId,
  username,
}: {
  origin: string;
  publicId: string;
  username: string;
}): Promise<string> {
  const { toCanvas, toDataURL } = await import('qrcode');
  const qrTargetUrl = `${origin}/api/profiles/${publicId}`;

  if (typeof document === 'undefined') {
    return toDataURL(qrTargetUrl, {
      width: 768,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  }

  const qrCanvas = document.createElement('canvas');
  await toCanvas(qrCanvas, qrTargetUrl, {
    width: 600,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });

  const cardWidth = 800;
  const cardHeight = 960;
  const card = document.createElement('canvas');
  card.width = cardWidth;
  card.height = cardHeight;

  const ctx = card.getContext('2d');
  if (!ctx || typeof Path2D === 'undefined') {
    return qrCanvas.toDataURL('image/png');
  }

  const palette = resolveLightQrPalette(document);

  // 1. Clean full-bleed white paper canvas (crisp in web preview and dark chat/story sheets)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cardWidth, cardHeight);

  // 2. Top official Raketna Direction B horizontal lockup (viewBox 114x32 scaled sharply)
  const logoScale = 2.2;
  const logoWidth = 114 * logoScale;
  const logoX = (cardWidth - logoWidth) / 2;
  const logoY = 54;

  ctx.save();
  ctx.translate(logoX, logoY);
  ctx.scale(logoScale, logoScale);
  ctx.translate(2, 1.8);
  ctx.save();
  ctx.translate(-4.55, 0);
  ctx.scale(0.455, 0.455);
  ctx.fillStyle = palette.brandInk;
  ctx.fill(new Path2D(R_BODY_PATH), 'evenodd');
  ctx.fillStyle = palette.accent;
  ctx.fill(new Path2D(R_KICK_PATH));
  ctx.restore();
  ctx.save();
  ctx.translate(-37.3, -3.76);
  ctx.fillStyle = palette.brandInk;
  ctx.fill(new Path2D(AKETNA_WORDMARK_PATH));
  ctx.restore();
  ctx.restore();

  // 3. Crisp 600x600 QR code with full white quiet zone
  const qrSize = 600;
  const qrX = (cardWidth - qrSize) / 2;
  const qrY = 132;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  ctx.restore();

  // 4. Bottom @username pill + crisp domain caption (always LTR)
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const handleLabel = `@${username}`;
  ctx.font = '700 32px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const handleMetrics = ctx.measureText(handleLabel);
  const pillWidth = Math.min(cardWidth - 112, Math.max(260, Math.ceil(handleMetrics.width) + 72));
  const pillHeight = 62;
  const pillX = (cardWidth - pillWidth) / 2;
  const pillY = 758;

  drawRoundedRect(ctx, pillX, pillY, pillWidth, pillHeight, pillHeight / 2);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();

  ctx.fillStyle = palette.brandInk;
  ctx.fillText(handleLabel, cardWidth / 2, pillY + pillHeight / 2 + 1);

  ctx.font = '600 24px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = palette.muted;
  ctx.fillText(formatShareHostPath(origin, username), cardWidth / 2, 872);
  ctx.restore();

  return card.toDataURL('image/png');
}

export function dataUrlToPngBytes(dataUrl: string): Uint8Array {
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1 || !dataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Invalid PNG data URL');
  }
  const base64 = dataUrl.slice(commaIndex + 1);
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export function dataUrlToPngFile(dataUrl: string, filename: string): File {
  const bytes = dataUrlToPngBytes(dataUrl);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], filename, { type: 'image/png' });
}

export type QrShareOutcome =
  | { kind: 'shared' }
  | { kind: 'cancelled' }
  | { kind: 'imageCopied' }
  | { kind: 'linkCopied' }
  | { kind: 'manualCopy'; url: string };

export interface QrShareEnvironment {
  canShare?: (data?: ShareData) => boolean;
  share?: (data?: ShareData) => Promise<void>;
  writeClipboardItems?: (items: ClipboardItem[]) => Promise<void>;
  writeClipboardText?: (text: string) => Promise<void>;
  createClipboardItem?: (data: Record<string, Blob>) => ClipboardItem;
}

function isShareAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * Shares the Raketna QR Card PNG + storefront URL using the native mobile/OS share sheet
 * (WhatsApp, Instagram Stories/DM, Messages, Telegram, etc.), falling back cleanly on desktop
 * browsers to copying the QR card image to the clipboard or copying the profile URL.
 */
export async function shareProfileQrCard({
  qrDataUrl,
  username,
  profileUrl,
  shareTitle,
  shareText,
  env,
}: {
  qrDataUrl: string;
  username: string;
  profileUrl: string;
  shareTitle: string;
  shareText: string;
  env?: QrShareEnvironment;
}): Promise<QrShareOutcome> {
  const filename = `raketna-${username}-qr.png`;
  const file = dataUrlToPngFile(qrDataUrl, filename);
  const captionWithUrl = `${shareText} ${profileUrl}`;

  const canShare =
    env?.canShare ??
    (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
      ? navigator.canShare.bind(navigator)
      : undefined);
  const share =
    env?.share ??
    (typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      ? navigator.share.bind(navigator)
      : undefined);

  // Tier 1: Native OS Share Sheet with PNG File (iOS Safari, Android Chrome, macOS/Windows share targets)
  if (share && canShare) {
    const richPayload: ShareData = {
      files: [file],
      title: shareTitle,
      text: captionWithUrl,
    };
    const fileOnlyPayload: ShareData = { files: [file] };

    let payloadToShare: ShareData | null = null;
    try {
      if (canShare(richPayload)) {
        payloadToShare = richPayload;
      } else if (canShare(fileOnlyPayload)) {
        payloadToShare = fileOnlyPayload;
      }
    } catch {
      payloadToShare = null;
    }

    if (payloadToShare) {
      try {
        await share(payloadToShare);
        return { kind: 'shared' };
      } catch (error) {
        if (isShareAbortError(error)) {
          return { kind: 'cancelled' };
        }
        // Fall through to desktop clipboard / link share fallback on unexpected share rejection
      }
    }
  }

  // Tier 2: Desktop Clipboard PNG Image Copy (paste directly into WhatsApp Web, Instagram, Messages, Telegram)
  const writeItems =
    env?.writeClipboardItems ??
    (typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function'
      ? navigator.clipboard.write.bind(navigator.clipboard)
      : undefined);
  const makeItem =
    env?.createClipboardItem ??
    (typeof ClipboardItem !== 'undefined'
      ? (items: Record<string, Blob>) => new ClipboardItem(items)
      : undefined);

  if (writeItems && makeItem) {
    try {
      const pngBlob = new Blob([file], { type: 'image/png' });
      await writeItems([makeItem({ 'image/png': pngBlob })]);
      return { kind: 'imageCopied' };
    } catch {
      // Fall through if image clipboard permission is restricted
    }
  }

  // Tier 3: Native URL Share (browsers supporting text/url share without files)
  if (share) {
    try {
      await share({ title: shareTitle, text: shareText, url: profileUrl });
      return { kind: 'shared' };
    } catch (error) {
      if (isShareAbortError(error)) {
        return { kind: 'cancelled' };
      }
    }
  }

  // Tier 4: Plain-text profile link clipboard copy, then manual read-only input fallback
  const writeText =
    env?.writeClipboardText ??
    (typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
      ? navigator.clipboard.writeText.bind(navigator.clipboard)
      : undefined);

  if (writeText) {
    try {
      await writeText(profileUrl);
      return { kind: 'linkCopied' };
    } catch {
      // Fall through to manual copy box
    }
  }

  return { kind: 'manualCopy', url: profileUrl };
}
