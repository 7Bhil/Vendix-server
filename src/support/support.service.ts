import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service.js';

export interface PushSubscriptionInput {
  endpoint?: string;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
}

@Injectable()
export class SupportService {
  private readonly isPushConfigured: boolean;

  constructor(private readonly prisma: PrismaService) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:Bhildollars@gmail.com';

    if (publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.isPushConfigured = true;
    } else {
      this.isPushConfigured = false;
    }
  }

  getVapidPublicKey() {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY || '',
      enabled: this.isPushConfigured,
    };
  }

  async subscribePush(commerceId: string, body: PushSubscriptionInput) {
    const endpoint = String(body?.endpoint ?? '').trim();
    const p256dh = String(body?.keys?.p256dh ?? '').trim();
    const auth = String(body?.keys?.auth ?? '').trim();

    if (!endpoint || !p256dh || !auth) {
      throw new BadRequestException('Abonnement push invalide ou incomplet.');
    }

    await this.prisma.push_subscriptions.upsert({
      where: { endpoint },
      create: {
        commerce_id: commerceId,
        endpoint,
        p256dh,
        auth,
      },
      update: {
        commerce_id: commerceId,
        p256dh,
        auth,
      },
    });

    return { subscribed: true };
  }

  async unsubscribePush(commerceId: string, endpoint: string) {
    const cleanEndpoint = String(endpoint ?? '').trim();
    if (!cleanEndpoint) {
      return { unsubscribed: false };
    }

    await this.prisma.push_subscriptions.deleteMany({
      where: { commerce_id: commerceId, endpoint: cleanEndpoint },
    });

    return { unsubscribed: true };
  }

  async sendPushToCommerce(
    commerceId: string,
    payload: { title: string; body: string; url?: string },
  ) {
    if (!this.isPushConfigured || !this.prisma.push_subscriptions) {
      return;
    }

    const subscriptions = await this.prisma.push_subscriptions.findMany({
      where: { commerce_id: commerceId },
    });

    if (subscriptions.length === 0) return;

    const serialized = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/app/dashboard',
    });

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            serialized,
          );
        } catch (err: unknown) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await this.prisma.push_subscriptions
              .deleteMany({ where: { endpoint: sub.endpoint } })
              .catch(() => {});
          }
        }
      }),
    );
  }

  async getMerchantMessages(commerceId: string) {
    await this.prisma.support_messages.updateMany({
      where: {
        commerce_id: commerceId,
        sender_role: 'ADMIN',
        is_read: false,
      },
      data: { is_read: true },
    });

    return this.prisma.support_messages.findMany({
      where: { commerce_id: commerceId },
      orderBy: { created_at: 'asc' },
    });
  }

  async sendMerchantMessage(
    commerceId: string,
    senderName: string,
    rawContent: string,
  ) {
    const content = String(rawContent ?? '').trim();
    if (!content) {
      throw new BadRequestException('Le message ne peut pas être vide.');
    }
    if (content.length > 2000) {
      throw new BadRequestException(
        'Le message ne doit pas dépasser 2000 caractères.',
      );
    }

    return this.prisma.support_messages.create({
      data: {
        commerce_id: commerceId,
        sender_role: 'MERCHANT',
        sender_name: senderName || 'Commerçant',
        content,
        is_read: false,
      },
    });
  }

  async getAdminThreads() {
    const commerces = await this.prisma.commerces.findMany({
      include: {
        user: { select: { phone: true } },
        support_messages: {
          orderBy: { created_at: 'desc' },
          take: 50,
        },
      },
    });

    const threads = commerces
      .filter((c) => c.support_messages.length > 0)
      .map((c) => {
        const latest = c.support_messages[0];
        const unreadCount = c.support_messages.filter(
          (m) => m.sender_role === 'MERCHANT' && !m.is_read,
        ).length;

        return {
          commerceId: c.id,
          shopName: c.name,
          slug: c.slug,
          phone: c.whatsapp_number || c.user?.phone || '',
          lastMessage: latest?.content || '',
          lastSenderRole: latest?.sender_role || 'MERCHANT',
          lastMessageAt: latest?.created_at?.toISOString() || c.created_at.toISOString(),
          unreadCount,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.lastMessageAt).getTime() -
          new Date(a.lastMessageAt).getTime(),
      );

    return threads;
  }

  async getAdminThreadMessages(commerceId: string) {
    const commerce = await this.prisma.commerces.findUnique({
      where: { id: commerceId },
      select: { id: true, name: true, slug: true, whatsapp_number: true },
    });

    if (!commerce) {
      throw new NotFoundException('Boutique introuvable.');
    }

    await this.prisma.support_messages.updateMany({
      where: {
        commerce_id: commerceId,
        sender_role: 'MERCHANT',
        is_read: false,
      },
      data: { is_read: true },
    });

    const messages = await this.prisma.support_messages.findMany({
      where: { commerce_id: commerceId },
      orderBy: { created_at: 'asc' },
    });

    return { commerce, messages };
  }

  async replyAsAdmin(commerceId: string, adminName: string, rawContent: string) {
    const content = String(rawContent ?? '').trim();
    if (!content) {
      throw new BadRequestException('La réponse ne peut pas être vide.');
    }
    if (content.length > 2000) {
      throw new BadRequestException(
        'La réponse ne doit pas dépasser 2000 caractères.',
      );
    }

    const commerce = await this.prisma.commerces.findUnique({
      where: { id: commerceId },
      select: { id: true },
    });

    if (!commerce) {
      throw new NotFoundException('Boutique introuvable.');
    }

    const created = await this.prisma.support_messages.create({
      data: {
        commerce_id: commerceId,
        sender_role: 'ADMIN',
        sender_name: adminName || 'Support Vendix',
        content,
        is_read: false,
      },
    });

    await this.prisma.notifications.create({
      data: {
        commerce_id: commerceId,
        type: 'ADMIN_MESSAGE',
        title: 'Nouvelle réponse du support Vendix',
        message: content.slice(0, 140),
      },
    });

    void this.sendPushToCommerce(commerceId, {
      title: 'Nouvelle réponse du support Vendix',
      body: content.slice(0, 140),
      url: '/app/support',
    });

    return created;
  }

  async broadcastToAllMerchants(adminName: string, rawContent: string) {
    const content = String(rawContent ?? '').trim();
    if (!content) {
      throw new BadRequestException('Le message groupé ne peut pas être vide.');
    }
    if (content.length > 2000) {
      throw new BadRequestException('Le message ne doit pas dépasser 2000 caractères.');
    }

    const commerces = await this.prisma.commerces.findMany({
      select: { id: true },
    });

    if (commerces.length === 0) {
      return { sentCount: 0 };
    }

    await this.prisma.$transaction([
      this.prisma.support_messages.createMany({
        data: commerces.map((c) => ({
          commerce_id: c.id,
          sender_role: 'ADMIN',
          sender_name: adminName || 'Annonce Vendix',
          content,
          is_read: false,
        })),
      }),
      this.prisma.notifications.createMany({
        data: commerces.map((c) => ({
          commerce_id: c.id,
          type: 'ADMIN_BROADCAST',
          title: 'Annonce de l’administration Vendix',
          message: content.slice(0, 140),
          is_read: false,
        })),
      }),
    ]);

    await Promise.allSettled(
      commerces.map((c) =>
        this.sendPushToCommerce(c.id, {
          title: 'Annonce de l’administration Vendix',
          body: content.slice(0, 140),
          url: '/app/support',
        }),
      ),
    );

    return { sentCount: commerces.length };
  }

  async getMerchantUnreadCount(commerceId: string) {
    const [unreadMessages, unreadNotifications] = await Promise.all([
      this.prisma.support_messages.count({
        where: { commerce_id: commerceId, sender_role: 'ADMIN', is_read: false },
      }),
      this.prisma.notifications.count({
        where: { commerce_id: commerceId, is_read: false },
      }),
    ]);
    return { unreadMessages, unreadNotifications };
  }

  async getAdminUnreadCount() {
    const unreadMessages = await this.prisma.support_messages.count({
      where: { sender_role: 'MERCHANT', is_read: false },
    });
    return { unreadMessages };
  }

  async getNotifications(commerceId: string) {
    return this.prisma.notifications.findMany({
      where: { commerce_id: commerceId },
      orderBy: { created_at: 'desc' },
      take: 30,
    });
  }

  async markAllNotificationsRead(commerceId: string) {
    await this.prisma.notifications.updateMany({
      where: { commerce_id: commerceId, is_read: false },
      data: { is_read: true },
    });
    return { success: true };
  }

  async getMerchantTraffic(commerceId: string, days = 30) {
    const safeDays = Math.min(Math.max(Number(days) || 30, 7), 90);
    const start = new Date();
    start.setDate(start.getDate() - (safeDays - 1));
    const startStr = start.toISOString().slice(0, 10);

    const [dailyStats, topProducts, commerce] = await Promise.all([
      this.prisma.daily_traffic_stats.findMany({
        where: { commerce_id: commerceId, date: { gte: startStr } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.products.findMany({
        where: { commerce_id: commerceId, is_archived: false },
        select: { id: true, name: true, image_url: true, views_count: true },
        orderBy: { views_count: 'desc' },
        take: 10,
      }),
      this.prisma.commerces.findUnique({
        where: { id: commerceId },
        select: { views_count: true },
      }),
    ]);

    const statsMap = new Map(dailyStats.map((s) => [s.date, s.views_count]));
    const series: { date: string; views: number }[] = [];
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      series.push({ date: key, views: statsMap.get(key) ?? 0 });
    }

    return {
      totalViews: commerce?.views_count ?? 0,
      series,
      topProducts: topProducts.map((p) => ({
        id: p.id,
        name: p.name,
        imageUrl: p.image_url,
        viewsCount: p.views_count,
      })),
    };
  }

  async getAdminTraffic(days = 30, commerceId?: string) {
    const safeDays = Math.min(Math.max(Number(days) || 30, 7), 90);
    const start = new Date();
    start.setDate(start.getDate() - (safeDays - 1));
    const startStr = start.toISOString().slice(0, 10);

    const [dailyStats, commerces] = await Promise.all([
      this.prisma.daily_traffic_stats.findMany({
        where: {
          date: { gte: startStr },
          ...(commerceId && commerceId !== 'ALL' ? { commerce_id: commerceId } : {}),
        },
        orderBy: { date: 'asc' },
      }),
      this.prisma.commerces.findMany({
        select: { id: true, name: true, slug: true, views_count: true },
        orderBy: { views_count: 'desc' },
        take: 50,
      }),
    ]);

    const byDate = new Map<string, number>();
    for (const row of dailyStats) {
      byDate.set(row.date, (byDate.get(row.date) ?? 0) + row.views_count);
    }

    const series: { date: string; views: number }[] = [];
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      series.push({ date: key, views: byDate.get(key) ?? 0 });
    }

    return {
      series,
      shops: commerces.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        viewsCount: c.views_count,
      })),
    };
  }
}
