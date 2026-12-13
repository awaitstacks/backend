// // // // models/taskSchedulerModel.js — Task Scheduler. PUDHU collections mattum:
// // // //   tasktemplates   → Task (manual / auto one-time / auto repeat)
// // // //   taskassignments → Variant + task + staff (yaarukku endha task)
// // // //   scheduledtasks  → Ovvoru costing (trip) ku staff oda actual task (My Tasks la varradhu)
// // // //   taskrequests    → ETA / Forward request (admin team approve / reject)
// // // // Dates ellaam "YYYY-MM-DD" string (IST day).
// // // import mongoose from "mongoose";

// // // const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
// // // const actorSchema = new mongoose.Schema(
// // //   {
// // //     type: { type: String, default: "" }, // "tourAdmin" | "staff"
// // //     id: { type: String, default: "" },
// // //     name: { type: String, default: "" },
// // //     employeeId: { type: String, default: "" },
// // //   },
// // //   { _id: false },
// // // );
// // // const historySchema = new mongoose.Schema(
// // //   {
// // //     action: { type: String, default: "" },
// // //     at: { type: Date, default: Date.now },
// // //     by: { type: actorSchema, default: () => ({}) },
// // //     note: { type: String, default: "" },
// // //     from: { type: String, default: "" },
// // //     to: { type: String, default: "" },
// // //   },
// // //   { _id: false },
// // // );

// // // // ─── Task template ───
// // // //   manual        → manualDate (from) … manualEndDate (to) — andha naatkal ellaam remind
// // // //   auto + once   → trip start − daysBefore (orey naal)
// // // //   auto + repeat → trip start − daysBefore AND − (daysBefore − 1) (2 naal)
// // // const templateSchema = new mongoose.Schema(
// // //   {
// // //     title: { type: String, required: true, trim: true },
// // //     description: { type: String, trim: true, default: "" },
// // //     type: { type: String, enum: ["manual", "auto"], required: true },
// // //     mode: { type: String, enum: ["once", "repeat", ""], default: "" },
// // //     daysBefore: { type: Number, min: 0, max: 365, default: null },
// // //     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // auto: trip start date / vendor start date la irundhu count
// // //     manualDate: { ...DAY }, // from
// // //     manualEndDate: { ...DAY }, // to ("" = from date mattum)
// // //     manualWeekdays: { type: [Number], default: [] }, // [] = ellaa naal um; [5] = from–to la ovvoru Friday mattum (0 Sun … 6 Sat)
// // //     // Occurrence basis (type "manual" + repeatEvery): ovvoru vaaram / ovvoru maasam — ovvoru thadavaiyum thani task.
// // //     //   manualDate = start, manualEndDate = end ("" = mudivu illa)
// // //     repeatEvery: { type: String, enum: ["", "week", "month"], default: "" },
// // //     repeatWeekdays: { type: [Number], default: [] }, // week: 0 Sun … 6 Sat
// // //     repeatMonthDays: { type: [Number], default: [] }, // month: 1 … 31 (chinna maasam na kadaisi naal)
// // //     resumedAt: { type: Date, default: null }, // Turn on panna neram — off la irundha naatkalukku task varaadhu
// // //     active: { type: Boolean, default: true },
// // //     createdBy: { type: actorSchema, default: () => ({}) },
// // //     // Delete pannadhu — list la varaadhu; pazhaya staff tasks history ku template irukkum
// // //     deletedAt: { type: Date, default: null },
// // //   },
// // //   { timestamps: true },
// // // );

// // // // Assign — oru TRIP (costing) ku mattum. (Pudhu collection: tripassignments)
// // // const assignmentSchema = new mongoose.Schema(
// // //   {
// // //     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // null = trip illaadha manual task
// // //     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
// // //     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
// // //     staff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
// // //     active: { type: Boolean, default: true },
// // //     assignedBy: { type: actorSchema, default: () => ({}) },
// // //     since: { type: String, default: "" }, // Occurrence task — indha naal la irundhu dhaan (marupadi assign pannaa pudhu naal)
// // //   },
// // //   { timestamps: true },
// // // );
// // // assignmentSchema.index({ trip: 1, template: 1, staff: 1 }, { unique: true });
// // // assignmentSchema.index({ variant: 1, active: 1 });
// // // assignmentSchema.index({ staff: 1, active: 1 });

// // // const scheduledTaskSchema = new mongoose.Schema(
// // //   {
// // //     assignment: { type: mongoose.Schema.Types.ObjectId, ref: "tripAssignment", required: true },
// // //     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
// // //     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
// // //     variantName: { type: String, default: "" },
// // //     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // manual task ku null
// // //     tripCode: { type: String, default: "" },
// // //     tripStartDate: { type: String, default: "" },
// // //     vendorStartDate: { type: String, default: "" },
// // //     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // endha date vechu remind date vandhuchu
// // //     title: { type: String, default: "" },
// // //     description: { type: String, default: "" },
// // //     kind: { type: String, enum: ["manual", "once", "repeat"], required: true },
// // //     daysBefore: { type: Number, default: null },
// // //     remindDates: { type: [String], default: [] },
// // //     occurrence: { type: String, default: null }, // Occurrence task: andha thadavai oda date ("2027-01-05"). Matha tasks ku null
// // //     repeatEvery: { type: String, default: "" }, // "week" / "month" — My Tasks la label ku
// // //     dueDate: { ...DAY },
// // //     assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true, index: true },
// // //     status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },
// // //     cancelReason: { type: String, enum: ["", "trip", "assignment", "admin"], default: "" }, // admin = All staff tasks la Delete
// // //     etaChanged: { type: Boolean, default: false },
// // //     completedAt: { type: Date, default: null },
// // //     completedBy: { type: actorSchema, default: null },
// // //     // Staff My Tasks la "Clear completed" pannaa — staff page la mattum maraiyum; admin pages la eppovum theriyum
// // //     staffClearedAt: { type: Date, default: null },
// // //     history: { type: [historySchema], default: [] },
// // //   },
// // //   { timestamps: true },
// // // );
// // // // Occurrence task ku ore assignment la pala task (ovvoru date ku onnu). Pazhaya {assignment, trip} index ah
// // // // ensureTaskIndexes() maathum (data thodaadhu).
// // // scheduledTaskSchema.index({ assignment: 1, trip: 1, occurrence: 1 }, { unique: true });
// // // scheduledTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

// // // const requestSchema = new mongoose.Schema(
// // //   {
// // //     task: { type: mongoose.Schema.Types.ObjectId, ref: "scheduledTask", required: true, index: true },
// // //     type: { type: String, enum: ["eta", "forward"], required: true },
// // //     requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
// // //     newDate: { ...DAY },
// // //     toStaff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", default: null }, // mudhal aal (pazhaya data um idhu dhaan)
// // //     toStaffs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] }, // pala per ku forward (toStaff um idhula irukkum)
// // //     reason: { type: String, trim: true, default: "" },
// // //     status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", index: true }, // withdrawn = staff thaane revoke pannadhu
// // //     decidedBy: { type: actorSchema, default: null },
// // //     decidedAt: { type: Date, default: null },
// // //     decisionNote: { type: String, trim: true, default: "" },
// // //   },
// // //   { timestamps: true },
// // // );

// // // const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
// // // export const taskTemplateModel = model("taskTemplate", templateSchema);
// // // export const assignmentModel = model("tripAssignment", assignmentSchema); // collection: tripassignments
// // // export const taskModel = model("scheduledTask", scheduledTaskSchema);
// // // export const requestModel = model("taskRequest", requestSchema);


// // // models/taskSchedulerModel.js — Task Scheduler. PUDHU collections mattum:
// // //   tasktemplates   → Task (manual / auto one-time / auto repeat)
// // //   taskassignments → Variant + task + staff (yaarukku endha task)
// // //   scheduledtasks  → Ovvoru costing (trip) ku staff oda actual task (My Tasks la varradhu)
// // //   taskrequests    → ETA / Forward request (admin team approve / reject)
// // // Dates ellaam "YYYY-MM-DD" string (IST day).
// // import mongoose from "mongoose";

// // const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
// // const actorSchema = new mongoose.Schema(
// //   {
// //     type: { type: String, default: "" }, // "tourAdmin" | "staff"
// //     id: { type: String, default: "" },
// //     name: { type: String, default: "" },
// //     employeeId: { type: String, default: "" },
// //   },
// //   { _id: false },
// // );
// // const historySchema = new mongoose.Schema(
// //   {
// //     action: { type: String, default: "" },
// //     at: { type: Date, default: Date.now },
// //     by: { type: actorSchema, default: () => ({}) },
// //     note: { type: String, default: "" },
// //     from: { type: String, default: "" },
// //     to: { type: String, default: "" },
// //   },
// //   { _id: false },
// // );

// // // ─── Task template ───
// // //   manual        → manualDate (from) … manualEndDate (to) — andha naatkal ellaam remind
// // //   auto + once   → trip start − daysBefore (orey naal)
// // //   auto + repeat → trip start − daysBefore AND − (daysBefore − 1) (2 naal)
// // const templateSchema = new mongoose.Schema(
// //   {
// //     title: { type: String, required: true, trim: true },
// //     description: { type: String, trim: true, default: "" },
// //     type: { type: String, enum: ["manual", "auto"], required: true },
// //     mode: { type: String, enum: ["once", "repeat", ""], default: "" },
// //     daysBefore: { type: Number, min: 0, max: 365, default: null },
// //     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // auto: trip start date / vendor start date la irundhu count
// //     manualDate: { ...DAY }, // from
// //     manualEndDate: { ...DAY }, // to ("" = from date mattum)
// //     manualWeekdays: { type: [Number], default: [] }, // [] = ellaa naal um; [5] = from–to la ovvoru Friday mattum (0 Sun … 6 Sat)
// //     // Occurrence basis (type "manual" + repeatEvery): ovvoru vaaram / ovvoru maasam — ovvoru thadavaiyum thani task.
// //     //   manualDate = start, manualEndDate = end ("" = mudivu illa)
// //     repeatEvery: { type: String, enum: ["", "week", "month"], default: "" },
// //     repeatWeekdays: { type: [Number], default: [] }, // week: 0 Sun … 6 Sat
// //     repeatMonthDays: { type: [Number], default: [] }, // month: 1 … 31 (chinna maasam na kadaisi naal)
// //     resumedAt: { type: Date, default: null }, // Turn on panna neram — off la irundha naatkalukku task varaadhu
// //     // Default employees — trip select panni Assign pannumbodhu indha task ivangalukku dhaan pogum (automatic / manual).
// //     //   Maathunaa — ini assign pannra trips ku mattum; already kudutha tasks maaraadhu.
// //     defaultStaff: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] },
// //     active: { type: Boolean, default: true },
// //     createdBy: { type: actorSchema, default: () => ({}) },
// //     // Delete pannadhu — list la varaadhu; pazhaya staff tasks history ku template irukkum
// //     deletedAt: { type: Date, default: null },
// //   },
// //   { timestamps: true },
// // );

// // // Assign — oru TRIP (costing) ku mattum. (Pudhu collection: tripassignments)
// // const assignmentSchema = new mongoose.Schema(
// //   {
// //     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // null = trip illaadha manual task
// //     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
// //     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
// //     staff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
// //     active: { type: Boolean, default: true },
// //     assignedBy: { type: actorSchema, default: () => ({}) },
// //     since: { type: String, default: "" }, // Occurrence task — indha naal la irundhu dhaan (marupadi assign pannaa pudhu naal)
// //   },
// //   { timestamps: true },
// // );
// // assignmentSchema.index({ trip: 1, template: 1, staff: 1 }, { unique: true });
// // assignmentSchema.index({ variant: 1, active: 1 });
// // assignmentSchema.index({ staff: 1, active: 1 });

// // const scheduledTaskSchema = new mongoose.Schema(
// //   {
// //     assignment: { type: mongoose.Schema.Types.ObjectId, ref: "tripAssignment", required: true },
// //     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
// //     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
// //     variantName: { type: String, default: "" },
// //     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // manual task ku null
// //     tripCode: { type: String, default: "" },
// //     tripStartDate: { type: String, default: "" },
// //     vendorStartDate: { type: String, default: "" },
// //     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // endha date vechu remind date vandhuchu
// //     title: { type: String, default: "" },
// //     description: { type: String, default: "" },
// //     kind: { type: String, enum: ["manual", "once", "repeat"], required: true },
// //     daysBefore: { type: Number, default: null },
// //     remindDates: { type: [String], default: [] },
// //     occurrence: { type: String, default: null }, // Occurrence task: andha thadavai oda date ("2027-01-05"). Matha tasks ku null
// //     round: { type: Number }, // Manual task: adhe aal ku adhe task pudhu date la marupadi kuduthaa 1, 2, 3… (mudhal task ku illa)
// //     repeatEvery: { type: String, default: "" }, // "week" / "month" — My Tasks la label ku
// //     dueDate: { ...DAY },
// //     assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true, index: true },
// //     status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },
// //     cancelReason: { type: String, enum: ["", "trip", "assignment", "admin"], default: "" }, // admin = All staff tasks la Delete
// //     etaChanged: { type: Boolean, default: false },
// //     completedAt: { type: Date, default: null },
// //     completedBy: { type: actorSchema, default: null },
// //     // Staff My Tasks la "Clear completed" pannaa — staff page la mattum maraiyum; admin pages la eppovum theriyum
// //     staffClearedAt: { type: Date, default: null },
// //     history: { type: [historySchema], default: [] },
// //   },
// //   { timestamps: true },
// // );
// // // Occurrence task ku ore assignment la pala task (ovvoru date ku onnu). Pazhaya {assignment, trip} index ah
// // // ensureTaskIndexes() maathum (data thodaadhu).
// // // Manual task marupadi pudhu date la → round (1, 2…) — adhanaala index la round um.
// // scheduledTaskSchema.index({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
// // scheduledTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

// // const requestSchema = new mongoose.Schema(
// //   {
// //     task: { type: mongoose.Schema.Types.ObjectId, ref: "scheduledTask", required: true, index: true },
// //     type: { type: String, enum: ["eta", "forward"], required: true },
// //     requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
// //     newDate: { ...DAY },
// //     toStaff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", default: null }, // mudhal aal (pazhaya data um idhu dhaan)
// //     toStaffs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] }, // pala per ku forward (toStaff um idhula irukkum)
// //     reason: { type: String, trim: true, default: "" },
// //     status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", index: true }, // withdrawn = staff thaane revoke pannadhu
// //     decidedBy: { type: actorSchema, default: null },
// //     decidedAt: { type: Date, default: null },
// //     decisionNote: { type: String, trim: true, default: "" },
// //   },
// //   { timestamps: true },
// // );

// // const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
// // export const taskTemplateModel = model("taskTemplate", templateSchema);
// // export const assignmentModel = model("tripAssignment", assignmentSchema); // collection: tripassignments
// // export const taskModel = model("scheduledTask", scheduledTaskSchema);
// // export const requestModel = model("taskRequest", requestSchema);

// // models/taskSchedulerModel.js — Task Scheduler. PUDHU collections mattum:
// //   tasktemplates   → Task (manual / auto one-time / auto repeat)
// //   taskassignments → Variant + task + staff (yaarukku endha task)
// //   scheduledtasks  → Ovvoru costing (trip) ku staff oda actual task (My Tasks la varradhu)
// //   taskrequests    → ETA / Forward request (admin team approve / reject)
// // Dates ellaam "YYYY-MM-DD" string (IST day).
// import mongoose from "mongoose";

// const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
// const actorSchema = new mongoose.Schema(
//   {
//     type: { type: String, default: "" }, // "tourAdmin" | "staff"
//     id: { type: String, default: "" },
//     name: { type: String, default: "" },
//     employeeId: { type: String, default: "" },
//   },
//   { _id: false },
// );
// const historySchema = new mongoose.Schema(
//   {
//     action: { type: String, default: "" },
//     at: { type: Date, default: Date.now },
//     by: { type: actorSchema, default: () => ({}) },
//     note: { type: String, default: "" },
//     from: { type: String, default: "" },
//     to: { type: String, default: "" },
//   },
//   { _id: false },
// );

// // ─── Task template ───
// //   manual        → manualDate (from) … manualEndDate (to) — andha naatkal ellaam remind
// //   auto + once   → trip start − daysBefore (orey naal)
// //   auto + repeat → trip start − daysBefore AND − (daysBefore − 1) (2 naal)
// const templateSchema = new mongoose.Schema(
//   {
//     title: { type: String, required: true, trim: true },
//     description: { type: String, trim: true, default: "" },
//     type: { type: String, enum: ["manual", "auto", "dynamic"], required: true }, // dynamic = date Assign la (trip ku) kudukkuradhu
//     mode: { type: String, enum: ["once", "repeat", ""], default: "" },
//     daysBefore: { type: Number, min: 0, max: 365, default: null },
//     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // auto: trip start date / vendor start date la irundhu count
//     manualDate: { ...DAY }, // from
//     manualEndDate: { ...DAY }, // to ("" = from date mattum)
//     manualWeekdays: { type: [Number], default: [] }, // [] = ellaa naal um; [5] = from–to la ovvoru Friday mattum (0 Sun … 6 Sat)
//     // Occurrence basis (type "manual" + repeatEvery): ovvoru vaaram / ovvoru maasam — ovvoru thadavaiyum thani task.
//     //   manualDate = start, manualEndDate = end ("" = mudivu illa)
//     repeatEvery: { type: String, enum: ["", "week", "month"], default: "" },
//     repeatWeekdays: { type: [Number], default: [] }, // week: 0 Sun … 6 Sat
//     repeatMonthDays: { type: [Number], default: [] }, // month: 1 … 31 (chinna maasam na kadaisi naal)
//     resumedAt: { type: Date, default: null }, // Turn on panna neram — off la irundha naatkalukku task varaadhu
//     // Default employees — trip select panni Assign pannumbodhu indha task ivangalukku dhaan pogum (automatic / manual).
//     //   Maathunaa — ini assign pannra trips ku mattum; already kudutha tasks maaraadhu.
//     defaultStaff: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] },
//     active: { type: Boolean, default: true },
//     createdBy: { type: actorSchema, default: () => ({}) },
//     // Delete pannadhu — list la varaadhu; pazhaya staff tasks history ku template irukkum
//     deletedAt: { type: Date, default: null },
//   },
//   { timestamps: true },
// );

// // Assign — oru TRIP (costing) ku mattum. (Pudhu collection: tripassignments)
// const assignmentSchema = new mongoose.Schema(
//   {
//     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // null = trip illaadha manual task
//     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
//     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
//     staff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
//     active: { type: Boolean, default: true },
//     assignedBy: { type: actorSchema, default: () => ({}) },
//     since: { type: String, default: "" }, // Occurrence task — indha naal la irundhu dhaan (marupadi assign pannaa pudhu naal)
//   },
//   { timestamps: true },
// );
// assignmentSchema.index({ trip: 1, template: 1, staff: 1 }, { unique: true });
// assignmentSchema.index({ variant: 1, active: 1 });
// assignmentSchema.index({ staff: 1, active: 1 });

// const scheduledTaskSchema = new mongoose.Schema(
//   {
//     assignment: { type: mongoose.Schema.Types.ObjectId, ref: "tripAssignment", required: true },
//     template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
//     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
//     variantName: { type: String, default: "" },
//     trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // manual task ku null
//     tripCode: { type: String, default: "" },
//     tripStartDate: { type: String, default: "" },
//     vendorStartDate: { type: String, default: "" },
//     baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // endha date vechu remind date vandhuchu
//     title: { type: String, default: "" },
//     description: { type: String, default: "" },
//     kind: { type: String, enum: ["manual", "once", "repeat", "dynamic"], required: true },
//     daysBefore: { type: Number, default: null },
//     remindDates: { type: [String], default: [] },
//     occurrence: { type: String, default: null }, // Occurrence task: andha thadavai oda date ("2027-01-05"). Matha tasks ku null
//     round: { type: Number }, // Manual task: adhe aal ku adhe task pudhu date la marupadi kuduthaa 1, 2, 3… (mudhal task ku illa)
//     repeatEvery: { type: String, default: "" }, // "week" / "month" — My Tasks la label ku
//     dueDate: { ...DAY },
//     assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true, index: true },
//     status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },
//     cancelReason: { type: String, enum: ["", "trip", "assignment", "admin"], default: "" }, // admin = All staff tasks la Delete
//     etaChanged: { type: Boolean, default: false },
//     completedAt: { type: Date, default: null },
//     completedBy: { type: actorSchema, default: null },
//     // Staff My Tasks la "Clear completed" pannaa — staff page la mattum maraiyum; admin pages la eppovum theriyum
//     staffClearedAt: { type: Date, default: null },
//     history: { type: [historySchema], default: [] },
//   },
//   { timestamps: true },
// );
// // Occurrence task ku ore assignment la pala task (ovvoru date ku onnu). Pazhaya {assignment, trip} index ah
// // ensureTaskIndexes() maathum (data thodaadhu).
// // Manual task marupadi pudhu date la → round (1, 2…) — adhanaala index la round um.
// scheduledTaskSchema.index({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
// scheduledTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

// const requestSchema = new mongoose.Schema(
//   {
//     task: { type: mongoose.Schema.Types.ObjectId, ref: "scheduledTask", required: true, index: true },
//     type: { type: String, enum: ["eta", "forward"], required: true },
//     requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
//     newDate: { ...DAY },
//     toStaff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", default: null }, // mudhal aal (pazhaya data um idhu dhaan)
//     toStaffs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] }, // pala per ku forward (toStaff um idhula irukkum)
//     reason: { type: String, trim: true, default: "" },
//     status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", index: true }, // withdrawn = staff thaane revoke pannadhu
//     decidedBy: { type: actorSchema, default: null },
//     decidedAt: { type: Date, default: null },
//     decisionNote: { type: String, trim: true, default: "" },
//   },
//   { timestamps: true },
// );

// const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
// export const taskTemplateModel = model("taskTemplate", templateSchema);
// export const assignmentModel = model("tripAssignment", assignmentSchema); // collection: tripassignments
// export const taskModel = model("scheduledTask", scheduledTaskSchema);
// export const requestModel = model("taskRequest", requestSchema);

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
//   manual        → manualDate (from) … manualEndDate (to) — andha naatkal ellaam remind
//   auto + once   → trip start − daysBefore (orey naal)
//   auto + repeat → trip start − daysBefore AND − (daysBefore − 1) (2 naal)
const templateSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    type: { type: String, enum: ["manual", "auto", "dynamic"], required: true }, // dynamic = date Assign la (trip ku) kudukkuradhu
    mode: { type: String, enum: ["once", "repeat", ""], default: "" },
    daysBefore: { type: Number, min: 0, max: 365, default: null },
    baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // auto: trip start date / vendor start date la irundhu count
    manualDate: { ...DAY }, // from
    manualEndDate: { ...DAY }, // to ("" = from date mattum)
    manualWeekdays: { type: [Number], default: [] }, // [] = ellaa naal um; [5] = from–to la ovvoru Friday mattum (0 Sun … 6 Sat)
    // Occurrence basis (type "manual" + repeatEvery): ovvoru vaaram / ovvoru maasam — ovvoru thadavaiyum thani task.
    //   manualDate = start, manualEndDate = end ("" = mudivu illa)
    repeatEvery: { type: String, enum: ["", "week", "month"], default: "" },
    repeatWeekdays: { type: [Number], default: [] }, // week: 0 Sun … 6 Sat
    repeatMonthDays: { type: [Number], default: [] }, // month: 1 … 31 (chinna maasam na kadaisi naal)
    resumedAt: { type: Date, default: null }, // Turn on panna neram — off la irundha naatkalukku task varaadhu
    // Default employees — trip select panni Assign pannumbodhu indha task ivangalukku dhaan pogum (automatic / manual).
    //   Maathunaa — ini assign pannra trips ku mattum; already kudutha tasks maaraadhu.
    defaultStaff: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] },
    active: { type: Boolean, default: true },
    createdBy: { type: actorSchema, default: () => ({}) },
    // Delete pannadhu — list la varaadhu; pazhaya staff tasks history ku template irukkum
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Assign — oru TRIP (costing) ku mattum. (Pudhu collection: tripassignments)
const assignmentSchema = new mongoose.Schema(
  {
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // null = trip illaadha manual task
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
    template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
    active: { type: Boolean, default: true },
    assignedBy: { type: actorSchema, default: () => ({}) },
    since: { type: String, default: "" }, // Occurrence task — indha naal la irundhu dhaan (marupadi assign pannaa pudhu naal)
    // Occurrence task — indha aal oda from – to (assign pannumbodhu task la irundhadhu). Task Edit la date maathunaa
    //   already assign aanavangalukku idhu maaraadhu; ini assign pannravangalukku mattum pudhu date. ownRange false = pazhaya data (task oda date).
    ownRange: { type: Boolean, default: false },
    rangeFrom: { type: String, default: "" },
    rangeTo: { type: String, default: "" }, // "" = mudivu illa
  },
  { timestamps: true },
);
assignmentSchema.index({ trip: 1, template: 1, staff: 1 }, { unique: true });
assignmentSchema.index({ variant: 1, active: 1 });
assignmentSchema.index({ staff: 1, active: 1 });

const scheduledTaskSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: "tripAssignment", required: true },
    template: { type: mongoose.Schema.Types.ObjectId, ref: "taskTemplate", required: true },
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", default: null },
    variantName: { type: String, default: "" },
    trip: { type: mongoose.Schema.Types.ObjectId, ref: "tourCosting", default: null }, // manual task ku null
    tripCode: { type: String, default: "" },
    tripStartDate: { type: String, default: "" },
    vendorStartDate: { type: String, default: "" },
    baseOn: { type: String, enum: ["trip", "vendor"], default: "trip" }, // endha date vechu remind date vandhuchu
    title: { type: String, default: "" },
    description: { type: String, default: "" },
    kind: { type: String, enum: ["manual", "once", "repeat", "dynamic"], required: true },
    daysBefore: { type: Number, default: null },
    remindDates: { type: [String], default: [] },
    occurrence: { type: String, default: null }, // Occurrence task: andha thadavai oda date ("2027-01-05"). Matha tasks ku null
    round: { type: Number }, // Manual task: adhe aal ku adhe task pudhu date la marupadi kuduthaa 1, 2, 3… (mudhal task ku illa)
    repeatEvery: { type: String, default: "" }, // "week" / "month" — My Tasks la label ku
    dueDate: { ...DAY },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true, index: true },
    status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },
    cancelReason: { type: String, enum: ["", "trip", "assignment", "admin"], default: "" }, // admin = All staff tasks la Delete
    etaChanged: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    completedBy: { type: actorSchema, default: null },
    // Staff My Tasks la "Clear completed" pannaa — staff page la mattum maraiyum; admin pages la eppovum theriyum
    staffClearedAt: { type: Date, default: null },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);
// Occurrence task ku ore assignment la pala task (ovvoru date ku onnu). Pazhaya {assignment, trip} index ah
// ensureTaskIndexes() maathum (data thodaadhu).
// Manual task marupadi pudhu date la → round (1, 2…) — adhanaala index la round um.
scheduledTaskSchema.index({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
scheduledTaskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });

const requestSchema = new mongoose.Schema(
  {
    task: { type: mongoose.Schema.Types.ObjectId, ref: "scheduledTask", required: true, index: true },
    type: { type: String, enum: ["eta", "forward"], required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "staff", required: true },
    newDate: { ...DAY },
    toStaff: { type: mongoose.Schema.Types.ObjectId, ref: "staff", default: null }, // mudhal aal (pazhaya data um idhu dhaan)
    toStaffs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "staff" }], default: [] }, // pala per ku forward (toStaff um idhula irukkum)
    reason: { type: String, trim: true, default: "" },
    status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", index: true }, // withdrawn = staff thaane revoke pannadhu
    decidedBy: { type: actorSchema, default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
export const taskTemplateModel = model("taskTemplate", templateSchema);
export const assignmentModel = model("tripAssignment", assignmentSchema); // collection: tripassignments
export const taskModel = model("scheduledTask", scheduledTaskSchema);
export const requestModel = model("taskRequest", requestSchema);