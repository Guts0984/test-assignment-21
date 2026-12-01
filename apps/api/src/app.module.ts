import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ZodSerializerInterceptor } from 'nestjs-zod';
import { AuthGuard } from './common/auth/auth.guard';
import { ErrorFilter } from './common/http/error.filter';
import { RateLimitGuard } from './common/rate-limit/rate-limit.guard';
import { ValidationPipe } from './common/validation.pipe';
import { InfraModule, type InfraOptions } from './infra/infra.module';
import { AuthModule } from './modules/auth/auth.module';
import { CommentsModule } from './modules/comments/comments.module';
import { ExportsModule } from './modules/exports/exports.module';
import { FeedModule } from './modules/feed/feed.module';
import { LikesModule } from './modules/likes/likes.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PostsModule } from './modules/posts/posts.module';
import { SearchModule } from './modules/search/search.module';
import { GraphModule } from './modules/graph/graph.module';
import { HealthModule } from './modules/health/health.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { RealtimeModule } from './modules/realtime/realtime.module';

@Module({})
export class AppModule {
  static forRoot(options: InfraOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        InfraModule.forRoot(options),
        HealthModule,
        AuthModule,
        ProfilesModule,
        GraphModule,
        PostsModule,
        FeedModule,
        LikesModule,
        CommentsModule,
        NotificationsModule,
        MediaModule,
        ExportsModule,
        RealtimeModule,
        SearchModule,
      ],
      providers: [
        // Order matters: the limiter needs the user that the first guard identifies.
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_PIPE, useClass: ValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}
