import { Router } from "express";
import { getSharedConversationByToken, maskConversationDetailForPublic } from "../services/conversationService.js";

const router = Router();

router.get("/:token", (req, res, next) => {
  try {
    const conversation = maskConversationDetailForPublic(getSharedConversationByToken(req.params.token));
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

export default router;
