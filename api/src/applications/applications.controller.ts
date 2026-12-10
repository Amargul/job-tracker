import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  analyzeApplicationSchema,
  createApplicationSchema,
  listApplicationsQuerySchema,
  objectIdSchema,
  updateApplicationSchema,
  type AnalyzeApplication,
  type CreateApplication,
  type ListApplicationsQuery,
  type UpdateApplication,
} from './applications.dto.js';
import { ApplicationsService } from './applications.service.js';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  create(@Body({ schema: createApplicationSchema }) body: CreateApplication) {
    return this.applications.create(body);
  }

  @Get()
  list(@Query({ schema: listApplicationsQuerySchema }) query: ListApplicationsQuery) {
    return this.applications.list(query);
  }

  @Get(':id')
  findOne(@Param('id', { schema: objectIdSchema }) id: string) {
    return this.applications.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: updateApplicationSchema }) body: UpdateApplication,
  ) {
    return this.applications.update(id, body);
  }

  // Returns 201 (the default for POST). The body is the analysis only.
  @Post(':id/analysis')
  analyze(
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: analyzeApplicationSchema }) body: AnalyzeApplication,
  ) {
    return this.applications.analyze(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', { schema: objectIdSchema }) id: string): Promise<void> {
    await this.applications.remove(id);
  }
}
