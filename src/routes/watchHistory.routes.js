import { Router } from "express";
import {
  addToWatchHistory,
  getWatchHistory,
  removeFromWatchHistory,
  clearWatchHistory,
} from "../controllers/watchHistory.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/").get(getWatchHistory).delete(clearWatchHistory);
router
  .route("/:videoId")
  .post(addToWatchHistory)
  .delete(removeFromWatchHistory);

export default router;
