import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChargePeriodicity } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

export type LedgerDirection = 'CREDIT' | 'DEBIT';
export type LedgerSource = 'SALE' | 'EXPENSE' | 'PURCHASE';

export interface CreateRecurringChargeInput {
  name?: string;
  category?: string;
  periodicity?: string;
  defaultAmount?: number;
  default_amount?: number;
  paymentMethod?: string;
  payment_method?: string;
  nextDueDate?: string;
}

export interface UpdateRecurringChargeInput {
  name?: string;
  category?: string;
  periodicity?: string;
  defaultAmount?: number;
  default_amount?: number;
  paymentMethod?: string;
  payment_method?: string;
  isActive?: boolean;
  is_active?: boolean;
}

export interface LedgerEntry {
  id: string;
  date: string;
  label: string;
  category: string;
  source: LedgerSource;
  direction: LedgerDirection;
  debit: number;
  credit: number;
  runningBalance: number;
}

const VALID_PERIODICITIES: readonly ChargePeriodicity[] = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
];

const VALID_CATEGORIES = new Set([
  'RENT',
  'ELECTRICITY',
  'TRANSPORT',
  'PACKAGING',
  'SALARY',
  'INTERNET',
  'OTHER',
]);

@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  private parsePeriodicity(raw?: string): ChargePeriodicity {
    const normalized = String(raw ?? 'MONTHLY').trim().toUpperCase();
    if (!VALID_PERIODICITIES.includes(normalized as ChargePeriodicity)) {
      throw new BadRequestException(
        'Périodicité invalide. Valeurs autorisées : DAILY, WEEKLY, MONTHLY, YEARLY.',
      );
    }
    return normalized as ChargePeriodicity;
  }

  private parseAmount(raw: unknown, fieldLabel = 'montant'): number {
    const num = Number(raw);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0) {
      throw new BadRequestException(
        `Le ${fieldLabel} doit être un entier strictement positif.`,
      );
    }
    return num;
  }

  private parseCategory(raw?: string): string {
    const normalized = String(raw ?? 'OTHER').trim().toUpperCase();
    return VALID_CATEGORIES.has(normalized) ? normalized : 'OTHER';
  }

  private parsePaymentMethod(raw?: string): string {
    const normalized = String(raw ?? 'CASH').trim().toUpperCase();
    return normalized === 'MOMO' ? 'MOMO' : 'CASH';
  }

  computeNextDueDate(baseDate: Date, periodicity: ChargePeriodicity): Date {
    const next = new Date(baseDate.getTime());
    switch (periodicity) {
      case 'DAILY':
        next.setDate(next.getDate() + 1);
        break;
      case 'WEEKLY':
        next.setDate(next.getDate() + 7);
        break;
      case 'MONTHLY':
        next.setMonth(next.getMonth() + 1);
        break;
      case 'YEARLY':
        next.setFullYear(next.getFullYear() + 1);
        break;
    }
    return next;
  }

  async listRecurringCharges(commerceId: string) {
    return this.prisma.recurring_charges.findMany({
      where: { commerce_id: commerceId },
      orderBy: [{ is_active: 'desc' }, { created_at: 'desc' }],
    });
  }

  async createRecurringCharge(
    commerceId: string,
    input: CreateRecurringChargeInput,
  ) {
    const name = String(input?.name ?? '').trim();
    if (!name || name.length > 100) {
      throw new BadRequestException(
        'Le nom de la charge est requis (100 caractères max).',
      );
    }

    const defaultAmount = this.parseAmount(
      input?.defaultAmount ?? input?.default_amount,
      'montant par défaut',
    );
    const periodicity = this.parsePeriodicity(input?.periodicity);
    const category = this.parseCategory(input?.category);
    const paymentMethod = this.parsePaymentMethod(
      input?.paymentMethod ?? input?.payment_method,
    );
    const nextDueDate = input?.nextDueDate
      ? new Date(input.nextDueDate)
      : new Date();

    if (Number.isNaN(nextDueDate.getTime())) {
      throw new BadRequestException('Date d’échéance invalide.');
    }

    return this.prisma.recurring_charges.create({
      data: {
        commerce_id: commerceId,
        name,
        category,
        periodicity,
        default_amount: defaultAmount,
        payment_method: paymentMethod,
        next_due_date: nextDueDate,
        is_active: true,
      },
    });
  }

  async updateRecurringCharge(
    commerceId: string,
    id: string,
    input: UpdateRecurringChargeInput,
  ) {
    const existing = await this.prisma.recurring_charges.findFirst({
      where: { id, commerce_id: commerceId },
    });
    if (!existing) {
      throw new NotFoundException('Charge périodique introuvable.');
    }

    const data: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const cleanName = String(input.name).trim();
      if (!cleanName || cleanName.length > 100) {
        throw new BadRequestException('Nom de charge invalide.');
      }
      data.name = cleanName;
    }
    if (input.defaultAmount !== undefined || input.default_amount !== undefined) {
      data.default_amount = this.parseAmount(
        input.defaultAmount ?? input.default_amount,
        'montant',
      );
    }
    if (input.periodicity !== undefined) {
      data.periodicity = this.parsePeriodicity(input.periodicity);
    }
    if (input.category !== undefined) {
      data.category = this.parseCategory(input.category);
    }
    if (input.paymentMethod !== undefined || input.payment_method !== undefined) {
      data.payment_method = this.parsePaymentMethod(
        input.paymentMethod ?? input.payment_method,
      );
    }
    if (input.isActive !== undefined || input.is_active !== undefined) {
      data.is_active = Boolean(input.isActive ?? input.is_active);
    }

    return this.prisma.recurring_charges.update({
      where: { id: existing.id },
      data,
    });
  }

  async recordRecurringCharge(
    commerceId: string,
    id: string,
    overrideAmount?: number,
  ) {
    const charge = await this.prisma.recurring_charges.findFirst({
      where: { id, commerce_id: commerceId },
    });
    if (!charge) {
      throw new NotFoundException('Charge périodique introuvable.');
    }

    const amount =
      overrideAmount !== undefined
        ? this.parseAmount(overrideAmount, 'montant')
        : charge.default_amount;

    const nextDue = this.computeNextDueDate(new Date(), charge.periodicity);

    const [expense, updatedCharge] = await this.prisma.$transaction([
      this.prisma.expenses.create({
        data: {
          commerce_id: commerceId,
          recurring_charge_id: charge.id,
          category: `${charge.category}:${charge.payment_method}`,
          amount,
        },
      }),
      this.prisma.recurring_charges.update({
        where: { id: charge.id },
        data: {
          default_amount: amount,
          next_due_date: nextDue,
        },
      }),
    ]);

    return { expense, charge: updatedCharge };
  }

  async deleteRecurringCharge(commerceId: string, id: string) {
    const existing = await this.prisma.recurring_charges.findFirst({
      where: { id, commerce_id: commerceId },
    });
    if (!existing) {
      throw new NotFoundException('Charge périodique introuvable.');
    }
    await this.prisma.recurring_charges.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  }

  async getRegister(
    commerceId: string,
    options: {
      startDate?: string;
      endDate?: string;
      type?: string;
      limit?: number;
    } = {},
  ) {
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (options.startDate) {
      const start = new Date(options.startDate);
      if (!Number.isNaN(start.getTime())) dateFilter.gte = start;
    }
    if (options.endDate) {
      const end = new Date(options.endDate);
      if (!Number.isNaN(end.getTime())) dateFilter.lte = end;
    }
    const createdAtFilter =
      Object.keys(dateFilter).length > 0 ? { created_at: dateFilter } : {};

    const [sales, expenses, purchases] = await Promise.all([
      this.prisma.sales.findMany({
        where: { commerce_id: commerceId, ...createdAtFilter },
        select: { id: true, total_amount: true, payment_method: true, created_at: true },
        orderBy: { created_at: 'asc' },
      }),
      this.prisma.expenses.findMany({
        where: { commerce_id: commerceId, ...createdAtFilter },
        select: {
          id: true,
          category: true,
          amount: true,
          recurring_charge_id: true,
          created_at: true,
          recurring_charge: { select: { name: true } },
        },
        orderBy: { created_at: 'asc' },
      }),
      this.prisma.purchases.findMany({
        where: { commerce_id: commerceId, ...createdAtFilter },
        select: { id: true, total_amount: true, created_at: true },
        orderBy: { created_at: 'asc' },
      }),
    ]);

    const rawEntries: Omit<LedgerEntry, 'runningBalance'>[] = [
      ...sales.map((s) => ({
        id: `sale-${s.id}`,
        date: s.created_at.toISOString(),
        label: `Vente (${s.payment_method})`,
        category: 'VENTES',
        source: 'SALE' as const,
        direction: 'CREDIT' as const,
        debit: 0,
        credit: s.total_amount,
      })),
      ...expenses.map((e) => {
        const cleanCategory = e.category.includes(':')
          ? e.category.split(':')[0]
          : e.category;
        return {
          id: `exp-${e.id}`,
          date: e.created_at.toISOString(),
          label: e.recurring_charge?.name || `Charge (${cleanCategory})`,
          category: cleanCategory,
          source: 'EXPENSE' as const,
          direction: 'DEBIT' as const,
          debit: e.amount,
          credit: 0,
        };
      }),
      ...purchases.map((p) => ({
        id: `pur-${p.id}`,
        date: p.created_at.toISOString(),
        label: 'Achat de stock fournisseur',
        category: 'ACHATS',
        source: 'PURCHASE' as const,
        direction: 'DEBIT' as const,
        debit: p.total_amount,
        credit: 0,
      })),
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    let runningBalance = 0;
    let totalCredit = 0;
    let totalDebit = 0;

    const withBalance: LedgerEntry[] = rawEntries.map((entry) => {
      totalCredit += entry.credit;
      totalDebit += entry.debit;
      runningBalance += entry.credit - entry.debit;
      return { ...entry, runningBalance };
    });

    const normalizedType = String(options.type ?? 'ALL').toUpperCase();
    const filtered =
      normalizedType === 'CREDIT' || normalizedType === 'DEBIT'
        ? withBalance.filter((e) => e.direction === normalizedType)
        : withBalance;

    const safeLimit = Math.min(Math.max(Number(options.limit) || 100, 1), 500);
    const entries = filtered.slice(-safeLimit).reverse();

    const totalSales = sales.reduce((sum, s) => sum + s.total_amount, 0);
    const totalPurchases = purchases.reduce((sum, p) => sum + p.total_amount, 0);
    const totalFixedCharges = expenses
      .filter((e) => Boolean(e.recurring_charge_id))
      .reduce((sum, e) => sum + e.amount, 0);
    const totalOtherExpenses = expenses
      .filter((e) => !e.recurring_charge_id)
      .reduce((sum, e) => sum + e.amount, 0);
    const afterPurchases = totalSales - totalPurchases;
    const afterFixedCharges = afterPurchases - totalFixedCharges;
    const finalBalance = afterFixedCharges - totalOtherExpenses;

    return {
      summary: {
        totalCredit,
        totalDebit,
        netResult: totalCredit - totalDebit,
      },
      waterfall: {
        totalSales,
        totalPurchases,
        afterPurchases,
        totalFixedCharges,
        afterFixedCharges,
        totalOtherExpenses,
        finalBalance,
      },
      entries,
    };
  }

  async getResultCurve(commerceId: string, period = '30d') {
    const days =
      period === '7d' ? 7 : period === '90d' ? 90 : period === '12m' ? 365 : 30;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));

    const [sales, expenses, purchases] = await Promise.all([
      this.prisma.sales.findMany({
        where: { commerce_id: commerceId, created_at: { gte: start } },
        select: { total_amount: true, created_at: true },
      }),
      this.prisma.expenses.findMany({
        where: { commerce_id: commerceId, created_at: { gte: start } },
        select: { amount: true, recurring_charge_id: true, created_at: true },
      }),
      this.prisma.purchases.findMany({
        where: { commerce_id: commerceId, created_at: { gte: start } },
        select: { total_amount: true, created_at: true },
      }),
    ]);

    const useMonthlyBuckets = period === '12m';
    const creditMap = new Map<string, number>();
    const debitMap = new Map<string, number>();
    const chargesOnlyMap = new Map<string, number>();
    const fixedChargesMap = new Map<string, number>();
    const otherExpensesMap = new Map<string, number>();
    const purchasesMap = new Map<string, number>();

    const toKey = (d: Date) =>
      useMonthlyBuckets
        ? d.toISOString().slice(0, 7)
        : d.toISOString().slice(0, 10);

    for (const s of sales) {
      const k = toKey(s.created_at);
      creditMap.set(k, (creditMap.get(k) ?? 0) + s.total_amount);
    }
    for (const e of expenses) {
      const k = toKey(e.created_at);
      debitMap.set(k, (debitMap.get(k) ?? 0) + e.amount);
      chargesOnlyMap.set(k, (chargesOnlyMap.get(k) ?? 0) + e.amount);
      if (e.recurring_charge_id) {
        fixedChargesMap.set(k, (fixedChargesMap.get(k) ?? 0) + e.amount);
      } else {
        otherExpensesMap.set(k, (otherExpensesMap.get(k) ?? 0) + e.amount);
      }
    }
    for (const p of purchases) {
      const k = toKey(p.created_at);
      debitMap.set(k, (debitMap.get(k) ?? 0) + p.total_amount);
      purchasesMap.set(k, (purchasesMap.get(k) ?? 0) + p.total_amount);
    }

    const keys: string[] = [];
    if (useMonthlyBuckets) {
      const now = new Date();
      for (let i = 11; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        keys.push(toKey(d));
      }
    } else {
      for (let i = days - 1; i >= 0; i -= 1) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        keys.push(toKey(d));
      }
    }

    let cumulativeResult = 0;
    const series = keys.map((key) => {
      const credit = creditMap.get(key) ?? 0;
      const debit = debitMap.get(key) ?? 0;
      const charges = chargesOnlyMap.get(key) ?? 0;
      const fixedCharges = fixedChargesMap.get(key) ?? 0;
      const otherExpenses = otherExpensesMap.get(key) ?? 0;
      const purchaseTotal = purchasesMap.get(key) ?? 0;
      const afterPurchases = credit - purchaseTotal;
      const afterFixedCharges = afterPurchases - fixedCharges;
      const result = credit - debit;
      cumulativeResult += result;
      return {
        date: key,
        credit,
        debit,
        charges,
        purchases: purchaseTotal,
        fixedCharges,
        otherExpenses,
        afterPurchases,
        afterFixedCharges,
        result,
        cumulativeResult,
      };
    });

    return { period, series };
  }
}
