import crypto from 'crypto';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users, UserRole } from '../../db/schema.ts';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat: number;
  exp: number;
}

declare global {
  var __searchyAuthSecret: Buffer | undefined;
}

function getSigningSecret(): Buffer {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!globalThis.__searchyAuthSecret) {
    globalThis.__searchyAuthSecret = crypto.randomBytes(32);
  }
  return globalThis.__searchyAuthSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;

  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;

  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

export function signSessionToken(user: SessionUser, ttlSeconds = 86400): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    } satisfies TokenPayload)
  );
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${header}.${payload}`)
    .digest('base64url');

  return `${header}.${payload}.${signature}`;
}

export function verifySessionToken(token: string): SessionUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, payload, sig] = parts;
  if (!header || !payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.exp || parsed.exp <= nowSec) {
      return null;
    }
    return {
      id: parsed.sub,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function signGuestOrderToken(orderId: string, ttlSeconds = 7200): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = base64UrlEncode(JSON.stringify({ orderId, exp }));
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`guest:${body}`)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyGuestOrderToken(token: string, orderId: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const [body, sig] = token.split('.');
  if (!body || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`guest:${body}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return parsed.orderId === orderId && parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function isStaffRole(role?: string | null): boolean {
  return role === 'OWNER' || role === 'MANAGER' || role === 'EDITOR' || role === 'OPERATOR';
}

export async function getAuthStatus(): Promise<{
  ownerClaimed: boolean;
  envPasscodeConfigured: boolean;
}> {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && envPasscode.length > 0) {
    return { ownerClaimed: true, envPasscodeConfigured: true };
  }

  const existingOwners = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'OWNER'), eq(users.ownerClaimed, true), ne(users.passwordHash, '')))
    .limit(1);

  return {
    ownerClaimed: existingOwners.length > 0,
    envPasscodeConfigured: false,
  };
}

export function verifyEnvAdminPasscode(candidate: string): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (!envPasscode) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(envPasscode);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
