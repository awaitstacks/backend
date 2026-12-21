// controllers/tourImportController.js — Add Tour page: pazhaya tour details import
//   GET /api/touradmin/task-planner/tour-import/suggest?costingId=   → adhe variant la latest tour (trip code serial vechu)
//   GET /api/touradmin/task-planner/tour-import/search?q=            → "Choose another tour" list
//   GET /api/touradmin/task-planner/tour-import/trip-count?costingId= → Completed Trips Count (munnaadi tour count + 1)
//   GET /api/touradmin/task-planner/tour-import/:tourId?costingId=   → form ku data + images + matches (variant same ah)
import { importSourceFor, searchTours, importDataFor, tripCountFor } from "../utils/tourImport.js";

const oops = (res, error) => {
  console.error("[tourImport]", error);
  return res.json({ success: false, message: "Something went wrong. Please try again." });
};

export const suggestImportTour = async (req, res) => {
  try {
    return res.json({ success: true, data: await importSourceFor(req.query.costingId) });
  } catch (error) {
    return oops(res, error);
  }
};

export const searchImportTours = async (req, res) => {
  try {
    return res.json({ success: true, data: await searchTours(req.query.q) });
  } catch (error) {
    return oops(res, error);
  }
};

export const getTripCount = async (req, res) => {
  try {
    return res.json({ success: true, data: await tripCountFor(req.query.costingId) });
  } catch (error) {
    return oops(res, error);
  }
};

export const getImportTour = async (req, res) => {
  try {
    const out = await importDataFor(req.params.tourId, req.query.costingId);
    if (out.error) return res.json({ success: false, message: out.error });
    return res.json({ success: true, ...out });
  } catch (error) {
    return oops(res, error);
  }
};