import { ExecutionContext } from '@nestjs/common';
import { AuthRateLimitGuard, AUTH_WINDOW_MS } from './auth-rate-limit.guard';

describe('AuthRateLimitGuard', () => {
  let guard: AuthRateLimitGuard;
  let clock: jest.SpyInstance;
  let now: number;
  const setHeader = jest.fn();

  function context(username: string, ip = '127.0.0.1'): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ ip, body: { username } }),
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    now = 1000;
    clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
    guard = new AuthRateLimitGuard();
    setHeader.mockClear();
  });
  afterEach(() => clock.mockRestore());

  it('limits repeated requests, normalizes usernames and resets after the window', () => {
    for (let i = 0; i < 12; i++) expect(guard.canActivate(context(' Cashier '))).toBe(true);
    expect(() => guard.canActivate(context('cashier'))).toThrow('Too many authentication attempts');
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '300');
    expect(guard.canActivate(context('cashier', '127.0.0.2'))).toBe(true);
    now += AUTH_WINDOW_MS;
    expect(guard.canActivate(context('cashier'))).toBe(true);
  });

  it('also bounds attempts with rotating usernames', () => {
    for (let i = 0; i < 120; i++) expect(guard.canActivate(context('user' + i))).toBe(true);
    expect(() => guard.canActivate(context('another'))).toThrow('Too many authentication attempts');
  });
});
