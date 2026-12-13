import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ProductsModule } from './products/products.module.js';
import { SalesModule } from './sales/sales.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { StockModule } from './stock/stock.module.js';
import { PublicShopModule } from './public-shop/public-shop.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';
import { PurchasesModule } from './purchases/purchases.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { CashModule } from './cash/cash.module.js';
import { AdminModule } from './admin/admin.module.js';
import { CommerceModule } from './commerce/commerce.module.js';
import { SupportModule } from './support/support.module.js';
import { LedgerModule } from './ledger/ledger.module.js';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard.js';
import { RolesGuard } from './auth/guards/roles.guard.js';
import { TenantGuard } from './auth/guards/tenant.guard.js';
import { TenantContextInterceptor } from './auth/interceptors/tenant-context.interceptor.js';

@Module({
  imports: [
    // Limitation du débit (Rate Limiting anti brute-force) : 60 requêtes par minute par défaut
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000,
        limit: 60,
      },
      {
        name: 'auth',
        ttl: 60000,
        limit: 10, // Max 10 tentatives de connexion / minute
      },
    ]),
    PrismaModule,
    AuthModule,
    CategoriesModule,
    ProductsModule,
    SalesModule,
    CustomersModule,
    StockModule,
    PublicShopModule,
    SuppliersModule,
    PurchasesModule,
    ExpensesModule,
    CashModule,
    AdminModule,
    CommerceModule,
    SupportModule,
    LedgerModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TenantContextInterceptor,
    },
  ],
})
export class AppModule {}
