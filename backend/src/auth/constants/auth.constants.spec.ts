import { resolveJwtSecret } from './auth.constants';

describe('resolveJwtSecret', () => {
  it('rejects absent and short secrets in production', () => {
    expect(() => resolveJwtSecret({ NODE_ENV: 'production' })).toThrow('JWT_SECRET');
    expect(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
  });
  it('accepts a configured production secret', () => {
    const secret = 'x'.repeat(48);
    expect(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: secret })).toBe(secret);
  });
  it('does not use a shared development fallback', () => {
    expect(resolveJwtSecret({ NODE_ENV: 'test' })).not.toBe(resolveJwtSecret({ NODE_ENV: 'test' }));
  });
});
