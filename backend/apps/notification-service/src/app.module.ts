import { Module } from '@nestjs/common';
import { PlatformModule } from '@gombill/platform';
import { NotificationJobsController, NotificationsController } from './api/notifications.controller.js';
import { NotificationService } from './application/notification.service.js';
import { Notifier } from './application/notifier.js';
import { ReminderJobsService } from './application/reminder-jobs.service.js';
import { NotificationEventHandlers } from './events/notification-event.handlers.js';
import { ExpoPushClient } from './infrastructure/expo-push.client.js';
import { NotificationRepository } from './infrastructure/notification.repository.js';

export const SERVICE = { serviceName: 'notification', defaultPort: 3005 } as const;

@Module({
  imports: [PlatformModule.forService(SERVICE)],
  controllers: [NotificationsController, NotificationJobsController],
  providers: [NotificationRepository, ExpoPushClient, Notifier, NotificationService, ReminderJobsService, NotificationEventHandlers],
})
export class AppModule {}
