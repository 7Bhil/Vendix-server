import { Body, Controller, Delete, Get, MessageEvent, Param, Patch, Post, Query, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { CurrentCommerce } from '../auth/decorators/current-commerce.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface.js';
import { SupportService, type PushSubscriptionInput } from './support.service.js';

@Controller()
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Get('support/messages')
  @Roles('MERCHANT')
  getMerchantMessages(@CurrentCommerce('id') commerceId: string) {
    return this.supportService.getMerchantMessages(commerceId);
  }

  @Post('support/messages')
  @Roles('MERCHANT')
  sendMerchantMessage(
    @CurrentCommerce('id') commerceId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body: { content?: string },
  ) {
    return this.supportService.sendMerchantMessage(
      commerceId,
      user?.phone || 'Commerçant',
      body?.content ?? '',
    );
  }

  @Get('support/unread-count')
  @Roles('MERCHANT')
  getMerchantUnreadCount(@CurrentCommerce('id') commerceId: string) {
    return this.supportService.getMerchantUnreadCount(commerceId);
  }

  @Sse('notifications/stream')
  @Roles('MERCHANT')
  streamMerchantNotifications(
    @CurrentCommerce('id') commerceId: string,
  ): Observable<MessageEvent> {
    return this.supportService.getMerchantStream(commerceId);
  }

  @Get('notifications')
  @Roles('MERCHANT')
  getNotifications(@CurrentCommerce('id') commerceId: string) {
    return this.supportService.getNotifications(commerceId);
  }

  @Patch('notifications/read-all')
  @Roles('MERCHANT')
  markAllNotificationsRead(@CurrentCommerce('id') commerceId: string) {
    return this.supportService.markAllNotificationsRead(commerceId);
  }

  @Get('notifications/vapid-public-key')
  @Roles('MERCHANT')
  getVapidPublicKey() {
    return this.supportService.getVapidPublicKey();
  }

  @Post('notifications/push-subscribe')
  @Roles('MERCHANT')
  subscribePush(
    @CurrentCommerce('id') commerceId: string,
    @Body() body: PushSubscriptionInput,
  ) {
    return this.supportService.subscribePush(commerceId, body);
  }

  @Delete('notifications/push-subscribe')
  @Roles('MERCHANT')
  unsubscribePush(
    @CurrentCommerce('id') commerceId: string,
    @Body() body: { endpoint?: string },
  ) {
    return this.supportService.unsubscribePush(commerceId, body?.endpoint ?? '');
  }

  @Get('commerce/traffic')
  @Roles('MERCHANT')
  getMerchantTraffic(
    @CurrentCommerce('id') commerceId: string,
    @Query('days') days?: string,
  ) {
    return this.supportService.getMerchantTraffic(commerceId, Number(days) || 30);
  }

  @Sse('admin/support/stream')
  @Roles('ADMIN')
  streamAdminSupport(): Observable<MessageEvent> {
    return this.supportService.getAdminStream();
  }

  @Get('admin/notifications/vapid-public-key')
  @Roles('ADMIN')
  getAdminVapidPublicKey() {
    return this.supportService.getVapidPublicKey();
  }

  @Post('admin/notifications/push-subscribe')
  @Roles('ADMIN')
  subscribeAdminPush(
    @CurrentUser() user: JwtPayload & { id?: string },
    @Body() body: PushSubscriptionInput,
  ) {
    return this.supportService.subscribeAdminPush(user?.id ?? user?.sub ?? '', body);
  }

  @Delete('admin/notifications/push-subscribe')
  @Roles('ADMIN')
  unsubscribeAdminPush(
    @CurrentUser() user: JwtPayload & { id?: string },
    @Body() body: { endpoint?: string },
  ) {
    return this.supportService.unsubscribeAdminPush(
      user?.id ?? user?.sub ?? '',
      body?.endpoint ?? '',
    );
  }

  @Get('admin/support/threads')
  @Roles('ADMIN')
  getAdminThreads() {
    return this.supportService.getAdminThreads();
  }

  @Get('admin/support/unread-count')
  @Roles('ADMIN')
  getAdminUnreadCount() {
    return this.supportService.getAdminUnreadCount();
  }

  @Post('admin/support/broadcast')
  @Roles('ADMIN')
  broadcastToAllMerchants(
    @CurrentUser() user: JwtPayload,
    @Body() body: { content?: string },
  ) {
    return this.supportService.broadcastToAllMerchants(
      user?.phone ? `Annonce Admin (${user.phone})` : 'Annonce Vendix',
      body?.content ?? '',
    );
  }

  @Get('admin/support/threads/:commerceId')
  @Roles('ADMIN')
  getAdminThreadMessages(@Param('commerceId') commerceId: string) {
    return this.supportService.getAdminThreadMessages(commerceId);
  }

  @Post('admin/support/threads/:commerceId')
  @Roles('ADMIN')
  replyAsAdmin(
    @Param('commerceId') commerceId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body: { content?: string },
  ) {
    return this.supportService.replyAsAdmin(
      commerceId,
      user?.phone ? `Admin (${user.phone})` : 'Support Vendix',
      body?.content ?? '',
    );
  }

  @Get('admin/traffic')
  @Roles('ADMIN')
  getAdminTraffic(
    @Query('days') days?: string,
    @Query('commerceId') commerceId?: string,
  ) {
    return this.supportService.getAdminTraffic(Number(days) || 30, commerceId);
  }
}
