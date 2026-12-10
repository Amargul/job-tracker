import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { JOB_ANALYZER } from '../analysis/job-analyzer.js';
import { createJobAnalyzer } from '../analysis/gemini-job-analyzer.js';
import { Application, ApplicationSchema } from './application.schema.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Application.name, schema: ApplicationSchema }])],
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    // The AI analyzer. The service talks to the JOB_ANALYZER token, not to Gemini directly,
    // so tests can swap it for a fake.
    { provide: JOB_ANALYZER, inject: [ConfigService], useFactory: createJobAnalyzer },
  ],
})
export class ApplicationsModule {}
