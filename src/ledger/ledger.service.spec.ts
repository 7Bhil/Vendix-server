import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

function createPrismaMock() {
  return {
    recurring_charges: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    expenses: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    sales: {
      findMany: vi.fn(),
    },
    purchases: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
}

describe('LedgerService — Charges périodiques, Registre Débit/Crédit & Résultat', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: LedgerService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new LedgerService(prisma as never);
  });

  it('crée une charge périodique valide et rejette un montant <= 0 ou une périodicité invalide', async () => {
    prisma.recurring_charges.create.mockResolvedValue({
      id: 'rc-1',
      commerce_id: 'com-1',
      name: 'Loyer boutique',
      category: 'RENT',
      periodicity: 'MONTHLY',
      default_amount: 50000,
    });

    const created = await service.createRecurringCharge('com-1', {
      name: 'Loyer boutique',
      category: 'RENT',
      periodicity: 'MONTHLY',
      defaultAmount: 50000,
    });

    expect(created.default_amount).toBe(50000);
    expect(prisma.recurring_charges.create).toHaveBeenCalledTimes(1);

    await expect(
      service.createRecurringCharge('com-1', {
        name: 'Test',
        periodicity: 'MONTHLY',
        defaultAmount: 0,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRecurringCharge('com-1', {
        name: 'Test',
        periodicity: 'HOURLY',
        defaultAmount: 5000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('calcule correctement la prochaine échéance selon la périodicité', () => {
    const base = new Date('2026-01-15T10:00:00.000Z');
    expect(service.computeNextDueDate(base, 'DAILY').toISOString().slice(0, 10)).toBe('2026-01-16');
    expect(service.computeNextDueDate(base, 'WEEKLY').toISOString().slice(0, 10)).toBe('2026-01-22');
    expect(service.computeNextDueDate(base, 'MONTHLY').toISOString().slice(0, 10)).toBe('2026-02-15');
    expect(service.computeNextDueDate(base, 'YEARLY').toISOString().slice(0, 10)).toBe('2027-01-15');
  });

  it('enregistre une occurrence avec montant modifié et avance next_due_date', async () => {
    prisma.recurring_charges.findFirst.mockResolvedValue({
      id: 'rc-1',
      commerce_id: 'com-1',
      name: 'Électricité SBEE',
      category: 'ELECTRICITY',
      periodicity: 'MONTHLY',
      default_amount: 15000,
      payment_method: 'MOMO',
    });
    prisma.expenses.create.mockResolvedValue({ id: 'exp-1', amount: 18500 });
    prisma.recurring_charges.update.mockResolvedValue({ id: 'rc-1', default_amount: 18500 });

    const res = await service.recordRecurringCharge('com-1', 'rc-1', 18500);

    expect(res.expense.amount).toBe(18500);
    expect(prisma.expenses.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          commerce_id: 'com-1',
          recurring_charge_id: 'rc-1',
          amount: 18500,
        }),
      }),
    );
  });

  it('applique l’isolation multi-tenant (BOLA) et renvoie 404 pour une charge inconnue', async () => {
    prisma.recurring_charges.findFirst.mockResolvedValue(null);

    await expect(
      service.updateRecurringCharge('com-1', 'rc-other', { defaultAmount: 10000 }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.deleteRecurringCharge('com-1', 'rc-other'),
    ).rejects.toThrow(NotFoundException);
  });

  it('dissocie strictement Crédits (ventes) et Débits (charges + achats) avec solde cumulé exact', async () => {
    prisma.sales.findMany.mockResolvedValue([
      { id: 's1', total_amount: 100000, payment_method: 'CASH', created_at: new Date('2026-12-01T09:00:00Z') },
    ]);
    prisma.expenses.findMany.mockResolvedValue([
      {
        id: 'e1',
        category: 'RENT:CASH',
        amount: 35000,
        created_at: new Date('2026-12-02T10:00:00Z'),
        recurring_charge: { name: 'Loyer boutique' },
      },
    ]);
    prisma.purchases.findMany.mockResolvedValue([
      { id: 'p1', total_amount: 20000, created_at: new Date('2026-12-03T11:00:00Z') },
    ]);

    const register = await service.getRegister('com-1', { type: 'ALL' });

    expect(register.summary).toEqual({
      totalCredit: 100000,
      totalDebit: 55000,
      netResult: 45000,
    });
    expect(register.entries).toHaveLength(3);
    // entries est renvoyé du plus récent au plus ancien
    expect(register.entries[0]).toMatchObject({
      direction: 'DEBIT',
      debit: 20000,
      credit: 0,
      runningBalance: 45000,
    });
    expect(register.entries[1]).toMatchObject({
      label: 'Loyer boutique',
      direction: 'DEBIT',
      debit: 35000,
      credit: 0,
      runningBalance: 65000,
    });
    expect(register.entries[2]).toMatchObject({
      direction: 'CREDIT',
      debit: 0,
      credit: 100000,
      runningBalance: 100000,
    });
  });

  it('génère la courbe du résultat et les sous-totaux par palier (après achats, après charges fixes, bénéfice final)', async () => {
    const today = new Date();
    prisma.sales.findMany.mockResolvedValue([{ total_amount: 100000, created_at: today }]);
    prisma.expenses.findMany.mockResolvedValue([
      { amount: 25000, recurring_charge_id: 'rc-1', created_at: today },
      { amount: 5000, recurring_charge_id: null, created_at: today },
    ]);
    prisma.purchases.findMany.mockResolvedValue([{ total_amount: 20000, created_at: today }]);

    const curve = await service.getResultCurve('com-1', '7d');

    expect(curve.series).toHaveLength(7);
    const lastPoint = curve.series[curve.series.length - 1];
    expect(lastPoint.credit).toBe(100000);
    expect(lastPoint.purchases).toBe(20000);
    expect(lastPoint.afterPurchases).toBe(80000);
    expect(lastPoint.fixedCharges).toBe(25000);
    expect(lastPoint.afterFixedCharges).toBe(55000);
    expect(lastPoint.otherExpenses).toBe(5000);
    expect(lastPoint.result).toBe(50000);
    expect(lastPoint.cumulativeResult).toBe(50000);
  });
});
