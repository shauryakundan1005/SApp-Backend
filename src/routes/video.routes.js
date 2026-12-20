import { Router } from "express";
import { body } from "express-validator";
import {
  getAllVideos,
  getVideosByUser,
  publishAVideo,
  getVideoById,
  incrementVideoViews,
  updateVideo,
  deleteVideo,
  togglePublishStatus,
  getTrendingVideos,
} from "../controllers/video.controller.js";
import { verifyJWT, optionalVerifyJWT } from "../middlewares/auth.middleware.js";
import { uploader } from "../middlewares/multer.middleware.js";
import { validateRequest } from "../middlewares/validate.middleware.js";

const router = Router();

router
  .route("/")
  .get(optionalVerifyJWT, getAllVideos)
  .post(
    verifyJWT,
    uploader.fields([
      { name: "videoFile", maxCount: 1 },
      { name: "thumbnail", maxCount: 1 },
    ]),
    [
      body("title")
        .trim()
        .notEmpty()
        .withMessage("Video title is required")
        .isLength({ max: 150 })
        .withMessage("Title must be at most 150 characters"),
      body("description")
        .trim()
        .notEmpty()
        .withMessage("Video description is required")
        .isLength({ max: 5000 })
        .withMessage("Description must be at most 5000 characters"),
    ],
    validateRequest,
    publishAVideo
  );

router.route("/trending").get(optionalVerifyJWT, getTrendingVideos);
router.route("/user/:userId").get(optionalVerifyJWT, getVideosByUser);

router
  .route("/:videoId")
  .get(optionalVerifyJWT, getVideoById)
  .patch(
    verifyJWT,
    uploader.single("thumbnail"),
    [
      body("title")
        .optional()
        .trim()
        .notEmpty()
        .withMessage("Title cannot be empty")
        .isLength({ max: 150 })
        .withMessage("Title must be at most 150 characters"),
      body("description")
        .optional()
        .trim()
        .notEmpty()
        .withMessage("Description cannot be empty")
        .isLength({ max: 5000 })
        .withMessage("Description must be at most 5000 characters"),
    ],
    validateRequest,
    updateVideo
  )
  .delete(verifyJWT, deleteVideo);

router.route("/:videoId/views").patch(optionalVerifyJWT, incrementVideoViews);

router
  .route("/:videoId/toggle-publish")
  .patch(verifyJWT, togglePublishStatus);

export default router;
