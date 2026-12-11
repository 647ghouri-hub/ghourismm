import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let warnedFallback = false;
let cachedProjectId: string | null = null;

function getFallbackProjectId(): string {
  if (cachedProjectId !== null) return cachedProjectId;
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(__dirname, 'firebase-applet-config.json'),
      path.resolve(__dirname, '..', 'firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    const configPath = candidates.find((p) => fs.existsSync(p));
    if (configPath) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      cachedProjectId = parsed.projectId?.trim() || process.env.GOOGLE_CLOUD_PROJECT || 'local';
    } else {
      cachedProjectId = process.env.GOOGLE_CLOUD_PROJECT || 'local';
    }
  } catch {
    cachedProjectId = process.env.GOOGLE_CLOUD_PROJECT || 'local';
  }
  return cachedProjectId;
}

function getEncryptionKey(): Buffer {
  const envSecret = process.env.PROVIDER_ENCRYPTION_KEY?.trim();
  if (!envSecret && !warnedFallback) {
    warnedFallback = true;
    console.warn(
      '[security] PROVIDER_ENCRYPTION_KEY is not set; using deterministic project fallback key derivation. Set a 32+ char PROVIDER_ENCRYPTION_KEY in production.'
    );
  }
  const seed = envSecret || `ghourismm-key-${getFallbackProjectId()}`;
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new Error('Stored API key is missing or corrupted. Please edit the provider and re-save its API key.');
  }
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const data = Buffer.from(dataHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    throw new Error('Stored API key could not be decrypted. Please edit the provider and re-save its API key.');
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function maskSecretKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return trimmed.length <= 2 ? '****' : `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-4)}`;
}

export function generateUserApiKey(): string {
  return `sp_live_${crypto.randomBytes(18).toString('hex')}`;
}
