import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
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
      }),
    }),
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
