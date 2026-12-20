import { Router } from "express";
import { body } from "express-validator";
import {
  getVideoComments,
  addComment,
  updateComment,
  deleteComment,
} from "../controllers/comment.controller.js";
import { verifyJWT, optionalVerifyJWT } from "../middlewares/auth.middleware.js";
import { validateRequest } from "../middlewares/validate.middleware.js";

const router = Router();

const commentBodyRules = [
  body("content")
    .trim()
    .notEmpty()
    .withMessage("Comment content is required")
    .isLength({ max: 2000 })
    .withMessage("Comment must be at most 2000 characters"),
];

router
  .route("/:videoId")
  .get(optionalVerifyJWT, getVideoComments)
  .post(verifyJWT, commentBodyRules, validateRequest, addComment);

router
  .route("/c/:commentId")
  .patch(verifyJWT, commentBodyRules, validateRequest, updateComment)
  .delete(verifyJWT, deleteComment);

export default router;
