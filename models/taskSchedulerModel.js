// models/taskSchedulerModel.js — Task Scheduler. PUDHU collections mattum:
//   tasktemplates   → Task (manual / auto one-time / auto repeat)
//   taskassignments → Variant + task + staff (yaarukku endha task)
//   scheduledtasks  → Ovvoru costing (trip) ku staff oda actual task (My Tasks la varradhu)
//   taskrequests    → ETA / Forward request (admin team approve / reject)
// Dates ellaam "YYYY-MM-DD" string (IST day).
import mongoose from "mongoose";

const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
const actorSchema = new mongoose.Schema(
  {
    type: { type: String, default: "" }, // "tourAdmin" | "staff"
    id: { type: String, default: "" },
    name: { type: String, default: "" },
    employeeId: { type: String, default: "" },
  },
  { _id: false },
);
const historySchema = new mongoose.Schema(
  {
    action: { type: String, default: "" },
    at: { type: Date, default: Date.now },
    by: { type: actorSchema, default: () => ({}) },
    note: { type: String, default: "" },
    from: { type: String, default: "" },
    to: { type: String, default: "" },
  },
  { _id: false },
);

// ─── Task template ───
//   manual        → manualDate (orey naal)
//   auto + once   → trip start − daysBefore (orey naal)
//   auto + repeat → trip start − daysBefore AND − (daysBefore − 1) (2 naal)
const templateSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    type: { type: String, enum: ["manual", "auto"], required: true },
    mode: { type: String, enum: ["once", "repeat", ""], default: "" },
    daysBefore: { type: Number, min: 0, max: 365, default: null },
    manualDate: { ...DAY },
    active: { type: Boolean, default: true },
    createdBy: { type: actorSchema, default: () => ({}) },
  },
  { timestamps: true },
);

const assignmentSchema = new mongoose.Schema(
  {
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
    active: { type: Boolean, default: true },
    assignedBy: { type: actorSchema, default: () => ({}) },
  },
  { timestamps: true },
);
assignmentSchema.index({ variant: 1, template: 1, staff: 1 }, { unique: true });
assignmentSchema.index({ staff: 1, active: 1 });

const scheduledTaskSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: "taskAssignment", required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", required: true },
    variantName: { type: String, default: "" },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // manual task ku null
    tripCode: { type: String, default: "" },
    tripStartDate: { type: String, default: "" },
    title: { type: String, default: "" },
    description: { type: String, default: "" },
    kind: { type: String, enum: ["manual", "once", "repeat"], required: true },
    daysBefore: { type: Number, default: null },
    remindDates: { type: [String], default: [] },
    dueDate: { ...DAY },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true, index: true },
    status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },
    cancelReason: { type: String, enum: ["", "trip", "assignment"], default: "" },
    etaChanged: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    completedBy: { type: actorSchema, default: null },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);
scheduledTaskSchema.index({ assignment: 1, trip: 1 }, { unique: true });
scheduledTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

const requestSchema = new mongoose.Schema(
  {
    task: { type: mongoose.Schema.Types.ObjectId, ref: "scheduledTask", required: true, index: true },
    type: { type: String, enum: ["eta", "forward"], required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
    newDate: { ...DAY },
    toStaff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", default: null },
    reason: { type: String, trim: true, default: "" },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    decidedBy: { type: actorSchema, default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
export const taskTemplateModel = model("taskTemplate", templateSchema);
export const assignmentModel = model("taskAssignment", assignmentSchema);
export const taskModel = model("scheduledTask", scheduledTaskSchema);
export const requestModel = model("taskRequest", requestSchema);