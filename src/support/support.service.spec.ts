import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SupportService } from './support.service.js';

describe('SupportService', () => {
  const mockPrisma = {
    support_messages: {
      findMany: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    notifications: {
      create: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    commerces: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    daily_traffic_stats: {
      findMany: vi.fn(),
    },
    products: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };

  let service: SupportService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SupportService(mockPrisma as never);
  });

  it('refuse un message marchand vide', async () => {
    await expect(
      service.sendMerchantMessage('comm-1', 'Boutique', '   '),
    ).rejects.toThrow(BadRequestException);
  });

  it('enregistre une réponse admin et crée une notification', async () => {
    mockPrisma.commerces.findUnique.mockResolvedValue({ id: 'comm-1' });
    mockPrisma.support_messages.create.mockResolvedValue({
      id: 'msg-1',
      commerce_id: 'comm-1',
      sender_role: 'ADMIN',
      content: 'Bonjour',
    });
    mockPrisma.notifications.create.mockResolvedValue({ id: 'notif-1' });

    const res = await service.replyAsAdmin('comm-1', 'Admin', 'Bonjour');
    expect(res.id).toBe('msg-1');
    expect(mockPrisma.notifications.create).toHaveBeenCalledTimes(1);
  });

  it('rejette replyAsAdmin si la boutique est introuvable', async () => {
    mockPrisma.commerces.findUnique.mockResolvedValue(null);
    await expect(
      service.replyAsAdmin('unknown', 'Admin', 'Salut'),
    ).rejects.toThrow(NotFoundException);
  });

  it('diffuse un message groupé à toutes les boutiques', async () => {
    mockPrisma.commerces.findMany.mockResolvedValue([
      { id: 'c1' },
      { id: 'c2' },
    ]);
    mockPrisma.$transaction.mockResolvedValue([]);

    const res = await service.broadcastToAllMerchants('Admin', 'Annonce v0.1.1');
    expect(res).toEqual({ sentCount: 2 });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('retourne la série journalière et le top produits pour getMerchantTraffic', async () => {
    mockPrisma.daily_traffic_stats.findMany.mockResolvedValue([]);
    mockPrisma.products.findMany.mockResolvedValue([
      { id: 'p1', name: 'Riz', image_url: null, views_count: 15 },
    ]);
    mockPrisma.commerces.findUnique.mockResolvedValue({ views_count: 42 });

    const res = await service.getMerchantTraffic('c1', 7);
    expect(res.totalViews).toBe(42);
    expect(res.series).toHaveLength(7);
    expect(res.topProducts[0]).toEqual({
      id: 'p1',
      name: 'Riz',
      imageUrl: null,
      viewsCount: 15,
    });
  });
});
