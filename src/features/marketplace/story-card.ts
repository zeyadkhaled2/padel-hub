import {
  AKETNA_WORDMARK_PATH,
  R_BODY_PATH,
  R_KICK_PATH,
} from '@/components/layout/brand-logo';
import {
  dataUrlToPngFile,
  drawRoundedRect,
  resolveLightQrPalette,
} from '@/features/profile/qr-card';

export const LISTING_STORY_WIDTH = 1080;
export const LISTING_STORY_HEIGHT = 1920;

export interface ListingStoryCardInput {
  listingId: string;
  origin: string;
  listingUrl: string;
  title: string;
  photoUrl: string | null;
  priceLabel: string;
  conditionLabel: string | null;
  offerLabel: string | null;
  locationLabel: string | null;
  sellerHandle: string | null;
  scanHint: string;
  isRtl?: boolean;
}

export type StoryShareOutcome =
  | { kind: 'shared' }
  | { kind: 'cancelled' }
  | { kind: 'downloaded' };

export interface StoryShareEnvironment {
  canShare?: (data?: ShareData) => boolean;
  share?: (data?: ShareData) => Promise<void>;
  triggerDownload?: (dataUrl: string, filename: string) => void;
}

export function buildListingStoryFilename(listingId: string): string {
  const safeSlug = listingId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'listing';
  return `raketna-story-${safeSlug}.png`;
}

/**
 * Splits a listing title into at most `maxLines` lines that fit within `maxWidth`
 * on a 2D canvas, appending an ellipsis if truncated.
 */
export function wrapCanvasText(
  measureWidth: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (!normalized || maxLines < 1) return [];

  const words = normalized.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        const lastIndex = lines.length - 1;
        let truncated = lines[lastIndex];
        while (truncated.length > 1 && measureWidth(`${truncated}…`) > maxWidth) {
          truncated = truncated.slice(0, -1).trimEnd();
        }
        lines[lastIndex] = `${truncated}…`;
        return lines;
      }
      current = word;
    } else {
      // Single long token exceeds maxWidth: hard-trim with ellipsis
      let clipped = word;
      while (clipped.length > 1 && measureWidth(`${clipped}…`) > maxWidth) {
        clipped = clipped.slice(0, -1);
      }
      lines.push(`${clipped}…`);
      if (lines.length === maxLines) {
        return lines;
      }
      current = '';
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else if (imgRatio < boxRatio) {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, width, height);
}

function drawBadgePill(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  isRtl: boolean,
): number {
  ctx.save();
  ctx.font = '700 28px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const metrics = ctx.measureText(label);
  const padX = 28;
  const pillWidth = Math.ceil(metrics.width) + padX * 2;
  const pillHeight = 56;
  const drawX = isRtl ? x - pillWidth : x;

  drawRoundedRect(ctx, drawX, y, pillWidth, pillHeight, pillHeight / 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.fillStyle = fg;
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, drawX + pillWidth / 2, y + pillHeight / 2 + 1);
  ctx.restore();

  return pillWidth;
}

export async function buildListingStoryCardDataUrl(
  input: ListingStoryCardInput,
): Promise<string> {
  const { toCanvas, toDataURL } = await import('qrcode');

  if (typeof document === 'undefined') {
    return toDataURL(input.listingUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  }

  const qrCanvas = document.createElement('canvas');
  await toCanvas(qrCanvas, input.listingUrl, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });

  const width = LISTING_STORY_WIDTH;
  const height = LISTING_STORY_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx || typeof Path2D === 'undefined') {
    return qrCanvas.toDataURL('image/png');
  }

  const palette = resolveLightQrPalette(document);
  const isRtl = Boolean(input.isRtl);

  // 1. Clean paper-white background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 2. Top Raketna Direction B brand lockup
  const logoScale = 2.35;
  const logoWidth = 114 * logoScale;
  const logoX = (width - logoWidth) / 2;
  const logoY = 66;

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

  // 3. Hero square photo frame
  const cardMargin = 72;
  const photoBoxSize = width - cardMargin * 2; // 936x936
  const photoY = 192;
  const photoRadius = 44;

  ctx.save();
  drawRoundedRect(ctx, cardMargin, photoY, photoBoxSize, photoBoxSize, photoRadius);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();
  ctx.clip();

  const photoImg = input.photoUrl ? await loadImage(input.photoUrl) : null;
  if (photoImg && photoImg.naturalWidth > 0) {
    drawCoverImage(ctx, photoImg, cardMargin, photoY, photoBoxSize, photoBoxSize);
  } else {
    // Subtle brand watermark fallback when photo is unavailable
    ctx.save();
    ctx.translate(width / 2 - 48, photoY + photoBoxSize / 2 - 48);
    ctx.scale(2.4, 2.4);
    ctx.fillStyle = palette.border;
    ctx.fill(new Path2D(R_BODY_PATH), 'evenodd');
    ctx.fillStyle = palette.accent;
    ctx.fill(new Path2D(R_KICK_PATH));
    ctx.restore();
  }
  ctx.restore();

  // Crisp subtle border around photo frame
  ctx.save();
  drawRoundedRect(ctx, cardMargin, photoY, photoBoxSize, photoBoxSize, photoRadius);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Floating condition + offer pills over top-start of photo
  let badgeX = isRtl ? cardMargin + photoBoxSize - 32 : cardMargin + 32;
  const badgeY = photoY + 32;
  if (input.conditionLabel) {
    const usedW = drawBadgePill(
      ctx,
      input.conditionLabel,
      badgeX,
      badgeY,
      palette.accent,
      '#ffffff',
      isRtl,
    );
    badgeX = isRtl ? badgeX - usedW - 14 : badgeX + usedW + 14;
  }
  if (input.offerLabel) {
    drawBadgePill(
      ctx,
      input.offerLabel,
      badgeX,
      badgeY,
      'rgba(255, 255, 255, 0.94)',
      palette.brandInk,
      isRtl,
    );
  }

  // 4. Price + Title + Location
  const textX = isRtl ? width - cardMargin : cardMargin;
  const priceY = photoY + photoBoxSize + 68;

  // Price pill
  ctx.save();
  ctx.font = '800 54px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.accent;
  ctx.fillText(input.priceLabel, textX, priceY);
  ctx.restore();

  // Title (up to 2 lines)
  ctx.save();
  ctx.font = '700 48px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.brandInk;
  const titleLines = wrapCanvasText(
    (s) => ctx.measureText(s).width,
    input.title,
    photoBoxSize,
    2,
  );
  let nextY = priceY + 56;
  for (const line of titleLines) {
    ctx.fillText(line, textX, nextY);
    nextY += 64;
  }
  ctx.restore();

  if (input.locationLabel) {
    ctx.save();
    ctx.font = '600 32px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.muted;
    ctx.fillText(input.locationLabel, textX, Math.max(nextY + 12, 1420));
    ctx.restore();
  }

  // 5. Bottom QR & Domain Footer Strip
  const footerY = 1564;
  const footerH = 280;
  ctx.save();
  drawRoundedRect(ctx, cardMargin, footerY, photoBoxSize, footerH, 36);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();
  ctx.restore();

  const qrSize = 216;
  const qrPad = 32;
  const qrX = isRtl ? cardMargin + qrPad : cardMargin + photoBoxSize - qrPad - qrSize;
  const qrY = footerY + (footerH - qrSize) / 2;

  ctx.save();
  drawRoundedRect(ctx, qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  ctx.restore();

  const footerTextX = isRtl ? cardMargin + photoBoxSize - 36 : cardMargin + 36;
  const cleanHost = (() => {
    try {
      return new URL(input.origin).host.replace(/^www\./i, '');
    } catch {
      return 'raketna.com';
    }
  })();
  const handleOrDomain = input.sellerHandle
    ? `${cleanHost}/@${input.sellerHandle}`
    : cleanHost;

  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'middle';

  ctx.font = '700 34px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = palette.brandInk;
  ctx.fillText(input.scanHint, footerTextX, footerY + 102);

  ctx.direction = 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.font = '600 28px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = palette.accent;
  ctx.fillText(handleOrDomain, footerTextX, footerY + 174);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function defaultTriggerDownload(dataUrl: string, filename: string) {
  if (typeof document === 'undefined') return;
  let href = dataUrl;
  let objectUrl: string | null = null;
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const file = dataUrlToPngFile(dataUrl, filename);
      objectUrl = URL.createObjectURL(file);
      href = objectUrl;
    } catch {
      objectUrl = null;
      href = dataUrl;
    }
  }
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  if (objectUrl) {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl!), 10_000);
  }
}

export async function shareOrDownloadListingStoryCard({
  storyDataUrl,
  listingId,
  shareTitle,
  listingUrl,
  env,
}: {
  storyDataUrl: string;
  listingId: string;
  shareTitle: string;
  listingUrl: string;
  env?: StoryShareEnvironment;
}): Promise<StoryShareOutcome> {
  const filename = buildListingStoryFilename(listingId);
  const file = dataUrlToPngFile(storyDataUrl, filename);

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

  if (share && canShare) {
    const richPayload: ShareData = {
      files: [file],
      title: shareTitle,
      text: `${shareTitle} — ${listingUrl}`,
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
        if (isAbortError(error)) {
          return { kind: 'cancelled' };
        }
      }
    }
  }

  const triggerDownload = env?.triggerDownload ?? defaultTriggerDownload;
  triggerDownload(storyDataUrl, filename);
  return { kind: 'downloaded' };
}
