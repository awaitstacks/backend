import express from "express";
import {
  bookingComplete,
  bookingsTour,
  loginTour,
  markOfflineAdvancePaid,
  markOfflineBalancePaid,
  markAdvanceReceiptSent,
  markBalanceReceiptSent,
  tourDashboard,
  tourList,
  tourProfile,
  updateTourProfile,
  updateTraveller,
  viewTourBalance,
  updateTourBalance,
  updateModifyReceipt,
  viewBooking,
  getBookingInvoice,
  getCancellationsByBooking,
  updateBookingBalance,
  getManagedBookingsHistory,
  updateTourAdvance,
  viewTourAdvance,
  allotRooms, // Ensure this is imported
  getToursByYear,
  getAvailableTourYears,
  getAllBookings,
  TaskBookingComplete,
  taskMarkModifyReceipt,
  taskMarkAdvanceReceiptSent,
  taskMarkBalanceReceiptSent,
  taskMarkCancellationReceipt,
  taskMarkManageBookingReceipt,
  addTour,
  createTourVehicle,
  updateTourVehicle,
  toggleVehicleSeatSelection,
  getTourVehicles,
  deleteTourVehicle,
  getAllPaymentMethods,
  createPaymentMethod,
  updatePaymentMethod,
  deletePaymentMethod,
  getTourVehicleSeatOverview,
  createTourPaymentMethod,
  getTourPaymentMethods,
  updateTourPaymentMethod,
  deleteTourPaymentMethod,
  updateBalanceRemark,
  deleteBalanceRemark,
  updateAdvanceRemark,
  deleteAdvanceRemark,
  getManualRooms,
  addGuestRoom,
  addLeaderRoom,
  deleteLeaderRoom,
  getAllEnquiries,
  getEnquiryById,
  updateEnquiry,
  // deleteEnquiry,
  toggleRatePassed,
  acceptEnquiry,
  rejectEnquiry,
  adminCreateEnquiry,
  updateBookingInvoice,
  deleteBookingInvoice,
  getTourQueries,
  closeQuery,
  pickupQuery,
  processQuery,
  rejectQuery,
  getAdminReplies,
  addAdminReply,
  getAdminQuerySync,
  editAdminReply,
  deleteAdminReply,
  raiseTourQuery,
  updateTourQuery,
  deleteTourQuery,
  getAdminCreatedBookings,
  adminAddBooking,
  adminCancelTraveller,
  closeEnquiry,
  reopenEnquiry,
  cancelEnquiry,
  pickupEnquiry,
  reopenTourQuery,
  delegateTourQuery,
  reactAdminReply,


} from "../controllers/tourController.js";
// import authTour from "../middlewares/authTour.js";
import authTourStrict from "../middlewares/authTour.js";
import authAdminStrict from "../middlewares/authAdmin.js"; // Admin view-only routes ku
import { authTourOrStaff, forceRaisedByStaff, stampStaffRaisedBy } from "../middlewares/authStaff.js"; import { tourUpload } from "../middlewares/multer.js";
import { paymentQrUpload, staffPhotoUpload, queryUpload, aadhaarUpload, paymentScreenshotUpload } from "../middlewares/multer.js";
import cancelBookingController from "../controllers/cancelController.js";
import { extractAadhaar, uploadPaymentScreenshot, saveBookingNotes, saveAadhaarUpload, getAadhaarBookings, addCoTraveller, uploadGroupPayment, linkGroupTnr, editAadhaarTraveller, deleteAadhaarTraveller, linkGuestTnr, unlinkGuestTnr, deleteGroupPayment, getPaymentTasks, markPaymentTaskDone, searchUserBookings, uploadUserTravellerAadhaar, uploadUserBookingPayment, exportActiveTravellersPdfData, getPaymentRecords } from "../controllers/aadhaarController.js";
import {
  createStaff, getAllStaff, getStaffById, updateStaff, deleteStaff,
  getStaffOpenWork,
} from "../controllers/staffController.js";
import {
  getRoles, createRole, updateRole, deleteRole,
} from "../controllers/staffRoleController.js";
import { lookupTicketTnr, forceRaisedToFromTnr } from "../controllers/ticketTnrController.js";
import { getMyEditHistory } from "../controllers/tourAdminController.js";

import { get } from "mongoose";
import {
  getAllEnquiriesScoped, pickupEnquiryZone, forwardEnquiry, enquiryGate,
  listFitZones, createFitZone, updateFitZone, deleteFitZone, updateEnquiryZones, gvShareAccess, reopenClosedEnquiry,
} from "../controllers/fitEnquiryFlowController.js";
import { ticketUpload, parseTrainTickets } from "../controllers/nameListController.js";
import { tnrTicketUpload, uploadTnrTickets, listTnrTickets, getTnrTicketFile, updateTnrTicket, deleteTnrTicket } from "../controllers/tnrTicketController.js";
const authTour = authTourOrStaff();

// Admin login (atoken mattum) → view only. Tour Admin / Staff → munnaadi maadhiriye authTour.
const authTourOrAdminView = (req, res, next) => {
  const { ttoken, stoken, atoken } = req.headers;
  if (atoken && !ttoken && !stoken) return authAdminStrict(req, res, next);
  return authTour(req, res, next);
};
const tourRouter = express.Router();
tourRouter.get("/check-session", authTourStrict, (req, res) => res.json({ success: true }));
tourRouter.post("/tnr-tickets/:tnr", authTour, tnrTicketUpload, uploadTnrTickets);
tourRouter.get("/tnr-tickets/:tnr", authTour, listTnrTickets);
tourRouter.get("/tnr-ticket-file/:id", authTour, getTnrTicketFile);
tourRouter.patch("/tnr-ticket/:id", authTour, updateTnrTicket);
tourRouter.delete("/tnr-ticket/:id", authTour, deleteTnrTicket);
// FIT Enquiry Zones — Tour admin + staff ellarum
tourRouter.get("/fit-zones", authTourOrAdminView, listFitZones);
tourRouter.post("/fit-zones", authTour, createFitZone);
tourRouter.put("/fit-zones/:id", authTour, updateFitZone);
tourRouter.delete("/fit-zones/:id", authTour, deleteFitZone);

// Balance Remarks
tourRouter.put("/balance/:tnr/remark", authTour, updateBalanceRemark);           // Edit remark
tourRouter.delete("/balance/:tnr/remark", authTour, deleteBalanceRemark);        // Delete remark
// Advance Remarks
tourRouter.put("/advance/:tnr/remark", authTour, updateAdvanceRemark);           // Edit remark
tourRouter.delete("/advance/:tnr/remark", authTour, deleteAdvanceRemark); // Delete remark

tourRouter.get("/list", tourList);
tourRouter.post("/login", loginTour);
tourRouter.get("/bookings-tour/:tourId", authTour, bookingsTour);
tourRouter.post("/complete-bookingtour", authTour, bookingComplete);
tourRouter.get("/tour-dashboard/:tourId", authTour, tourDashboard);
tourRouter.get("/tour-profile/:tourId", authTour, tourProfile);
tourRouter.put("/update-tourprofile", authTour, tourUpload, updateTourProfile);
tourRouter.put("/mark-advancepaid", authTour, markOfflineAdvancePaid);
tourRouter.put("/mark-balancepaid", authTour, markOfflineBalancePaid);
tourRouter.put("/update-traveller", authTour, updateTraveller);
tourRouter.post("/name-list/parse-tickets", authTour, ticketUpload, parseTrainTickets);
tourRouter.put("/mark-advance-receipt", authTour, markAdvanceReceiptSent);
tourRouter.put("/mark-balance-receipt", authTour, markBalanceReceiptSent);
// tourRouter.get("/view-tour-balance/:bookingId", authTour, viewTourBalance);
tourRouter.get("/view-tour-balance/:tnr", authTour, viewTourBalance);
// tourRouter.get("/view-tour-advance/:bookingId", authTour, viewTourAdvance);
tourRouter.get("/view-tour-advance/:tnr", authTour, viewTourAdvance);
// tourRouter.post("/update-tour-balance/:bookingId", authTour, updateTourBalance);
tourRouter.post("/update-tour-balance/:tnr", authTour, updateTourBalance);
tourRouter.post("/update-tour-advance/:tnr", authTour, updateTourAdvance);

tourRouter.put("/mark-modify-receipt", authTour, updateModifyReceipt); // New route
tourRouter.get("/view-booking-cancel/:tnr", authTour, viewBooking);
tourRouter.get("/invoice/:tnr", getBookingInvoice);// New route
tourRouter.put("/invoice/:tnr", updateBookingInvoice);
tourRouter.delete("/invoice/:tnr", deleteBookingInvoice);
tourRouter.get("/cancelled-bookings/:tnr", getCancellationsByBooking); // New route
// tourRouter.post("/calculate-cancellation", viewBooking); // New route
tourRouter.post("/bookings/:tnr/cancel", cancelBookingController);
tourRouter.post(
  "/manage-booking-balance/:bookingId",
  authTour,
  updateBookingBalance,
);
tourRouter.get("/managed-bookings/history", getManagedBookingsHistory);
tourRouter.get("/allot-rooms/:tourId", allotRooms);
// ==================== NEW MANUAL ROOM ROUTES ====================

// View Both Guest & Leader Rooms
tourRouter.get("/:tourId/manual-rooms", getManualRooms);

// Add Guest Room
tourRouter.post("/:tourId/add-guest-room", authTour, addGuestRoom);

// Add Leader Room
tourRouter.post("/:tourId/add-leader-room", authTour, addLeaderRoom);
tourRouter.delete("/:tourId/leader-room/:roomId", deleteLeaderRoom);

tourRouter.get("/year/:year", getToursByYear);
tourRouter.get("/year", getAvailableTourYears);
tourRouter.get("/bookings-all", getAllBookings);

// In your tourRouter file (or wherever you define routes)

tourRouter.put("/task/complete-booking", authTour, TaskBookingComplete);
tourRouter.put("/task/modify-receipt", authTour, taskMarkModifyReceipt);
tourRouter.put(
  "/task/mark-advance-receipt-sent",
  authTour,
  taskMarkAdvanceReceiptSent,
);
tourRouter.put(
  "/task/mark-balance-receipt-sent",
  authTour,
  taskMarkBalanceReceiptSent,
);
tourRouter.put(
  "/task/mark-cancellation-receipt-sent",
  authTour,
  taskMarkCancellationReceipt,
);
tourRouter.put(
  "/task/mark-managebooking-receipt-sent",
  authTour,
  taskMarkManageBookingReceipt,
);
tourRouter.post("/add-tour", tourUpload, addTour);

// 1. Create a new vehicle for a tour
tourRouter.post("/:tourId/vehicles", authTour, createTourVehicle);

tourRouter.patch("/:tourId/vehicles/:vehicleId", authTour, updateTourVehicle);

tourRouter.patch(
  "/:tourId/vehicles/:vehicleId/toggle-seat-selection",
  authTour,
  toggleVehicleSeatSelection,
);

tourRouter.get("/:tourId/vehicles", authTour, getTourVehicles);
// Vehicle seat allocation overview for a tour (shows only seated travellers)
tourRouter.get(
  "/:tourId/vehicle-seat-allocation",
  authTour,
  getTourVehicleSeatOverview,
);

tourRouter.delete("/:tourId/vehicles/:vehicleId", authTour, deleteTourVehicle);
tourRouter.get("/payment-methods", authTour, getAllPaymentMethods);
tourRouter.post(
  "/create-payment-methods",
  authTour,
  paymentQrUpload,
  createPaymentMethod,
);
tourRouter.put(
  "/update-payment-methods/:id",
  authTour,
  paymentQrUpload,
  updatePaymentMethod,
);

tourRouter.delete("/delete-payment-methods/:id", authTour, deletePaymentMethod);


tourRouter.get("/:tourId/payment-methods", authTour, getTourPaymentMethods);

tourRouter.post(
  "/:tourId/create-payment-methods",
  authTour,
  paymentQrUpload,
  createTourPaymentMethod,
);
tourRouter.put('/:tourId/update-payment-methods/:id',
  authTour,
  paymentQrUpload,
  updateTourPaymentMethod,
);

tourRouter.delete('/:tourId/delete-payment-methods/:id', authTour, deleteTourPaymentMethod);
tourRouter.post('/enquiry/create', authTour, adminCreateEnquiry);
tourRouter.get('/enquiry/all', authTour, getAllEnquiriesScoped);
tourRouter.get('/enquiry/:id', authTour, getEnquiryById);
tourRouter.put('/enquiry/:id/update', authTour, enquiryGate("edit"), updateEnquiry);
// tourRouter.delete('/enquiry/:id/delete', authTour, deleteEnquiry);
tourRouter.put('/enquiry/:id/rate-passed', authTour, enquiryGate("ratePassed"), toggleRatePassed);
tourRouter.put('/enquiry/:id/accept', authTour, enquiryGate("accept"), acceptEnquiry);
tourRouter.put('/enquiry/:id/reject', authTour, enquiryGate("reject"), rejectEnquiry);// tourRouter.post('/staff/create', authTour, staffPhotoUpload, createStaff);
// tourRouter.get('/staff/all', authTour, getAllStaff); // '/staff/:id'-kku munnadi
// tourRouter.get('/staff/:id', authTour, getStaffById);
// tourRouter.put('/staff/:id/update', authTour, staffPhotoUpload, updateStaff);
// tourRouter.delete('/staff/:id/delete', authTour, deleteStaff);
// tourRouter.get('/staff-roles', authTour, getRoles);
// tourRouter.post('/staff-roles', authTour, createRole);
// tourRouter.put('/staff-roles/:id', authTour, updateRole);
// tourRouter.delete('/staff-roles/:id', authTour, deleteRole);

// Staff Profile / Staff Roles — Tour Admin + andha tab kudutha staff
tourRouter.post('/staff/create', authTourOrStaff("/staff-profile"), staffPhotoUpload, createStaff);
// tourRouter.get('/staff/all', authTourStrict, getAllStaff);
tourRouter.get('/staff/all', authTour, getAllStaff);
tourRouter.get('/staff/:id/open-work', authTourOrStaff("/staff-profile"), getStaffOpenWork);
tourRouter.get('/staff/:id', authTourOrStaff("/staff-profile"), getStaffById);
tourRouter.put('/staff/:id/update', authTourOrStaff("/staff-profile"), staffPhotoUpload, updateStaff);
tourRouter.delete('/staff/:id/delete', authTourOrStaff("/staff-profile"), deleteStaff);
tourRouter.get('/staff-roles', authTour, getRoles); // list for all staff (role dropdown)
tourRouter.post('/staff-roles', authTourOrStaff("/staff-roles"), createRole);
tourRouter.put('/staff-roles/:id', authTourOrStaff("/staff-roles"), updateRole);
tourRouter.delete('/staff-roles/:id', authTourOrStaff("/staff-roles"), deleteRole);
tourRouter.get("/queries/sync", authTour, getAdminQuerySync);
tourRouter.get("/queries", authTour, getTourQueries);
tourRouter.get("/queries/edit-history/mine", authTour, getMyEditHistory);
// ← puthusu: tour admin raise (tourRoute.js top la: import { queryUpload } from "../middlewares/multer.js";)
// tourRouter.post("/queries", authTour, queryUpload, raiseTourQuery);
tourRouter.get("/queries/tnr-lookup/:tnr", authTour, lookupTicketTnr);
tourRouter.post("/queries", authTour, queryUpload, forceRaisedByStaff, forceRaisedToFromTnr, raiseTourQuery);// tourRouter.patch("/queries/:queryId", authTour, queryUpload, updateTourQuery); // ← puthusu
tourRouter.patch("/queries/:queryId", authTour, queryUpload, forceRaisedByStaff, forceRaisedToFromTnr, updateTourQuery);
tourRouter.delete("/queries/:queryId", authTour, deleteTourQuery); // ← puthusu
tourRouter.patch("/queries/:queryId/pickup", authTour, pickupQuery);
tourRouter.patch("/queries/:queryId/processing", authTour, processQuery);
tourRouter.patch("/queries/:queryId/close", authTour, closeQuery);
tourRouter.patch("/queries/:queryId/reject", authTour, rejectQuery);
tourRouter.patch("/queries/:queryId/reopen", authTour, reopenTourQuery);
tourRouter.patch("/queries/:queryId/delegate", authTour, delegateTourQuery);
tourRouter.put("/enquiry/:id/close", authTour, enquiryGate("close"), closeEnquiry);
tourRouter.put("/enquiry/:id/reopen", authTour, enquiryGate("reopen"), reopenEnquiry);
tourRouter.put("/enquiry/:id/cancel", authTour, enquiryGate("cancel"), cancelEnquiry);
tourRouter.put("/enquiry/:id/pickup", authTour, pickupEnquiryZone);
tourRouter.put("/enquiry/:id/zones", authTour, enquiryGate("edit"), updateEnquiryZones);
tourRouter.get("/gv-share/access", authTourOrAdminView, gvShareAccess);
tourRouter.put("/enquiry/:id/reopen-closed", authTour, enquiryGate("reopen"), reopenClosedEnquiry);
tourRouter.put("/enquiry/:id/forward", authTour, forwardEnquiry); // pending enquiry pick up
tourRouter.get("/queries/:queryId/replies", authTour, getAdminReplies);
tourRouter.post("/queries/:queryId/replies", authTour, queryUpload, addAdminReply);
tourRouter.patch("/queries/:queryId/replies/:replyId", authTour, queryUpload, editAdminReply);
tourRouter.delete("/queries/:queryId/replies/:replyId", authTour, deleteAdminReply);
tourRouter.patch("/queries/:queryId/replies/:replyId/react", authTour, reactAdminReply);


tourRouter.post("/ocr/aadhaar", authTour, aadhaarUpload, extractAadhaar);
tourRouter.post("/ocr/payment-screenshot", authTour, paymentScreenshotUpload, uploadPaymentScreenshot);
tourRouter.get("/bookings/admin-created", authTour, getAdminCreatedBookings);
tourRouter.post("/bookings", authTour, adminAddBooking);
tourRouter.post("/cancel-traveller", authTour, adminCancelTraveller);
tourRouter.post("/ocr/booking-notes", authTour, saveBookingNotes);
// tourRouter.post("/save-aadhaar-upload", saveAadhaarUpload);
tourRouter.post("/save-aadhaar-upload", stampStaffRaisedBy, saveAadhaarUpload);
tourRouter.get("/bookings", getAadhaarBookings);
tourRouter.get("/ocr/payment-records", authTour, getPaymentRecords);
tourRouter.post("/add-co-traveller", addCoTraveller);
tourRouter.post("/upload-group-payment", paymentScreenshotUpload, uploadGroupPayment);
tourRouter.post("/delete-group-payment", deleteGroupPayment);   // ← NEW
tourRouter.post("/link-tnr", linkGroupTnr);
tourRouter.post("/edit-traveller", editAadhaarTraveller);
tourRouter.post("/delete-traveller", deleteAadhaarTraveller);
tourRouter.post("/guest/link", linkGuestTnr);
tourRouter.post("/guest/unlink", unlinkGuestTnr);
tourRouter.get("/payment-tasks", authTour, getPaymentTasks);
tourRouter.post("/payment-tasks/mark-done", authTour, markPaymentTaskDone);// "User Bookings" tab — attach Aadhaar/payment proof to a real ONLINE
// booking the guest already made on the website themselves (found by tour
// + email), instead of the walk-in Save Booking flow above.
tourRouter.get("/user-bookings", authTour, searchUserBookings);
tourRouter.post("/user-bookings/upload-aadhaar", authTour, uploadUserTravellerAadhaar);
tourRouter.post("/user-bookings/upload-payment", authTour, paymentScreenshotUpload, uploadUserBookingPayment);
tourRouter.post("/bookings/export-active-travellers", authTour, exportActiveTravellersPdfData);






export default tourRouter;
