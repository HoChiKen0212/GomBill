import { Controller, Get, Global, Module, type DynamicModule } from '@nestjs/common';
import type { ServiceName } from '@gombill/contracts';
import { FirebaseAuthGuard, InternalAuthGuard } from './auth.js';
import { loadServiceConfig, type ServiceConfig } from './config.js';
import { EventDispatcher, InternalEventsController } from './events.js';
import { serviceFirestore } from './firebase.js';
import { GroupReplica } from './group-replica.js';
import { IdempotencyStore } from './idempotency.js';
import { Outbox } from './outbox.js';
import { StorageService } from './storage.js';
import { FIRESTORE, SERVICE_CONFIG } from './tokens.js';

@Controller()
class HealthController {
  @Get('healthz')
  health() {
    return { ok: true };
  }
}

export interface PlatformOptions {
  serviceName: ServiceName;
  defaultPort: number;
}

/**
 * Module nền của mọi service: cấu hình, Firestore named database, guard, idempotency, outbox,
 * dispatcher sự kiện, replica thành viên, storage; kèm GET /healthz và POST /internal/events.
 */
@Global()
@Module({})
export class PlatformModule {
  static forService(options: PlatformOptions): DynamicModule {
    const config = loadServiceConfig(options.serviceName, options.defaultPort);
    return {
      module: PlatformModule,
      controllers: [HealthController, InternalEventsController],
      providers: [
        { provide: SERVICE_CONFIG, useValue: config satisfies ServiceConfig },
        { provide: FIRESTORE, useFactory: () => serviceFirestore(config.databaseId, config.projectId) },
        FirebaseAuthGuard,
        InternalAuthGuard,
        IdempotencyStore,
        Outbox,
        EventDispatcher,
        GroupReplica,
        StorageService,
      ],
      exports: [
        SERVICE_CONFIG,
        FIRESTORE,
        FirebaseAuthGuard,
        InternalAuthGuard,
        IdempotencyStore,
        Outbox,
        EventDispatcher,
        GroupReplica,
        StorageService,
      ],
    };
  }
}
