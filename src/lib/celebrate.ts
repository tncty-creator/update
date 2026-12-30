/**
 * Lightweight, high-performance canvas confetti celebration engine.
 * Zero external libraries, smooth 60fps physics, auto-cleans up.
 */

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
  shape: 'rect' | 'circle' | 'ribbon';
}

const CELEBRATION_COLORS = [
  '#C6A15B', // TNCTY Gold
  '#F0D38E', // Light Gold
  '#17665E', // TNCTY Emerald Teal
  '#239488', // Bright Teal
  '#287B58', // Forest Green
  '#3B82F6', // Vibrant Blue
  '#EC4899', // Pink Spark
  '#8B5CF6', // Purple
  '#F59E0B', // Amber
];

let activeCanvas: HTMLCanvasElement | null = null;
let animationFrameId: number | null = null;

export function triggerConfetti(options?: {
  particleCount?: number;
  origin?: { x: number; y: number };
  spread?: number;
  colors?: string[];
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // Cancel prior animation if still running
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  if (activeCanvas && activeCanvas.parentNode) {
    activeCanvas.parentNode.removeChild(activeCanvas);
    activeCanvas = null;
  }

  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.top = '0';
  canvas.style.left = '0';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '99999';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  activeCanvas = canvas;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const count = options?.particleCount || 75;
  const colors = options?.colors || CELEBRATION_COLORS;
  const originX = options?.origin?.x ?? window.innerWidth / 2;
  const originY = options?.origin?.y ?? window.innerHeight * 0.45;

  const particles: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.random() * 360 * Math.PI) / 180;
    const speed = Math.random() * 9 + 4;
    const shapes: Array<'rect' | 'circle' | 'ribbon'> = ['rect', 'circle', 'ribbon'];
    particles.push({
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 4,
      vy: Math.sin(angle) * speed - Math.random() * 7 - 3,
      size: Math.random() * 8 + 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 12,
      opacity: 1,
      shape: shapes[Math.floor(Math.random() * shapes.length)],
    });
  }

  const gravity = 0.32;
  const drag = 0.985;
  let startTime = performance.now();

  function animate(now: number) {
    const elapsed = now - startTime;
    if (!ctx || !canvas) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let aliveCount = 0;
    for (const p of particles) {
      p.vx *= drag;
      p.vy = p.vy * drag + gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.rotationSpeed;
      if (elapsed > 1200) {
        p.opacity = Math.max(0, p.opacity - 0.025);
      }

      if (p.opacity > 0.01 && p.y < canvas.height + 20) {
        aliveCount++;
        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.size, -p.size / 4, p.size * 2, p.size / 2);
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }
        ctx.restore();
      }
    }

    if (aliveCount > 0 && elapsed < 3200) {
      animationFrameId = requestAnimationFrame(animate);
    } else {
      if (canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
      activeCanvas = null;
      animationFrameId = null;
    }
  }

  animationFrameId = requestAnimationFrame(animate);
}
