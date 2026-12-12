import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class AppService {
  constructor(private readonly dataSource: DataSource) {}

  async getReadiness(): Promise<{ service: string; status: string }> {
    if (!this.dataSource.isInitialized) throw new ServiceUnavailableException('Database unavailable.');
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.dataSource.query('SELECT 1'),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Readiness timeout')), 3000);
        }),
      ]);
      return this.getHealth();
    } catch {
      throw new ServiceUnavailableException('Database unavailable.');
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  getHealth(): { service: string; status: string } {
    return {
      service: 'zirba-backend',
      status: 'ok',
    };
  }
}
