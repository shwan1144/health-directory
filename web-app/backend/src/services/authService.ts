import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

const LEGACY_ITERATIONS = 10000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface AuthTokenPayload {
  userId: number;
  username: string;
  role: 'admin' | 'staff';
  isSuperAdmin: boolean;
}

export function generateSalt(byteLength = 16): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function hashPassword(password: string, salt: string): string {
  const derived = crypto.scryptSync(password, salt, 64).toString('base64');
  return `scrypt$${derived}`;
}

/**
 * Verifies both new scrypt$ hashes AND legacy Flutter desktop HMAC-SHA256
 * hashes so migrated users from contracts.db can log in without resetting passwords.
 */
export function verifyPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  if (expectedHash.startsWith('scrypt$')) {
    const actual = hashPassword(password, salt);
    const a = Buffer.from(actual, 'utf8');
    const b = Buffer.from(expectedHash, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  const keyBuf = Buffer.from(salt, 'utf8');
  let digest: Buffer = crypto.createHmac('sha256', keyBuf).update(password, 'utf8').digest();
  for (let i = 1; i < LEGACY_ITERATIONS; i++) {
    digest = crypto.createHmac('sha256', keyBuf).update(digest).digest();
  }
  const actual = digest.toString('base64');
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function generateRecoveryCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) {
      part += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    groups.push(part);
  }
  return groups.join('-');
}

export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function signToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
  } catch {
    return null;
  }
}
