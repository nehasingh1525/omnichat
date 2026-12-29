import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { getUsageSummary } from "../services/usageService.js";

const router = Router();
router.use(requireAdmin);

router.get("/", (req, res) => {
  const days = req.query.days ? Number(req.query.days) : 30;
  const summary = getUsageSummary(Number.isFinite(days) ? days : 30);
  res.json({ summary });
});

export default router;
