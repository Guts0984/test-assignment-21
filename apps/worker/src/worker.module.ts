import { Module, type DynamicModule } from '@nestjs/common';
import type { Env } from './config/env.schema';
import { InfraModule } from './infra/infra.module';
import { OutboxModule } from './modules/outbox/outbox.module';

@Module({})
export class WorkerModule {
  static forRoot(env: Env): DynamicModule {
    return { module: WorkerModule, imports: [InfraModule.forRoot(env), OutboxModule] };
  }
}
