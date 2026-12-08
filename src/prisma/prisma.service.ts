import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

function normalizeDatabaseUrl(rawUrl: string): string {
  if (!rawUrl) {
    return 'postgresql://postgres:postgres@localhost:5432/vendix_db';
  }
  return rawUrl.replace(/([?&])sslmode=require(?=&|$)/i, '$1sslmode=verify-full');
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const connectionString = normalizeDatabaseUrl(process.env.DATABASE_URL || '');
    const adapter = new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      max: 10,
      keepAlive: true,
    });
    super({ adapter });
  }

  async onModuleInit() {
    try {
      await this.$connect();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn('Prisma connection note:', message);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
