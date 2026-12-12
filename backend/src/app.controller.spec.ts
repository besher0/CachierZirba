import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DataSource } from 'typeorm';

describe('AppController', () => {
  let appController: AppController;
  const database = { isInitialized: true, query: jest.fn() };

  beforeEach(async () => {
    database.isInitialized = true;
    database.query.mockReset().mockResolvedValue([{ ok: 1 }]);
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: DataSource, useValue: database }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('checks database readiness without revealing connection details', async () => {
    await expect(appController.getReadiness()).resolves.toEqual({ service: 'zirba-backend', status: 'ok' });
    expect(database.query).toHaveBeenCalledWith('SELECT 1');
    database.query.mockRejectedValue(new Error('private database connection detail'));
    await expect(appController.getReadiness()).rejects.toThrow('Database unavailable.');
    database.isInitialized = false;
    await expect(appController.getReadiness()).rejects.toThrow('Database unavailable.');
  });

  describe('health', () => {
    it('should return service health payload', () => {
      expect(appController.getHealth()).toEqual({
        service: 'zirba-backend',
        status: 'ok',
      });
    });
  });
});
