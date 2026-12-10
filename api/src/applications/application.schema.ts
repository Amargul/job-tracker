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

// A skill the job post asks for. These classes must be above Application, because
// the @Prop type is read when the class is defined.
@Schema({ _id: false })
export class RequiredSkill {
  @Prop({ type: String, required: true, trim: true, maxlength: 60 })
  name!: string;

  @Prop({ type: String, required: true, enum: ['must', 'nice'] })
  importance!: 'must' | 'nice';

  // The candidate's own spelling of the matching skill, or null.
  @Prop({ type: String, default: null, trim: true, maxlength: 60 })
  matchedWith!: string | null;
}
export const RequiredSkillSchema = SchemaFactory.createForClass(RequiredSkill);

/** The saved result of an AI job analysis. The job post itself is never stored. */
@Schema({ _id: false })
export class JobAnalysis {
  @Prop({ type: String, required: true, trim: true, maxlength: 300 })
  summary!: string;

  @Prop({ type: Number, required: true, min: 0, max: 100 })
  matchScore!: number;

  @Prop({ type: Date, required: true })
  analyzedAt!: Date;

  // The model name that was used, so a later change of GEMINI_MODEL is visible.
  @Prop({ type: String, required: true })
  aiModel!: string;

  @Prop({ type: [RequiredSkillSchema], default: [] })
  requiredSkills!: RequiredSkill[];
}
export const JobAnalysisSchema = SchemaFactory.createForClass(JobAnalysis);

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

  // default: undefined keeps the field out of the database until an analysis is saved.
  @Prop({ type: JobAnalysisSchema, default: undefined })
  analysis?: JobAnalysis;
}

export const ApplicationSchema = SchemaFactory.createForClass(Application);

/** A stored application as read from the database. */
export type ApplicationRow = Application & {
  _id: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};
