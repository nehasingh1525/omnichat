import { Router } from "express";
import multer from "multer";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";
import { readAttachmentFile, saveUploadedAttachment } from "../services/attachmentService.js";

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadSizeBytes, files: 1 },
});

router.post("/", upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new HttpError(400, "NO_FILE", "Please attach a file.");
    }
    const conversationId = typeof req.body?.conversationId === "string" ? req.body.conversationId : null;
    const attachment = await saveUploadedAttachment(req.user!.id, req.file, conversationId);
    res.status(201).json({ attachment });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/file", (req, res, next) => {
  try {
    const file = readAttachmentFile(req.user!.id, req.params.id);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${file.fileName.replace(/"/g, "")}"`);
    res.sendFile(file.filePath);
  } catch (err) {
    next(err);
  }
});

export default router;
