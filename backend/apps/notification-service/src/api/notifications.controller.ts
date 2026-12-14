import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  CreateReminderRequest,
  MarkReadRequest,
  NotificationPreferences,
  PaginationQuery,
  RegisterDeviceRequest,
} from '@gombill/contracts';
import { CurrentUser, FirebaseAuthGuard, InternalAuthGuard, ZodPipe, type AuthUser } from '@gombill/platform';
import { NotificationService } from '../application/notification.service.js';
import { ReminderJobsService } from '../application/reminder-jobs.service.js';

/** Các route khớp ROUTES trong @gombill/contracts (service: notification). */
@Controller('v1')
@UseGuards(FirebaseAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Put('devices/:installationId')
  registerDevice(
    @CurrentUser() user: AuthUser,
    @Param('installationId') installationId: string,
    @Body(new ZodPipe(RegisterDeviceRequest)) body: RegisterDeviceRequest,
  ) {
    return this.notifications.registerDevice(user, installationId, body);
  }

  @Delete('devices/:installationId')
  @HttpCode(204)
  unregisterDevice(@CurrentUser() user: AuthUser, @Param('installationId') installationId: string): Promise<void> {
    return this.notifications.unregisterDevice(user, installationId);
  }

  @Post('groups/:groupId/reminders')
  @HttpCode(201)
  sendReminder(
    @CurrentUser() user: AuthUser,
    @Param('groupId') groupId: string,
    @Body(new ZodPipe(CreateReminderRequest)) body: CreateReminderRequest,
  ) {
    return this.notifications.sendManualReminder(user, groupId, body.toMemberId);
  }

  @Get('notifications')
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(PaginationQuery)) page: PaginationQuery) {
    return this.notifications.listInbox(user, page);
  }

  @Post('notifications\\:mark-read')
  @HttpCode(200)
  markRead(@CurrentUser() user: AuthUser, @Body(new ZodPipe(MarkReadRequest)) body: MarkReadRequest) {
    return this.notifications.markRead(user, body);
  }

  @Get('me/notification-preferences')
  getPreferences(@CurrentUser() user: AuthUser) {
    return this.notifications.getPreferences(user);
  }

  @Put('me/notification-preferences')
  putPreferences(@CurrentUser() user: AuthUser, @Body(new ZodPipe(NotificationPreferences)) body: NotificationPreferences) {
    return this.notifications.putPreferences(user, body);
  }
}

/** Cloud Scheduler 09:00 ICT (OIDC) — BE-02 mục 1. */
@Controller('internal/jobs')
@UseGuards(InternalAuthGuard)
export class NotificationJobsController {
  constructor(private readonly jobs: ReminderJobsService) {}

  @Post('auto-reminders')
  @HttpCode(200)
  autoReminders() {
    return this.jobs.run();
  }
}
