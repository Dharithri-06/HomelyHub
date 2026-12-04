import express from "express";
import { createTripPlan, getAiStatus } from "../controllers/aiController.js";

const tripRouter = express.Router();

tripRouter.get("/status", getAiStatus);
tripRouter.post("/", createTripPlan);

export { tripRouter };
export default tripRouter;
