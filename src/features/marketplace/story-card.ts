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

  // 1. Sporty deep-navy poster backdrop with subtle padel-court geometry
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#0f1b38');
  bgGrad.addColorStop(0.55, palette.brandInk);
  bgGrad.addColorStop(1, '#1a367c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  ctx.beginPath();
  ctx.moveTo(28, height / 2);
  ctx.lineTo(width - 28, height / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2, 160, 260, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2. Top Raketna Direction B brand lockup (crisp white + sky-cobalt kick)
  const logoScale = 2.2;
  const logoWidth = 114 * logoScale;
  const logoX = (width - logoWidth) / 2;
  const logoY = 58;

  ctx.save();
  ctx.translate(logoX, logoY);
  ctx.scale(logoScale, logoScale);
  ctx.translate(2, 1.8);
  ctx.save();
  ctx.translate(-4.55, 0);
  ctx.scale(0.455, 0.455);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(R_BODY_PATH), 'evenodd');
  ctx.fillStyle = '#60a5fa';
  ctx.fill(new Path2D(R_KICK_PATH));
  ctx.restore();
  ctx.save();
  ctx.translate(-37.3, -3.76);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(AKETNA_WORDMARK_PATH));
  ctx.restore();
  ctx.restore();

  // 3. Elevated white showcase card
  const sheetX = 52;
  const sheetY = 164;
  const sheetW = width - sheetX * 2; // 976
  const sheetH = 1676;

  ctx.save();
  ctx.shadowColor = 'rgba(7, 13, 30, 0.42)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // 4. Tall hero photo inside showcase card
  const innerPad = 28;
  const photoX = sheetX + innerPad;
  const photoY = sheetY + innerPad;
  const photoW = sheetW - innerPad * 2; // 920
  const photoH = 980;
  const photoRadius = 32;

  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, photoRadius);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();
  ctx.clip();

  const photoImg = input.photoUrl ? await loadImage(input.photoUrl) : null;
  if (photoImg && photoImg.naturalWidth > 0) {
    drawCoverImage(ctx, photoImg, photoX, photoY, photoW, photoH);
  } else {
    ctx.save();
    ctx.translate(width / 2 - 48, photoY + photoH / 2 - 48);
    ctx.scale(2.4, 2.4);
    ctx.fillStyle = palette.border;
    ctx.fill(new Path2D(R_BODY_PATH), 'evenodd');
    ctx.fillStyle = palette.accent;
    ctx.fill(new Path2D(R_KICK_PATH));
    ctx.restore();
  }

  // Subtle bottom gradient scrim over photo for clean depth
  const scrimGrad = ctx.createLinearGradient(0, photoY + photoH - 220, 0, photoY + photoH);
  scrimGrad.addColorStop(0, 'rgba(15, 27, 56, 0)');
  scrimGrad.addColorStop(1, 'rgba(15, 27, 56, 0.48)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(photoX, photoY + photoH - 220, photoW, 220);
  ctx.restore();

  // Crisp border around hero photo
  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, photoRadius);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Floating condition + offer pills over top-start of photo
  let badgeX = isRtl ? photoX + photoW - 28 : photoX + 28;
  const badgeY = photoY + 28;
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

  // 5. Price pill + Location + 2-line Title
  const textX = isRtl ? photoX + photoW : photoX;
  const rowY = photoY + photoH + 34;

  // Bold Price pill
  ctx.save();
  ctx.font = '800 44px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const priceMetrics = ctx.measureText(input.priceLabel);
  const pricePillW = Math.ceil(priceMetrics.width) + 52;
  const pricePillH = 74;
  const pricePillX = isRtl ? textX - pricePillW : textX;

  drawRoundedRect(ctx, pricePillX, rowY, pricePillW, pricePillH, 22);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.accent;
  ctx.fillText(input.priceLabel, pricePillX + pricePillW / 2, rowY + pricePillH / 2 + 2);
  ctx.restore();

  // Location beside price pill when space permits
  if (input.locationLabel) {
    ctx.save();
    ctx.font = '600 30px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.muted;
    const locX = isRtl ? photoX : photoX + photoW;
    ctx.fillText(input.locationLabel, locX, rowY + pricePillH / 2);
    ctx.restore();
  }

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
    photoW,
    2,
  );
  let nextY = rowY + pricePillH + 28;
  for (const line of titleLines) {
    ctx.fillText(line, textX, nextY);
    nextY += 64;
  }
  ctx.restore();

  // 6. Bottom QR & Domain Footer Strip inside showcase card
  const footerH = 264;
  const footerY = sheetY + sheetH - innerPad - footerH;
  ctx.save();
  drawRoundedRect(ctx, photoX, footerY, photoW, footerH, 30);
  ctx.fillStyle = palette.surfaceSoft;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  const qrSize = 204;
  const qrPad = 30;
  const qrX = isRtl ? photoX + qrPad : photoX + photoW - qrPad - qrSize;
  const qrY = footerY + (footerH - qrSize) / 2;

  ctx.save();
  drawRoundedRect(ctx, qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  ctx.restore();

  const footerTextX = isRtl ? photoX + photoW - 34 : photoX + 34;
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
  ctx.fillText(input.scanHint, footerTextX, footerY + 96);

  ctx.direction = 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.font = '700 28px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  ctx.fillStyle = palette.accent;
  ctx.fillText(handleOrDomain, footerTextX, footerY + 166);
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
