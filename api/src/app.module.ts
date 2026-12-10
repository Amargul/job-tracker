import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { envSchema, type Env } from './config/env.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    // Loads api/.env and checks it against envSchema when the app starts.
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    // Connects to MongoDB with the validated MONGODB_URI.
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        dbName: config.get('MONGODB_DB_NAME', { infer: true }),
      }),
    }),
    ApplicationsModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    // Checks every @Body/@Query/@Param that has a { schema } (here and in tests).
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
  ],
})
export class AppModule {}
