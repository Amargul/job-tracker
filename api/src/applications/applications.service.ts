import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type QueryFilter, type UpdateQuery } from 'mongoose';
import { Application, type ApplicationRow } from './application.schema.js';
import type {
  CreateApplication,
  ListApplicationsQuery,
  UpdateApplication,
} from './applications.dto.js';

/** What the API sends back: `id` instead of MongoDB's `_id`. */
export type ApplicationView = Omit<ApplicationRow, '_id'> & { id: string };

function toView({ _id, ...rest }: ApplicationRow): ApplicationView {
  return { id: _id.toString(), ...rest };
}

@Injectable()
export class ApplicationsService {
  constructor(@InjectModel(Application.name) private readonly applications: Model<Application>) {}

  async create(input: CreateApplication): Promise<ApplicationView> {
    const created = await this.applications.create(input);
    // timestamps: true adds createdAt/updatedAt, which Mongoose's types don't infer.
    return toView(created.toObject<ApplicationRow>());
  }

  /** Newest first. Pass the returned `nextCursor` to get the next page. */
  async list({ status, limit, cursor }: ListApplicationsQuery) {
    const filter: QueryFilter<Application> = {};
    if (status) filter.status = status;
    if (cursor) filter._id = { $lt: new Types.ObjectId(cursor) };

    // Ask for one extra row: if it comes back, there is a next page.
    const rows = await this.applications
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean<ApplicationRow[]>();
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map(toView),
      nextCursor: hasMore ? page[page.length - 1]._id.toString() : null,
    };
  }

  async findOne(id: string): Promise<ApplicationView> {
    const row = await this.applications.findById(id).lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
    return toView(row);
  }

  /** Updates only the fields sent, in one database call (no read-then-save). */
  async update(id: string, changes: UpdateApplication): Promise<ApplicationView> {
    // A field sent as null is cleared ($unset); every other field is set ($set).
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    for (const [field, value] of Object.entries(changes)) {
      if (value === null) $unset[field] = 1;
      else $set[field] = value;
    }
    const update: UpdateQuery<Application> = {};
    if (Object.keys($set).length > 0) update.$set = $set;
    if (Object.keys($unset).length > 0) update.$unset = $unset;

    const row = await this.applications
      .findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true })
      .lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
    return toView(row);
  }

  async remove(id: string): Promise<void> {
    const row = await this.applications.findByIdAndDelete(id).lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
  }
}
