import { Router } from "express";
import {
  likeVideo,
  unlikeVideo,
  likeComment,
  unlikeComment,
  getLikedVideos,
  checkLikeStatus,
} from "../controllers/like.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/videos").get(getLikedVideos);
router.route("/status").get(checkLikeStatus);
router.route("/video/:videoId").post(likeVideo).delete(unlikeVideo);
router.route("/comment/:commentId").post(likeComment).delete(unlikeComment);

export default router;
