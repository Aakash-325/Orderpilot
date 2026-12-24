import express from "express";
import { healthCheck } from "../middleware/health.controller.js";
import authRouter from "../modules/auth/auth.routes.js";
import tenantRouter from "../modules/tenants/tenants.routes.js";

const router = express.Router();

router.get("/health", healthCheck);

// Feature routes
router.use("/auth", authRouter);
router.use("/tenant", tenantRouter);

export default router;
