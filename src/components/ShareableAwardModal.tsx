import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Download,
  Gift,
  ImagePlus,
  LayoutTemplate,
  MessageCircle,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { getPortalUrl, initials } from '../lib/constants';
import type {
  AwardCardDesignStyle,
  AwardCategory,
  CustomTemplateLayout,
  HostelState,
} from '../types';
import { Button, Modal } from './ui';

export interface ShareableAwardPayload {
  mode: 'winner' | 'nominee';
  categoryId?: string;
  categoryTitle: string;
  categoryIcon?: string;
  residentName: string;
  residentRoom?: string;
  residentPhoto?: string;
  voteCount?: number;
  votePercent?: number;
  semesterLabel?: string;
  congratsMessage?: string;
  prizeMessage?: string;
  semestersStayed?: number;
}

export const AWARD_DESIGN_OPTIONS: Array<{
  id: AwardCardDesignStyle;
  title: string;
  shortDesc: string;
}> = [
  {
    id: 'crystal',
    title: '1. Crystal & Laurel',
    shortDesc: 'Signature 3D crystal prism, clean laurel portrait & gold-teal filaments',
  },
  {
    id: 'velvet',
    title: '2. Emerald Arch Crest',
    shortDesc: 'Centered arched portrait with calm gold & teal aurora crest',
  },
  {
    id: 'executive',
    title: '3. Obsidian Pillar',
    shortDesc: 'Gallery onyx pillars with framed square portrait & diamond corners',
  },
  {
    id: 'custom',
    title: '4. Custom Design',
    shortDesc: 'Upload your own artwork; auto-pastes portrait, title & QR cleanly',
  },
];

interface ShareableAwardModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  payload: ShareableAwardPayload | null;
  categories?: AwardCategory[];
  notify?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export async function compressAwardTemplateImage(
  file: File,
  maxDataUrlLen = 58000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, or WebP).');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected design file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load the selected design image.'));
    el.src = rawUrl;
  });

  const attempts = [
    { maxW: 960, maxH: 960, q: 0.78 },
    { maxW: 820, maxH: 820, q: 0.7 },
    { maxW: 700, maxH: 700, q: 0.62 },
    { maxW: 580, maxH: 580, q: 0.55 },
    { maxW: 480, maxH: 480, q: 0.48 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing unavailable in this browser.');

  for (const step of attempts) {
    const scale = Math.min(1, step.maxW / Math.max(1, img.width), step.maxH / Math.max(1, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#071F1D';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', step.q);
    if (out.length <= maxDataUrlLen) {
      return out;
    }
  }
  throw new Error('Design image is too complex to sync safely. Try a smaller image.');
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\.*$/, '').slice(0, -1) + '…';
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const scale = Math.max(dw / Math.max(1, img.width), dh / Math.max(1, img.height));
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = Math.max(0, (img.width - sw) / 2);
  const sy = Math.max(0, (img.height - sh) / 2);
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function makeGoldGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#FFF5C4');
  g.addColorStop(0.28, '#F5D06B');
  g.addColorStop(0.58, '#C6A15B');
  g.addColorStop(0.84, '#E8C56E');
  g.addColorStop(1, '#926E24');
  return g;
}

/**
 * Original 3D TNCTY emblem rendered cleanly without any circular outer boundary border.
 */
function drawOriginalTnctyLogo3D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  shortName: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const r = 34;
  const stemHalf = 7.5;
  const barY = -9;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;

  // Top metallic gold hemisphere dome
  const domeGrad = ctx.createLinearGradient(-r, -r, r, barY);
  domeGrad.addColorStop(0, '#FFF4C4');
  domeGrad.addColorStop(0.32, '#F4CD69');
  domeGrad.addColorStop(0.7, '#C2973E');
  domeGrad.addColorStop(1, '#8A641B');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI + 0.25, -0.25, false);
  ctx.closePath();
  ctx.fill();

  // Subtle top bevel highlight on gold dome (no outer ring wrapper)
  ctx.strokeStyle = 'rgba(255, 250, 225, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.5, Math.PI + 0.32, -0.32, false);
  ctx.stroke();

  // Bottom-left 3D emerald-teal sector
  const tealGradL = ctx.createLinearGradient(-r, -4, 0, r);
  tealGradL.addColorStop(0, '#1D7870');
  tealGradL.addColorStop(0.5, '#0F4D47');
  tealGradL.addColorStop(1, '#062725');
  ctx.fillStyle = tealGradL;
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI * 0.5 + 0.24, Math.PI - 0.04, false);
  ctx.lineTo(-stemHalf, barY + 6);
  ctx.lineTo(-stemHalf, r - 2);
  ctx.closePath();
  ctx.fill();

  // Bottom-right 3D emerald-teal sector
  const tealGradR = ctx.createLinearGradient(0, -4, r, r);
  tealGradR.addColorStop(0, '#22897F');
  tealGradR.addColorStop(0.5, '#115851');
  tealGradR.addColorStop(1, '#062926');
  ctx.fillStyle = tealGradR;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0.04, Math.PI * 0.5 - 0.24, false);
  ctx.lineTo(stemHalf, r - 2);
  ctx.lineTo(stemHalf, barY + 6);
  ctx.closePath();
  ctx.fill();

  // Clean 3D top-edge bevel inside the T-cutouts (no gold ring!)
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-r + 3, barY + 6);
  ctx.lineTo(-stemHalf, barY + 6);
  ctx.lineTo(-stemHalf, r - 3);
  ctx.moveTo(stemHalf, r - 3);
  ctx.lineTo(stemHalf, barY + 6);
  ctx.lineTo(r - 3, barY + 6);
  ctx.stroke();

  ctx.restore();

  // Clean serif wordmark + Hostel subline
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F7EFE0';
  ctx.font = '700 24px Georgia, "Times New Roman", serif';
  ctx.fillText(shortName.toUpperCase(), 0, r + 28);

  ctx.fillStyle = '#D7B56D';
  ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('HOSTEL', 0, r + 43);

  ctx.strokeStyle = 'rgba(215, 181, 109, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-42, r + 39);
  ctx.lineTo(-24, r + 39);
  ctx.moveTo(24, r + 39);
  ctx.lineTo(42, r + 39);
  ctx.stroke();

  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Calm, luxury gold & teal silk light filaments — subtle, balanced, never loud.
 */
function drawCalmGoldTealFilaments(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean
) {
  ctx.save();

  // Top-right flowing gold & teal ribbon pair
  const ribbonTR1 = ctx.createLinearGradient(width * 0.45, 0, width, height * 0.55);
  ribbonTR1.addColorStop(0, 'rgba(45, 212, 191, 0)');
  ribbonTR1.addColorStop(0.35, 'rgba(94, 234, 212, 0.34)');
  ribbonTR1.addColorStop(0.68, 'rgba(245, 208, 107, 0.48)');
  ribbonTR1.addColorStop(1, 'rgba(255, 245, 196, 0.08)');
  ctx.strokeStyle = ribbonTR1;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(width * 0.54, -20);
  ctx.bezierCurveTo(width * 0.72, 140, width * 0.92, 95, width + 20, height * 0.42);
  ctx.stroke();

  const ribbonTR2 = ctx.createLinearGradient(width * 0.5, 0, width, height * 0.48);
  ribbonTR2.addColorStop(0, 'rgba(245, 208, 107, 0)');
  ribbonTR2.addColorStop(0.45, 'rgba(245, 208, 107, 0.36)');
  ribbonTR2.addColorStop(0.8, 'rgba(45, 212, 191, 0.32)');
  ribbonTR2.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.strokeStyle = ribbonTR2;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(width * 0.62, -10);
  ctx.bezierCurveTo(width * 0.76, 175, width * 0.94, 150, width + 10, height * 0.35);
  ctx.stroke();

  // Bottom-left gentle gold & teal filaments
  const ribbonBL = ctx.createLinearGradient(0, height * 0.65, width * 0.62, height);
  ribbonBL.addColorStop(0, 'rgba(45, 212, 191, 0.08)');
  ribbonBL.addColorStop(0.42, 'rgba(245, 208, 107, 0.42)');
  ribbonBL.addColorStop(0.76, 'rgba(94, 234, 212, 0.28)');
  ribbonBL.addColorStop(1, 'rgba(45, 212, 191, 0)');
  ctx.strokeStyle = ribbonBL;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-20, height * (isStory ? 0.78 : 0.74));
  ctx.bezierCurveTo(width * 0.16, height * 0.87, width * 0.34, height * 0.82, width * 0.56, height + 20);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(94, 234, 212, 0.22)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-10, height * (isStory ? 0.82 : 0.79));
  ctx.bezierCurveTo(width * 0.18, height * 0.91, width * 0.36, height * 0.86, width * 0.49, height + 10);
  ctx.stroke();

  // Sparse soft champagne & teal bokeh glints (very calm)
  const dots: Array<[number, number, number, string]> = [
    [width * 0.82, 110, 4, 'rgba(255, 245, 196, 0.38)'],
    [width * 0.9, 185, 3, 'rgba(94, 234, 212, 0.35)'],
    [width * 0.74, 82, 2.5, 'rgba(245, 208, 107, 0.42)'],
    [130, height * 0.86, 3.5, 'rgba(94, 234, 212, 0.32)'],
    [230, height * 0.91, 2.5, 'rgba(245, 208, 107, 0.35)'],
  ];
  for (const [dx, dy, dr, col] of dots) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawDiamondCornerOrnament(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
  goldStroke: string | CanvasGradient
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = goldStroke;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 38);
  ctx.lineTo(0, 10);
  ctx.quadraticCurveTo(0, 0, 10, 0);
  ctx.lineTo(38, 0);
  ctx.stroke();

  ctx.fillStyle = '#FFF3C4';
  ctx.beginPath();
  ctx.moveTo(12, 6);
  ctx.lineTo(17, 12);
  ctx.lineTo(12, 18);
  ctx.lineTo(7, 12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRefinedLaurelWithJewels(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  const leafGrad = makeGoldGradient(ctx, -radius, -radius, radius, radius);

  const drawSide = (dir: -1 | 1) => {
    const steps = 11;
    ctx.strokeStyle = 'rgba(245, 208, 107, 0.58)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (dir === 1) {
      ctx.arc(0, 0, radius + 12, -Math.PI * 0.3, Math.PI * 0.38, false);
    } else {
      ctx.arc(0, 0, radius + 12, Math.PI * 0.62, Math.PI * 1.3, false);
    }
    ctx.stroke();

    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const angle =
        dir === 1
          ? (68 - t * 120) * (Math.PI / 180)
          : (112 + t * 120) * (Math.PI / 180);
      const lx = Math.cos(angle) * (radius + 14);
      const ly = Math.sin(angle) * (radius + 14);
      const leafScale = 0.78 + Math.sin(t * Math.PI) * 0.3;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(angle + (dir === 1 ? -0.45 : 0.45));
      ctx.scale(leafScale, leafScale);
      ctx.fillStyle = leafGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(9, -7, 19, 0);
      ctx.quadraticCurveTo(9, 7, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  };

  drawSide(-1);
  drawSide(1);

  // Subtle emerald-teal + diamond bezel studs at N/E/S/W of the inner ring
  const jewels: Array<[number, number, string]> = [
    [0, -radius - 4, '#FFFDF5'],
    [radius + 4, 0, '#99F6E4'],
    [0, radius + 4, '#FFFDF5'],
    [-radius - 4, 0, '#99F6E4'],
  ];
  for (const [jx, jy, col] of jewels) {
    ctx.fillStyle = col;
    ctx.strokeStyle = '#C6A15B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(jx, jy, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Clean Circular Resident Portrait surrounded by full boundaries, teal halo & golden laurel emblem.
 */
function drawFramedPortraitCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  residentName: string,
  photoImg: HTMLImageElement | null,
  withLaurel = true
) {
  const goldRim = makeGoldGradient(ctx, cx - radius, cy - radius, cx + radius, cy + radius);

  if (withLaurel) {
    drawRefinedLaurelWithJewels(ctx, cx, cy, radius + 6);
  }

  // Calm teal glow halo outside bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 12, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Outer beveled gold boundary ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
  ctx.strokeStyle = goldRim;
  ctx.lineWidth = 6.5;
  ctx.stroke();

  // Inner ivory hairline separating photo cleanly from gold rim
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 1, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Clean un-obscured resident portrait
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (photoImg && photoImg.width > 0 && photoImg.height > 0) {
    drawCoverImage(ctx, photoImg, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    const avatarBg = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    avatarBg.addColorStop(0, '#16645C');
    avatarBg.addColorStop(1, '#082724');
    ctx.fillStyle = avatarBg;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#F5D06B';
    ctx.font = `800 ${Math.round(radius * 0.62)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(residentName), cx, cy + 3);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

/**
 * 3D Faceted Crystal Trophy matching reference image aesthetic —
 * NO number "1" inside the wreath; calm gold & teal silk filaments around crystal.
 */
function drawCrystalPrismTrophyClean(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Soft balanced teal + gold ambient halo behind crystal
  const aura = ctx.createRadialGradient(0, -10, 12, 0, -10, 165);
  aura.addColorStop(0, 'rgba(94, 234, 212, 0.22)');
  aura.addColorStop(0.45, 'rgba(245, 208, 107, 0.18)');
  aura.addColorStop(1, 'rgba(4, 23, 22, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, -10, 165, 0, Math.PI * 2);
  ctx.fill();

  // Dark marble stepped pedestal with gold trim & brass plaque
  const baseGrad = ctx.createLinearGradient(-74, 108, 74, 152);
  baseGrad.addColorStop(0, '#1D2928');
  baseGrad.addColorStop(0.5, '#0B1211');
  baseGrad.addColorStop(1, '#192221');
  ctx.fillStyle = baseGrad;
  ctx.strokeStyle = 'rgba(245, 208, 107, 0.62)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, -64, 104, 128, 14, 4);
  ctx.fill();
  ctx.stroke();

  drawRoundedRect(ctx, -78, 118, 156, 36, 6);
  ctx.fill();
  ctx.stroke();

  // Pedestal gold plaque
  const plateGrad = makeGoldGradient(ctx, -44, 127, 44, 144);
  ctx.fillStyle = plateGrad;
  drawRoundedRect(ctx, -44, 127, 88, 17, 3);
  ctx.fill();
  ctx.fillStyle = '#5B4112';
  ctx.beginPath();
  ctx.arc(-37, 135.5, 1.8, 0, Math.PI * 2);
  ctx.arc(37, 135.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Translucent 3D faceted crystal prism spire
  const glassBody = ctx.createLinearGradient(-68, -145, 76, 104);
  glassBody.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  glassBody.addColorStop(0.32, 'rgba(153, 246, 228, 0.16)');
  glassBody.addColorStop(0.68, 'rgba(245, 208, 107, 0.12)');
  glassBody.addColorStop(1, 'rgba(8, 35, 33, 0.56)');

  ctx.fillStyle = glassBody;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-48, 104);
  ctx.lineTo(-56, -64);
  ctx.lineTo(54, -142);
  ctx.lineTo(68, -118);
  ctx.lineTo(56, 104);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Internal glass prism bevel ridge
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(54, -142);
  ctx.lineTo(-22, -46);
  ctx.lineTo(-14, 104);
  ctx.moveTo(-56, -64);
  ctx.lineTo(-22, -46);
  ctx.moveTo(-22, -46);
  ctx.lineTo(68, -118);
  ctx.stroke();

  // Top prism star glint
  drawFourPointStar(ctx, 54, -142, 16, 'rgba(255, 245, 205, 0.85)');

  // Engraved golden laurel emblem inside crystal (NO number "1"!)
  ctx.save();
  ctx.translate(8, -12);
  const emblemGrad = makeGoldGradient(ctx, -38, -38, 38, 38);
  const drawEmblemSide = (dir: -1 | 1) => {
    const steps = 8;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const ang =
        dir === 1
          ? (66 - t * 124) * (Math.PI / 180)
          : (114 + t * 124) * (Math.PI / 180);
      const lx = Math.cos(ang) * 34;
      const ly = Math.sin(ang) * 34;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + (dir === 1 ? -0.45 : 0.45));
      ctx.fillStyle = emblemGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(7, -4.5, 15, 0);
      ctx.quadraticCurveTo(7, 4.5, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  };
  drawEmblemSide(-1);
  drawEmblemSide(1);

  // Inner subtle crest diamond/star instead of "1"
  ctx.strokeStyle = 'rgba(153, 246, 228, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.stroke();
  drawFourPointStar(ctx, 0, 0, 13, '#FFF5C4');
  ctx.restore();

  // Flowing gold & teal silk filaments sweeping gracefully around crystal
  const silkGold = ctx.createLinearGradient(-115, 85, 105, -135);
  silkGold.addColorStop(0, 'rgba(245, 208, 107, 0.12)');
  silkGold.addColorStop(0.5, 'rgba(245, 208, 107, 0.72)');
  silkGold.addColorStop(1, 'rgba(255, 248, 212, 0.15)');
  ctx.strokeStyle = silkGold;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-105, 82);
  ctx.bezierCurveTo(-48, 40, 88, 18, 84, -46);
  ctx.bezierCurveTo(80, -96, -24, -108, 52, -148);
  ctx.stroke();

  const silkTeal = ctx.createLinearGradient(-95, 58, 95, -96);
  silkTeal.addColorStop(0, 'rgba(45, 212, 191, 0.1)');
  silkTeal.addColorStop(0.5, 'rgba(94, 234, 212, 0.65)');
  silkTeal.addColorStop(1, 'rgba(45, 212, 191, 0.1)');
  ctx.strokeStyle = silkTeal;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-98, 54);
  ctx.bezierCurveTo(-18, 72, 95, 6, 72, -68);
  ctx.bezierCurveTo(56, -116, -32, -88, 22, -145);
  ctx.stroke();

  ctx.restore();
}

export const ShareableAwardModal: React.FC<ShareableAwardModalProps> = ({
  open,
  onClose,
  state,
  payload,
  categories = [],
  notify,
}) => {
  const [format, setFormat] = useState<'square' | 'story'>('square');
  const [designStyle, setDesignStyle] = useState<AwardCardDesignStyle>('crystal');
  const [customBgUrl, setCustomBgUrl] = useState<string>('');
  const [customLayout, setCustomLayout] = useState<CustomTemplateLayout>('left');
  const [customUseLaurel, setCustomUseLaurel] = useState<boolean>(true);

  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [includePrizeInCaption, setIncludePrizeInCaption] = useState(false);
  const [cardDataUrl, setCardDataUrl] = useState<string>('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const customFileRef = useRef<HTMLInputElement | null>(null);

  const portalUrl = useMemo(() => getPortalUrl() || 'https://tnctyhostel.app', []);
  const hostelName = state.cfg.name || 'TENACITY Hostel';
  const shortName = state.cfg.shortName || 'TNCTY';
  const slogan = state.cfg.slogan || 'Comfortable, secure & community-driven student living';

  useEffect(() => {
    if (!open || !payload) return;
    const initCatId = payload.categoryId || categories[0]?.id || '';
    setSelectedCatId(initCatId);
    setIncludePrizeInCaption(false);
    setCopied(false);

    const matchedCat =
      categories.find((c) => c.id === initCatId) ||
      categories.find((c) => c.title === payload.categoryTitle);
    if (matchedCat?.cardDesign) {
      setDesignStyle(matchedCat.cardDesign);
    } else {
      setDesignStyle('crystal');
    }
    setCustomBgUrl(matchedCat?.customTemplateBg || '');
    setCustomLayout(matchedCat?.customTemplateLayout || 'left');
  }, [open, payload, categories]);

  const effectiveCategory = useMemo(() => {
    if (!payload) return { title: '', icon: '🏆', obj: undefined as AwardCategory | undefined };
    const foundById = categories.find((c) => c.id === selectedCatId);
    if (payload.mode === 'nominee' && foundById) {
      return { title: foundById.title, icon: foundById.icon || '🏆', obj: foundById };
    }
    const foundWinnerCat =
      categories.find((c) => c.id === payload.categoryId) ||
      categories.find((c) => c.title === payload.categoryTitle);
    return {
      title: payload.categoryTitle,
      icon: payload.categoryIcon || '🏆',
      obj: foundWinnerCat,
    };
  }, [payload, categories, selectedCatId]);

  const handleSelectCustomFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      // Allow crisp high-resolution custom graphic right in the card studio
      const dataUrl = await compressAwardTemplateImage(file, 450000);
      setCustomBgUrl(dataUrl);
      setDesignStyle('custom');
      notify?.('Custom design background applied! Choose portrait placement below if needed.', 'success');
    } catch (err) {
      notify?.(err instanceof Error ? err.message : 'Could not load image.', 'error');
    }
  };

  const renderCard = useCallback(async () => {
    if (!open || !payload) return;
    setRendering(true);
    try {
      const width = 1080;
      const height = format === 'story' ? 1560 : 1080;
      const isStory = format === 'story';

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const goldBorder = makeGoldGradient(ctx, 0, 0, width, height);
      const photoImg = payload.residentPhoto ? await loadImageSafe(payload.residentPhoto) : null;
      const citationText =
        payload.congratsMessage?.trim() ||
        (payload.mode === 'winner'
          ? `In recognition of outstanding contributions, leadership, and positive impact within the ${hostelName} community.`
          : `Proud resident nominee at ${hostelName}. Cast your vote in the Resident Portal!`);

      const footerBoxH = isStory ? 168 : 142;
      const footerBoxY = height - footerBoxH - 42;

      if (designStyle === 'crystal') {
        // ==========================================
        // DESIGN 1: CRYSTAL & LAUREL (Reference Two-Column Luxury)
        // ==========================================
        const bg = ctx.createRadialGradient(
          width * 0.42,
          height * 0.36,
          60,
          width * 0.5,
          height * 0.5,
          width * 0.88
        );
        bg.addColorStop(0, '#124641');
        bg.addColorStop(0.5, '#072725');
        bg.addColorStop(1, '#031110');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        // Soft calm radial glow behind crystal trophy stage
        const stageGlow = ctx.createRadialGradient(
          width * 0.74,
          isStory ? 690 : 540,
          20,
          width * 0.74,
          isStory ? 690 : 540,
          360
        );
        stageGlow.addColorStop(0, 'rgba(94, 234, 212, 0.16)');
        stageGlow.addColorStop(0.5, 'rgba(245, 208, 107, 0.12)');
        stageGlow.addColorStop(1, 'rgba(3, 17, 16, 0)');
        ctx.fillStyle = stageGlow;
        ctx.fillRect(0, 0, width, height);

        drawCalmGoldTealFilaments(ctx, width, height, isStory);

        ctx.strokeStyle = goldBorder;
        ctx.lineWidth = 3.5;
        drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 28);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(94, 234, 212, 0.22)';
        ctx.lineWidth = 1.2;
        drawRoundedRect(ctx, 44, 44, width - 88, height - 88, 20);
        ctx.stroke();

        drawDiamondCornerOrnament(ctx, 52, 52, 1, 1, goldBorder);
        drawDiamondCornerOrnament(ctx, width - 52, 52, -1, 1, goldBorder);
        drawDiamondCornerOrnament(ctx, 52, height - 52, 1, -1, goldBorder);
        drawDiamondCornerOrnament(ctx, width - 52, height - 52, -1, -1, goldBorder);

        // Original 3D TNCTY logo top-left cleanly without golden outer boundary
        drawOriginalTnctyLogo3D(ctx, 134, isStory ? 112 : 98, isStory ? 1.02 : 0.92, shortName);

        // Centered editorial headline
        const headerY = isStory ? 245 : 194;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFF5D6';
        ctx.font = `italic 500 ${isStory ? 44 : 38}px Georgia, "Times New Roman", serif`;
        ctx.fillText(
          payload.mode === 'winner' ? 'Annual Resident' : 'Award Nominee',
          width / 2,
          headerY - 34
        );

        ctx.fillStyle = goldBorder;
        ctx.font = `900 ${isStory ? 72 : 62}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(payload.mode === 'winner' ? 'AWARD' : 'SPOTLIGHT', width / 2, headerY + 32);

        ctx.fillStyle = '#99F6E4';
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText(
          payload.mode === 'winner' ? 'Presented to' : 'Honouring Resident Nominee',
          width / 2,
          headerY + 68
        );

        // Two-column layout matching reference composition cleanly
        const leftColX = width * 0.31;
        const rightColX = width * 0.74;
        const contentCy = isStory ? 730 : 540;
        const photoCy = contentCy - (isStory ? 110 : 88);
        const photoRadius = isStory ? 112 : 92;

        // Clean framed portrait with full boundaries & diamond-bezel golden laurel
        drawFramedPortraitCircle(ctx, leftColX, photoCy, photoRadius, payload.residentName, photoImg, true);

        // Category label
        const catY = photoCy + photoRadius + (isStory ? 54 : 44);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#F5D06B';
        ctx.font = `700 ${isStory ? 22 : 19.5}px "Plus Jakarta Sans", system-ui, sans-serif`;
        const catLines = wrapCanvasLines(
          ctx,
          `${effectiveCategory.icon || '🏆'}  ${effectiveCategory.title}`,
          430,
          2
        );
        catLines.forEach((line, i) => {
          ctx.fillText(line, leftColX, catY + i * 25);
        });

        // Citation text
        const citStartY = catY + catLines.length * 25 + 14;
        ctx.fillStyle = 'rgba(255, 250, 236, 0.9)';
        ctx.font = `500 ${isStory ? 18 : 16.5}px "DM Sans", system-ui, sans-serif`;
        const citLines = wrapCanvasLines(ctx, citationText, 415, isStory ? 4 : 3);
        citLines.forEach((line, i) => {
          ctx.fillText(line, leftColX, citStartY + i * 23);
        });

        // Brushed gold riveted nameplate plaque
        const plaqueY = citStartY + citLines.length * 23 + 16;
        const plaqueW = 408;
        const plaqueH = 54;
        const plaqueX = leftColX - plaqueW / 2;
        const plaqueGrad = makeGoldGradient(ctx, plaqueX, plaqueY, plaqueX, plaqueY + plaqueH);
        ctx.fillStyle = plaqueGrad;
        ctx.strokeStyle = '#FFF5C4';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#6A4D16';
        ctx.beginPath();
        ctx.arc(plaqueX + 12, plaqueY + 12, 2.2, 0, Math.PI * 2);
        ctx.arc(plaqueX + plaqueW - 12, plaqueY + 12, 2.2, 0, Math.PI * 2);
        ctx.arc(plaqueX + 12, plaqueY + plaqueH - 12, 2.2, 0, Math.PI * 2);
        ctx.arc(plaqueX + plaqueW - 12, plaqueY + plaqueH - 12, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#181004';
        ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
        const nameFit = wrapCanvasLines(ctx, payload.residentName.toUpperCase(), plaqueW - 44, 1);
        ctx.fillText(nameFit[0] || payload.residentName.toUpperCase(), leftColX, plaqueY + 34);

        const dateY = plaqueY + plaqueH + 28;
        ctx.fillStyle = '#99F6E4';
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillText(
          `Presented · ${payload.semesterLabel || state.cfg.sem || 'Annual Awards'}`,
          leftColX,
          dateY
        );
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`${hostelName.toUpperCase()} MANAGEMENT`, leftColX, dateY + 24);

        // 3D Crystal prism trophy on right column (NO "1")
        drawCrystalPrismTrophyClean(ctx, rightColX, contentCy + (isStory ? 10 : 8), isStory ? 1.24 : 1.02);
      } else if (designStyle === 'velvet') {
        // ==========================================
        // DESIGN 2: EMERALD ARCH CREST
        // ==========================================
        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#04211F');
        bg.addColorStop(0.5, '#0D3C38');
        bg.addColorStop(1, '#021211');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        const centerGlow = ctx.createRadialGradient(width / 2, isStory ? 470 : 380, 20, width / 2, isStory ? 470 : 380, 440);
        centerGlow.addColorStop(0, 'rgba(45, 212, 191, 0.22)');
        centerGlow.addColorStop(0.45, 'rgba(245, 208, 107, 0.14)');
        centerGlow.addColorStop(1, 'rgba(2, 18, 17, 0)');
        ctx.fillStyle = centerGlow;
        ctx.fillRect(0, 0, width, height);

        drawCalmGoldTealFilaments(ctx, width, height, isStory);

        ctx.strokeStyle = goldBorder;
        ctx.lineWidth = 4;
        drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 34);
        ctx.stroke();

        // Top Original 3D Logo
        drawOriginalTnctyLogo3D(ctx, width / 2, isStory ? 96 : 86, 0.85, shortName);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#99F6E4';
        ctx.font = '700 17px "JetBrains Mono", monospace';
        ctx.fillText(
          payload.mode === 'winner' ? 'OFFICIAL AWARD RECIPIENT' : 'OFFICIAL AWARD NOMINEE',
          width / 2,
          isStory ? 202 : 178
        );

        ctx.fillStyle = '#FFF9E6';
        ctx.font = `800 ${isStory ? 42 : 36}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(`${effectiveCategory.icon || '🏆'}  ${effectiveCategory.title}`, width / 2, isStory ? 252 : 222);

        // Arched Portrait Frame with calm gold + teal halo
        const cx = width / 2;
        const cy = isStory ? 495 : 405;
        const rw = isStory ? 228 : 194;
        const rh = isStory ? 268 : 226;

        ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cx - rw / 2 - 14, cy - rh / 2 - 14, rw + 28, rh + 28, 115);
        ctx.stroke();

        ctx.strokeStyle = goldBorder;
        ctx.lineWidth = 6;
        drawRoundedRect(ctx, cx - rw / 2 - 6, cy - rh / 2 - 6, rw + 12, rh + 12, 108);
        ctx.stroke();

        ctx.save();
        drawRoundedRect(ctx, cx - rw / 2, cy - rh / 2, rw, rh, 102);
        ctx.clip();
        if (photoImg) {
          drawCoverImage(ctx, photoImg, cx - rw / 2, cy - rh / 2, rw, rh);
        } else {
          ctx.fillStyle = '#0E3B37';
          ctx.fillRect(cx - rw / 2, cy - rh / 2, rw, rh);
          ctx.fillStyle = '#F5D06B';
          ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials(payload.residentName), cx, cy + 4);
          ctx.textBaseline = 'alphabetic';
        }
        ctx.restore();

        // Gold Ribbon Name Plaque
        const plaqueY = cy + rh / 2 + (isStory ? 38 : 28);
        const plaqueW = 540;
        const plaqueH = 62;
        const plaqueX = cx - plaqueW / 2;
        ctx.fillStyle = makeGoldGradient(ctx, plaqueX, plaqueY, plaqueX + plaqueW, plaqueY + plaqueH);
        drawRoundedRect(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 14);
        ctx.fill();

        ctx.fillStyle = '#061B19';
        ctx.font = '900 29px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(payload.residentName.toUpperCase(), cx, plaqueY + 40);

        const citY = plaqueY + plaqueH + (isStory ? 44 : 34);
        ctx.fillStyle = 'rgba(255, 250, 236, 0.92)';
        ctx.font = `italic 500 ${isStory ? 22 : 19.5}px "DM Sans", system-ui, sans-serif`;
        const lines = wrapCanvasLines(ctx, citationText, width - 200, isStory ? 4 : 2);
        lines.forEach((l, i) => ctx.fillText(l, cx, citY + i * 28));
      } else if (designStyle === 'executive') {
        // ==========================================
        // DESIGN 3: OBSIDIAN GALLERY PILLAR
        // ==========================================
        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#071413');
        bg.addColorStop(0.55, '#040C0C');
        bg.addColorStop(1, '#092422');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        drawCalmGoldTealFilaments(ctx, width, height, isStory);

        // Twin brushed-gold + teal architectural side pillars
        ctx.fillStyle = goldBorder;
        ctx.fillRect(36, 36, 10, height - 72);
        ctx.fillRect(width - 46, 36, 10, height - 72);
        ctx.fillStyle = 'rgba(45, 212, 191, 0.48)';
        ctx.fillRect(52, 56, 3, height - 112);
        ctx.fillRect(width - 55, 56, 3, height - 112);

        ctx.strokeStyle = 'rgba(245, 208, 107, 0.42)';
        ctx.lineWidth = 1.6;
        drawRoundedRect(ctx, 68, 46, width - 136, height - 92, 22);
        ctx.stroke();

        // Top-left 3D Logo + Right Semester Label
        drawOriginalTnctyLogo3D(ctx, 152, isStory ? 116 : 102, 0.85, shortName);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#99F6E4';
        ctx.font = '600 17px "JetBrains Mono", monospace';
        ctx.fillText(payload.semesterLabel || state.cfg.sem || 'Annual Awards', width - 96, isStory ? 118 : 104);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#F5D06B';
        ctx.font = '700 20px "JetBrains Mono", monospace';
        ctx.fillText(`${hostelName.toUpperCase()} HONOUR ROLL`, width / 2, isStory ? 236 : 194);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${isStory ? 44 : 38}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(`${effectiveCategory.icon || '🏆'}  ${effectiveCategory.title}`, width / 2, isStory ? 290 : 242);

        // Framed Rounded-Square Gallery Portrait with Gold & Teal Borders
        const cx = width / 2;
        const cy = isStory ? 535 : 432;
        const sz = isStory ? 248 : 206;

        ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cx - sz / 2 - 14, cy - sz / 2 - 14, sz + 28, sz + 28, 28);
        ctx.stroke();

        ctx.strokeStyle = goldBorder;
        ctx.lineWidth = 5;
        drawRoundedRect(ctx, cx - sz / 2 - 5, cy - sz / 2 - 5, sz + 10, sz + 10, 22);
        ctx.stroke();

        ctx.save();
        drawRoundedRect(ctx, cx - sz / 2, cy - sz / 2, sz, sz, 18);
        ctx.clip();
        if (photoImg) {
          drawCoverImage(ctx, photoImg, cx - sz / 2, cy - sz / 2, sz, sz);
        } else {
          ctx.fillStyle = '#123A36';
          ctx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
          ctx.fillStyle = '#F5D06B';
          ctx.font = '800 56px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials(payload.residentName), cx, cy + 4);
          ctx.textBaseline = 'alphabetic';
        }
        ctx.restore();

        ctx.textAlign = 'center';
        ctx.fillStyle = goldBorder;
        ctx.font = `900 ${isStory ? 44 : 38}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(payload.residentName.toUpperCase(), cx, cy + sz / 2 + (isStory ? 66 : 52));

        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.font = `500 ${isStory ? 21 : 18.5}px "DM Sans", system-ui, sans-serif`;
        const lines = wrapCanvasLines(ctx, citationText, width - 220, isStory ? 4 : 2);
        lines.forEach((l, i) => ctx.fillText(l, cx, cy + sz / 2 + (isStory ? 112 : 90) + i * 27));
      } else {
        // ==========================================
        // DESIGN 4: CUSTOM UPLOADED DESIGN STUDIO (Smart Auto-Compositor)
        // ==========================================
        const bgImg = customBgUrl ? await loadImageSafe(customBgUrl) : null;
        if (bgImg && bgImg.width > 0 && bgImg.height > 0) {
          drawCoverImage(ctx, bgImg, 0, 0, width, height);
          // Balanced subtle dark gradient wash to guarantee sharp text & QR legibility over custom art
          const scrim = ctx.createLinearGradient(0, 0, 0, height);
          scrim.addColorStop(0, 'rgba(3, 18, 17, 0.36)');
          scrim.addColorStop(0.5, 'rgba(3, 18, 17, 0.28)');
          scrim.addColorStop(1, 'rgba(3, 18, 17, 0.78)');
          ctx.fillStyle = scrim;
          ctx.fillRect(0, 0, width, height);
        } else {
          // Graceful TNCTY obsidian-teal fallback canvas when no custom template image is uploaded yet
          const fallbackBg = ctx.createLinearGradient(0, 0, width, height);
          fallbackBg.addColorStop(0, '#092B28');
          fallbackBg.addColorStop(1, '#031312');
          ctx.fillStyle = fallbackBg;
          ctx.fillRect(0, 0, width, height);
          drawCalmGoldTealFilaments(ctx, width, height, isStory);
        }

        // Refined hairline gold border frame
        ctx.strokeStyle = 'rgba(245, 208, 107, 0.65)';
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, 26, 26, width - 52, height - 52, 26);
        ctx.stroke();

        // Top-left 3D TNCTY badge cleanly placed
        drawOriginalTnctyLogo3D(ctx, 118, 92, 0.78, shortName);

        const bodyMidY = isStory ? 650 : 480;
        const portraitRadius = isStory ? 128 : 112;

        if (customLayout === 'center') {
          const portraitCy = isStory ? 465 : 370;
          drawFramedPortraitCircle(
            ctx,
            width / 2,
            portraitCy,
            portraitRadius,
            payload.residentName,
            photoImg,
            customUseLaurel
          );

          // Frosted dark obsidian glass card beneath centered photo
          const panelY = portraitCy + portraitRadius + 36;
          const panelH = footerBoxY - panelY - 26;
          ctx.fillStyle = 'rgba(4, 21, 20, 0.72)';
          ctx.strokeStyle = 'rgba(245, 208, 107, 0.45)';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, 84, panelY, width - 168, panelH, 22);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'center';
          ctx.fillStyle = '#99F6E4';
          ctx.font = '700 18px "JetBrains Mono", monospace';
          ctx.fillText(
            `${effectiveCategory.icon || '🏆'}  ${effectiveCategory.title.toUpperCase()}`,
            width / 2,
            panelY + 42
          );

          ctx.fillStyle = '#FFF7D6';
          ctx.font = `900 ${isStory ? 42 : 36}px "Plus Jakarta Sans", system-ui, sans-serif`;
          ctx.fillText(payload.residentName.toUpperCase(), width / 2, panelY + 92);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.font = '500 18px "DM Sans", system-ui, sans-serif';
          const cLines = wrapCanvasLines(ctx, citationText, width - 240, 3);
          cLines.forEach((line, idx) => {
            ctx.fillText(line, width / 2, panelY + 132 + idx * 26);
          });
        } else {
          // 'left' or 'right' two-column safe-zone compositing
          const portraitOnLeft = customLayout === 'left';
          const pCx = portraitOnLeft ? 265 : width - 265;
          const textX = portraitOnLeft ? 480 : 88;
          const textW = 500;

          drawFramedPortraitCircle(
            ctx,
            pCx,
            bodyMidY - 24,
            portraitRadius,
            payload.residentName,
            photoImg,
            customUseLaurel
          );

          // Frosted dark glass text card beside the photo so any background artwork stays crisp
          const cardH = isStory ? 390 : 340;
          const cardY = bodyMidY - cardH / 2 - 12;
          ctx.fillStyle = 'rgba(4, 21, 20, 0.74)';
          ctx.strokeStyle = 'rgba(245, 208, 107, 0.45)';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, textX - 24, cardY, textW + 24, cardH, 22);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.fillStyle = '#99F6E4';
          ctx.font = '700 15.5px "JetBrains Mono", monospace';
          ctx.fillText(
            payload.mode === 'winner' ? 'OFFICIAL AWARD WINNER' : 'AWARD NOMINEE SPOTLIGHT',
            textX + 6,
            cardY + 42
          );

          ctx.fillStyle = '#F5D06B';
          ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
          const catL = wrapCanvasLines(
            ctx,
            `${effectiveCategory.icon || '🏆'}  ${effectiveCategory.title}`,
            textW - 24,
            2
          );
          catL.forEach((l, i) => ctx.fillText(l, textX + 6, cardY + 78 + i * 30));

          const nameBlockY = cardY + 78 + catL.length * 30 + 18;
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 32px "Plus Jakarta Sans", system-ui, sans-serif';
          const nLines = wrapCanvasLines(ctx, payload.residentName.toUpperCase(), textW - 24, 2);
          nLines.forEach((l, i) => ctx.fillText(l, textX + 6, nameBlockY + i * 38));

          const msgStartY = nameBlockY + nLines.length * 38 + 14;
          ctx.fillStyle = 'rgba(255, 250, 232, 0.9)';
          ctx.font = '500 17px "DM Sans", system-ui, sans-serif';
          const mLines = wrapCanvasLines(ctx, citationText, textW - 24, 3);
          mLines.forEach((l, i) => ctx.fillText(l, textX + 6, msgStartY + i * 24));
        }
      }

      // ==========================================
      // COMMON SLEEK FOOTER PLAQUE & SCANNABLE QR CODE (All Designs)
      // ==========================================
      const footerBg = ctx.createLinearGradient(56, footerBoxY, width - 56, footerBoxY);
      footerBg.addColorStop(0, 'rgba(4, 21, 20, 0.94)');
      footerBg.addColorStop(1, 'rgba(10, 44, 42, 0.9)');
      ctx.fillStyle = footerBg;
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.42)';
      ctx.lineWidth = 1.6;
      drawRoundedRect(ctx, 56, footerBoxY, width - 112, footerBoxH, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = goldBorder;
      drawRoundedRect(ctx, 72, footerBoxY + 20, 5, footerBoxH - 40, 3);
      ctx.fill();

      const qrSize = isStory ? 118 : 102;
      const qrDataUrl = await QRCode.toDataURL(portalUrl, {
        width: qrSize * 2,
        margin: 1,
        color: {
          dark: '#072422',
          light: '#FFFDF7',
        },
      });
      const qrImg = await loadImageSafe(qrDataUrl);
      const qrX = width - 56 - qrSize - 20;
      const qrY = footerBoxY + (footerBoxH - qrSize) / 2;

      if (qrImg) {
        ctx.fillStyle = '#FFFDF7';
        ctx.strokeStyle = 'rgba(245, 208, 107, 0.65)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, qrX - 6, qrY - 6, qrSize + 12, qrSize + 12, 11);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
      }

      ctx.textAlign = 'left';
      const textLeftX = 94;
      const maxTextW = qrX - textLeftX - 24;

      ctx.fillStyle = '#F5D06B';
      ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`Life at ${hostelName}`, textLeftX, footerBoxY + 38);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.font = '500 15.5px "DM Sans", system-ui, sans-serif';
      const sloganLines = wrapCanvasLines(ctx, slogan, maxTextW, 2);
      sloganLines.forEach((line, idx) => {
        ctx.fillText(line, textLeftX, footerBoxY + 66 + idx * 22);
      });

      ctx.fillStyle = '#99F6E4';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('Scan QR to visit portal & apply', textLeftX, footerBoxY + footerBoxH - 22);

      const dataUrl = canvas.toDataURL('image/png');
      setCardDataUrl(dataUrl);
      canvas.toBlob((blob) => {
        setCardBlob(blob);
      }, 'image/png');
    } finally {
      setRendering(false);
    }
  }, [
    open,
    payload,
    format,
    designStyle,
    customBgUrl,
    customLayout,
    customUseLaurel,
    effectiveCategory,
    hostelName,
    shortName,
    slogan,
    state.cfg.sem,
    portalUrl,
  ]);

  useEffect(() => {
    void renderCard();
  }, [renderCard]);

  if (!payload) return null;

  const trimmedPrizeMessage = (payload.prizeMessage || '').trim();
  const fileSafeName = `${shortName.toLowerCase()}-${payload.mode}-${payload.residentName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.png`;

  const baseCaption =
    payload.mode === 'winner'
      ? `🏆 Proud moment at ${hostelName}! ${payload.residentName} won "${effectiveCategory.title}" (${payload.semesterLabel || state.cfg.sem})! ${slogan} — Explore student living & apply: ${portalUrl}`
      : `✨ ${payload.residentName} is nominated for "${effectiveCategory.title}" at ${hostelName} (${payload.semesterLabel || state.cfg.sem})! Cast your vote or check out student living at TNCTY: ${portalUrl}`;

  const shareCaption =
    includePrizeInCaption && trimmedPrizeMessage
      ? `${baseCaption}\n\n🎁 Award / Prize Note: ${trimmedPrizeMessage}`
      : baseCaption;

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(shareCaption)}`;

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(shareCaption);
      setCopied(true);
      notify?.('Share caption & hostel link copied!', 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      notify?.('Could not access clipboard on this device.', 'error');
    }
  };

  const handleNativeShare = async () => {
    setSharing(true);
    try {
      const shareObj: ShareData = {
        title: `${effectiveCategory.title} — ${hostelName}`,
        text: shareCaption,
        url: portalUrl,
      };
      if (cardBlob && typeof File !== 'undefined') {
        const pngFile = new File([cardBlob], fileSafeName, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [pngFile] })) {
          await navigator.share({
            title: shareObj.title,
            text: shareCaption,
            files: [pngFile],
          });
          notify?.('Award card shared!', 'success');
          return;
        }
      }
      if (navigator.share) {
        await navigator.share(shareObj);
        notify?.('Award details shared!', 'success');
        return;
      }
      await handleCopyCaption();
      notify?.('Direct share unavailable here — download the PNG card or use WhatsApp.', 'info');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify?.('Share cancelled or not supported in this frame — download PNG directly below.', 'info');
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        payload.mode === 'winner'
          ? 'Award Winner Card Studio — Choose Design'
          : 'Nominee Spotlight Card Studio'
      }
      subtitle={`${effectiveCategory.title} · Includes 3D TNCTY crest, gold & teal filaments, and portal QR`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Design Template Selector & Aspect Ratio */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ui-heading)]">
              <LayoutTemplate className="w-4 h-4 text-[#C6A15B]" />
              Award Card Design Style:
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] rounded-xl">
              <button
                type="button"
                onClick={() => setFormat('square')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === 'square'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                Square (1:1)
              </button>
              <button
                type="button"
                onClick={() => setFormat('story')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  format === 'story'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                Story (9:16)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AWARD_DESIGN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDesignStyle(opt.id)}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  designStyle === opt.id
                    ? 'border-[#C6A15B] bg-[#0A2624] text-white shadow-md ring-1 ring-[#C6A15B]'
                    : 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] hover:border-[#C6A15B]/50'
                }`}
              >
                <div className="font-bold text-xs text-[#C6A15B] dark:text-[#F5D06B] mb-0.5">
                  {opt.title}
                </div>
                <div className="text-[10px] opacity-85 leading-tight">{opt.shortDesc}</div>
              </button>
            ))}
          </div>

          {/* Custom Design Studio Controls */}
          {designStyle === 'custom' && (
            <div className="rounded-xl border border-[#C6A15B]/55 bg-[var(--ui-surface-subtle)] p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ui-heading)]">
                  Custom Background Artwork &amp; Photo Safe-Zone Placement
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={customFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleSelectCustomFile}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => customFileRef.current?.click()}
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {customBgUrl ? 'Replace Design Image' : 'Upload Design Image'}
                  </Button>
                  {customBgUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCustomBgUrl('')}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--ui-muted)]">Photo placement:</span>
                  {(
                    [
                      ['left', 'Portrait Left'],
                      ['center', 'Centered'],
                      ['right', 'Portrait Right'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCustomLayout(val)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        customLayout === val
                          ? 'bg-[#0A2624] text-[#F5D06B] border-[#C6A15B]'
                          : 'bg-[var(--ui-surface)] text-[var(--ui-ink)] border-[var(--ui-border)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ui-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={customUseLaurel}
                    onChange={(e) => setCustomUseLaurel(e.target.checked)}
                    className="rounded accent-[#C6A15B]"
                  />
                  Include golden laurel emblem around photo
                </label>
              </div>
            </div>
          )}

          {payload.mode === 'nominee' && categories.length > 0 && (
            <div className="flex items-center gap-2 min-w-0 pt-1">
              <label className="text-xs font-medium text-[var(--ui-muted)] whitespace-nowrap">
                Category:
              </label>
              <select
                value={selectedCatId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCatId(nextId);
                  const nextCat = categories.find((c) => c.id === nextId);
                  if (nextCat?.cardDesign) {
                    setDesignStyle(nextCat.cardDesign);
                    if (nextCat.customTemplateBg) setCustomBgUrl(nextCat.customTemplateBg);
                    if (nextCat.customTemplateLayout) setCustomLayout(nextCat.customTemplateLayout);
                  }
                }}
                className="text-xs font-semibold bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-lg px-2.5 py-1.5 text-[var(--ui-heading)] max-w-[260px]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon ? `${c.icon} ` : ''}
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* High-Resolution Card Preview */}
        <div className="rounded-2xl border border-[var(--ui-border)] bg-[#061C1B] p-4 flex items-center justify-center">
          {cardDataUrl ? (
            <img
              src={cardDataUrl}
              alt={`${payload.residentName} — ${effectiveCategory.title}`}
              className={`rounded-xl shadow-2xl border border-[#C6A15B]/45 object-contain transition-opacity duration-200 ${
                rendering ? 'opacity-65' : 'opacity-100'
              } ${format === 'story' ? 'max-h-[430px] w-auto' : 'max-h-[375px] w-auto'}`}
            />
          ) : (
            <div className="py-20 text-center space-y-2 text-[#99F6E4]">
              <Sparkles className="w-7 h-7 mx-auto text-[#F5D06B]" />
              <div className="text-xs font-semibold">Crafting gold &amp; teal award card...</div>
            </div>
          )}
        </div>

        {/* Separate Award / Prize Message Accompanying Card */}
        {trimmedPrizeMessage && (
          <div className="rounded-xl border border-[#C6A15B]/60 bg-gradient-to-r from-[#FCF7EC] to-[#EFF7F5] dark:from-[#2C2412] dark:to-[#112F2C] p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-1.5">
                <Gift className="w-4 h-4 shrink-0" />
                Accompanying Award / Prize Details (Separate from Card)
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ui-ink)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includePrizeInCaption}
                  onChange={(e) => setIncludePrizeInCaption(e.target.checked)}
                  className="rounded accent-[#C6A15B]"
                />
                Include in shared text caption
              </label>
            </div>
            <p className="text-[var(--ui-ink)] leading-relaxed">{trimmedPrizeMessage}</p>
          </div>
        )}

        {/* Share Caption Preview */}
        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 text-xs text-[var(--ui-muted)] leading-relaxed">
          <div className="font-semibold text-[var(--ui-heading)] mb-1 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#C6A15B]" />
            Share Caption &amp; Hostel Invite Link
          </div>
          <p className="select-all whitespace-pre-line">{shareCaption}</p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="gold"
              size="sm"
              disabled={!cardDataUrl || sharing}
              onClick={handleNativeShare}
            >
              <Share2 className="w-3.5 h-3.5" />
              {sharing ? 'Sharing...' : 'Share Card'}
            </Button>

            {cardDataUrl && (
              <a
                href={cardDataUrl}
                download={fileSafeName}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)] text-[var(--ui-ink)] transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download PNG
              </a>
            )}

            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#1B7A4B] hover:bg-[#16653E] text-white transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>

            <Button variant="secondary" size="sm" onClick={handleCopyCaption}>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied!' : 'Copy Caption'}
            </Button>
          </div>

          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
