import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Types } from 'mongoose';

export const APPLICATION_STATUSES = [
  'saved',
  'applied',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** One job application, stored in the "applications" collection. */
@Schema({ collection: 'applications', timestamps: true, versionKey: false })
export class Application {
  // Every field names its type: Mongoose can't infer one from a union such as ApplicationStatus.
  @Prop({ type: String, required: true, trim: true, maxlength: 120 })
  company!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 120 })
  role!: string;

  @Prop({ type: String, required: true, enum: APPLICATION_STATUSES, default: 'applied' })
  status!: ApplicationStatus;

  @Prop({ type: String, trim: true, maxlength: 2048 })
  jobUrl?: string;

  @Prop({ type: String, trim: true, maxlength: 120 })
  location?: string;

  @Prop({ type: Date })
  appliedAt?: Date;

  @Prop({ type: Date })
  followUpAt?: Date;

  @Prop({ type: String, trim: true, maxlength: 2000 })
  notes?: string;
}

export const ApplicationSchema = SchemaFactory.createForClass(Application);

/** A stored application as read from the database. */
export type ApplicationRow = Application & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};
