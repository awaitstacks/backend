// routes/taskPlannerRoute.js — Task Planner. Thaniyaa server.js la mount pannala:
//   tourAdminRoute.js la →  touradminRouter.use("/task-planner", taskPlannerRouter)
//   So URL: /api/touradmin/task-planner/...
// Admin (atoken) — ellaam. Staff (stoken) — role la andha page (tab) irundhaa mattum.
// My Tasks (/my/...) — staff login ku mattum.
// Add Tour dropdown (/costings/for-tour) — Admin, Tour Admin (ttoken), staff — moonum.
import express from "express";
import authAdmin from "../middlewares/authAdmin.js";
import authTour from "../middlewares/authTour.js";
import { authStaff } from "../middlewares/authStaff.js";
import {
  listStaffOptions,
  listVariants, createVariant, updateVariant,
  nextTripCode, listTrips, listCostingsForTour, createTrip, updateTrip,
  listTemplates, createTemplate, updateTemplate,
  listAssignments, assignTasks, removeAssignment, listAllTasks,
  myTasks, myTaskHistory, completeMyTask, reopenMyTask, requestEta, requestForward, cancelMyRequest,
  listRequests, decideRequest,
} from "../controllers/taskPlannerController.js";

// Page paths (TourApp.jsx appRoutes la irukura adhe path) — Staff Roles la checkbox
export const TP_TABS = {
  variants: "/tour-variants",
  trips: "/tour-costing",
  tasks: "/task-scheduler",
  requests: "/task-requests",
};

// Admin → authAdmin. Staff → login + kudutha tabs la edhaavadhu onnu role la irukkanum.
const allow = (...tabs) => (req, res, next) => {
  const { atoken, stoken } = req.headers;
  if (stoken && !atoken) {
    return authStaff(req, res, (err) => {
      if (err) return next(err);
      const mine = req.staff?.role?.tabs || [];
      if (!tabs.some((t) => mine.includes(t))) {
        return res.status(403).json({ success: false, message: "You don't have access to this section." });
      }
      return next();
    });
  }
  return authAdmin(req, res, next);
};

// Add Tour page (Admin AddTour + Tour Admin AddTourDetail + staff) — trip dropdown mattum
const anyLogin = (req, res, next) => {
  const { atoken, ttoken, stoken } = req.headers;
  if (atoken) return authAdmin(req, res, next);
  if (ttoken) return authTour(req, res, next);
  if (stoken) return authStaff(req, res, next);
  return res.status(401).json({ success: false, message: "Not authorized. Please login again." });
};

const { variants: V, trips: T, tasks: K, requests: R } = TP_TABS;
const taskPlannerRouter = express.Router();

// Staff dropdown (assign / admin view)
taskPlannerRouter.get("/staff-options", allow(K, R), listStaffOptions);

// 1. Variants
taskPlannerRouter.get("/variants", allow(V, T, K, R), listVariants);
taskPlannerRouter.post("/variants", allow(V), createVariant);
taskPlannerRouter.put("/variants/:id", allow(V), updateVariant);

// 2. Costing
taskPlannerRouter.get("/costings/next-code", allow(T), nextTripCode);
taskPlannerRouter.get("/costings/for-tour", anyLogin, listCostingsForTour);
taskPlannerRouter.get("/costings", allow(T, K), listTrips);
taskPlannerRouter.post("/costings", allow(T), createTrip);
taskPlannerRouter.patch("/costings/:id", allow(T), updateTrip);

// 3. Task Scheduler (create + assign)
taskPlannerRouter.get("/templates", allow(K), listTemplates);
taskPlannerRouter.post("/templates", allow(K), createTemplate);
taskPlannerRouter.put("/templates/:id", allow(K), updateTemplate);
taskPlannerRouter.get("/assignments", allow(K), listAssignments);
taskPlannerRouter.post("/assignments", allow(K), assignTasks);
taskPlannerRouter.delete("/assignments/:id", allow(K), removeAssignment);
taskPlannerRouter.get("/all-tasks", allow(K, R), listAllTasks);

// 4. My Tasks (staff login)
taskPlannerRouter.get("/my/staff-options", authStaff, listStaffOptions);
taskPlannerRouter.get("/my/tasks", authStaff, myTasks);
taskPlannerRouter.get("/my/tasks/:id/history", authStaff, myTaskHistory);
taskPlannerRouter.patch("/my/tasks/:id/complete", authStaff, completeMyTask);
taskPlannerRouter.patch("/my/tasks/:id/reopen", authStaff, reopenMyTask);
taskPlannerRouter.post("/my/tasks/:id/eta-request", authStaff, requestEta);
taskPlannerRouter.post("/my/tasks/:id/forward-request", authStaff, requestForward);
taskPlannerRouter.delete("/my/requests/:requestId", authStaff, cancelMyRequest);

// 5. Requests (admin team)
taskPlannerRouter.get("/requests", allow(R), listRequests);
taskPlannerRouter.patch("/requests/:id/:decision", allow(R), decideRequest);

export default taskPlannerRouter;