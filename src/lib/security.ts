/**
 * Real browser-native cryptographic security engine for TENACITY Hostel:
 * - RFC 6238 TOTP (Google Authenticator / Authy / Microsoft Authenticator)
 *   using Web Crypto HMAC-SHA-1 — works 100% offline with zero SMS cost.
 * - Salted PBKDF2-SHA-256 (120,000 iterations) for Factor 3 security passphrase.
 * - One-time emergency recovery codes stored only as SHA-256 hashes.
 * - Progressive brute-force login lockout manager.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const LOCK_STORAGE_KEY = 'tncty_sec_lock_v1';
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// ---------- Base32 (RFC 4648) ----------
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// ---------- Factor 2: RFC 6238 TOTP ----------
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20)); // 160-bit secret
}

export function formatTotpSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export function buildOtpAuthUri(
  secret: string,
  accountLabel = 'm.phixy@gmail.com',
  issuer = 'TENACITY Hostel'
): string {
  const label = encodeURIComponent(`${issuer}:${accountLabel}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

async function computeTotpAtStep(secret: string, step: number): Promise<string> {
  const keyBytes = base32Decode(secret);
  const counter = new Uint8Array(8);
  let remaining = step;
  for (let i = 7; i >= 0; i--) {
    counter[i] = remaining & 0xff;
    remaining = Math.floor(remaining / 256);
  }
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', cryptoKey, counter.buffer as ArrayBuffer)
  );
  const offset = sig[sig.length - 1] & 0x0f;
  const bin =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

export async function verifyTotpCode(
  secret: string,
  inputCode: string,
  lastUsedStep?: number
): Promise<{ valid: boolean; step?: number }> {
  const clean = inputCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean) || !secret) return { valid: false };

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  // Allow ±1 step (30s) clock drift, but reject any already-used step (replay defense)
  for (const delta of [-1, 0, 1]) {
    const step = currentStep + delta;
    if (lastUsedStep !== undefined && step <= lastUsedStep) continue;
    const expected = await computeTotpAtStep(secret, step);
    if (constantTimeEqual(clean, expected)) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

// ---------- Factor 3: Salted PBKDF2-SHA-256 Passphrase ----------
export async function hashSecretPbkdf2(plain: string): Promise<string> {
  const salt = randomBytes(16);
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(plain),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifySecretPbkdf2(
  plain: string,
  stored: string
): Promise<boolean> {
  if (!plain || !stored || !stored.startsWith('pbkdf2$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const salt = hexToBytes(parts[1]);
  const expectedHex = parts[2];
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(plain),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return constantTimeEqual(bytesToHex(new Uint8Array(derived)), expectedHex);
}

// ---------- One-Time Recovery Codes ----------
async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return bytesToHex(new Uint8Array(buf));
}

export async function generateRecoveryCodes(): Promise<{
  plainCodes: string[];
  hashes: string[];
}> {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plainCodes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const bytes = randomBytes(8);
    const raw = Array.from(bytes, (b) => chars[b % chars.length]).join('');
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plainCodes.push(formatted);
    hashes.push(await sha256Hex(`tncty-rc:${raw}`));
  }
  return { plainCodes, hashes };
}

export async function verifyAndConsumeRecoveryCode(
  input: string,
  hashes: string[]
): Promise<{ valid: boolean; remaining: string[] }> {
  const normalized = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length !== 8 || hashes.length === 0) {
    return { valid: false, remaining: hashes };
  }
  const digest = await sha256Hex(`tncty-rc:${normalized}`);
  const matchIdx = hashes.findIndex((h) => constantTimeEqual(h, digest));
  if (matchIdx === -1) return { valid: false, remaining: hashes };
  const remaining = hashes.filter((_, idx) => idx !== matchIdx);
  return { valid: true, remaining };
}

// ---------- Brute-Force Lockout Manager ----------
interface LockRecord {
  attempts: number;
  lockedUntil: number;
}

function readLockRecord(): LockRecord {
  try {
    const raw = localStorage.getItem(LOCK_STORAGE_KEY);
    if (!raw) return { attempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LockRecord>;
    return {
      attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

export function getLockoutStatus(): {
  locked: boolean;
  remainingSeconds: number;
  attempts: number;
} {
  const rec = readLockRecord();
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return {
      locked: true,
      remainingSeconds: Math.ceil((rec.lockedUntil - now) / 1000),
      attempts: rec.attempts,
    };
  }
  return { locked: false, remainingSeconds: 0, attempts: rec.attempts };
}

export function recordFailedAuthAttempt(): {
  locked: boolean;
  attemptsLeft: number;
  remainingSeconds: number;
} {
  const rec = readLockRecord();
  const nextAttempts = rec.lockedUntil > Date.now() ? rec.attempts : rec.attempts + 1;
  const locked = nextAttempts >= MAX_FAILED_ATTEMPTS;
  const next: LockRecord = {
    attempts: nextAttempts,
    lockedUntil: locked ? Date.now() + LOCKOUT_DURATION_MS : 0,
  };
  try {
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return {
    locked,
    attemptsLeft: Math.max(0, MAX_FAILED_ATTEMPTS - nextAttempts),
    remainingSeconds: locked ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : 0,
  };
}

export function clearFailedAuthAttempts(): void {
  try {
    localStorage.removeItem(LOCK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

// ---------- Safe External URL Validator ----------
export function sanitizeExternalUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}
