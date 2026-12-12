import { JwtStrategy } from './jwt.strategy';
import { UsersService } from '../../users/users.service';
import { UserRole } from '../enums/user-role.enum';

describe('JwtStrategy', () => {
  const payload = { sub: 'user-id', username: 'cashier', role: UserRole.ADMIN, displayName: 'Cashier' };
  const findById = jest.fn();
  const toAuthUser = jest.fn();
  const strategy = new JwtStrategy({ findById, toAuthUser } as unknown as UsersService);

  beforeEach(() => jest.clearAllMocks());

  it('rejects inactive accounts even with an otherwise valid token', async () => {
    findById.mockResolvedValue({ isActive: false });
    await expect(strategy.validate(payload)).rejects.toThrow('User is not active');
  });

  it('uses the current account role instead of stale token claims', async () => {
    const current = { id: 'user-id', isActive: true, role: UserRole.CASHIER, storeId: 'store' };
    findById.mockResolvedValue(current);
    toAuthUser.mockReturnValue(current);
    await expect(strategy.validate(payload)).resolves.toEqual(current);
    expect(findById).toHaveBeenCalledWith('user-id');
  });
});
