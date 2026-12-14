import 'reflect-metadata';
import { bootstrapService } from '@gombill/platform';
import { AppModule, SERVICE } from './app.module.js';

await bootstrapService(AppModule, SERVICE);
