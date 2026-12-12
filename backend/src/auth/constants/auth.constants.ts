import { randomBytes } from 'node:crypto';
import type { StringValue } from 'ms';

export function resolveJwtSecret(env: NodeJS.ProcessEnv): string {
  const secret = env.JWT_SECRET?.trim();
  if (env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
    throw new Error('Production JWT_SECRET must be configured with at least 32 characters.');
  }
  return secret || randomBytes(32).toString('hex');
}

export const JWT_SECRET = resolveJwtSecret(process.env);
export const JWT_EXPIRES_IN =
  (process.env.JWT_EXPIRES_IN as StringValue | undefined) ?? ('7d' as StringValue);
