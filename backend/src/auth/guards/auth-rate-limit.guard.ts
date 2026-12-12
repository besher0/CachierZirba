import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

type Bucket = { count: number; resetAt: number };
type AuthRequest = { ip?: string; socket?: { remoteAddress?: string }; body?: { username?: unknown } };
type AuthResponse = { setHeader(name: string, value: string): void };

export const AUTH_WINDOW_MS = 5 * 60 * 1000;
const MAX_BUCKETS = 10000;

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();
  private nextCleanup = 0;

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    const response = http.getResponse<AuthResponse>();
    const now = Date.now();
    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    const raw = request.body?.username;
    const username = typeof raw === 'string' ? raw.slice(0, 70).trim().toLowerCase() : '';
    if (now >= this.nextCleanup) {
      for (const [key, bucket] of this.buckets) {
        if (bucket.resetAt <= now) this.buckets.delete(key);
      }
      this.nextCleanup = now + 60_000;
    }
    this.consume(JSON.stringify(['ip', ip]), 120, now, response);
    this.consume(JSON.stringify(['account', ip, username]), 12, now, response);
    return true;
  }

  private consume(key: string, limit: number, now: number, response: AuthResponse): void {
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && this.buckets.size >= MAX_BUCKETS) {
        this.reject(response, 60);
      }
      bucket = { count: 0, resetAt: now + AUTH_WINDOW_MS };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= limit) {
      this.reject(response, Math.ceil((bucket.resetAt - now) / 1000));
    }
    bucket.count++;
  }

  private reject(response: AuthResponse, retryAfter: number): never {
    response.setHeader('Retry-After', String(Math.max(1, retryAfter)));
    throw new HttpException('Too many authentication attempts. Try again later.', 429);
  }
}
