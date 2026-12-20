import { Router } from "express";
import { body } from "express-validator";
import {
  createPlaylist,
  getUserPlaylists,
  getPlaylistById,
  getPlaylistVideos,
  updatePlaylist,
  deletePlaylist,
  addVideoToPlaylist,
  removeVideoFromPlaylist,
} from "../controllers/playlist.controller.js";
import { verifyJWT, optionalVerifyJWT } from "../middlewares/auth.middleware.js";
import { validateRequest } from "../middlewares/validate.middleware.js";

const router = Router();

router.route("/").post(
  verifyJWT,
  [
    body("name")
      .trim()
      .notEmpty()
      .withMessage("Playlist name is required")
      .isLength({ max: 100 })
      .withMessage("Playlist name must be at most 100 characters"),
    body("description")
      .optional()
      .trim()
      .isLength({ max: 1000 })
      .withMessage("Description must be at most 1000 characters"),
  ],
  validateRequest,
  createPlaylist
);

router.route("/user/:userId").get(optionalVerifyJWT, getUserPlaylists);

router
  .route("/:playlistId")
  .get(optionalVerifyJWT, getPlaylistById)
  .patch(
    verifyJWT,
    [
      body("name")
        .optional()
        .trim()
        .notEmpty()
        .withMessage("Playlist name cannot be empty")
        .isLength({ max: 100 })
        .withMessage("Playlist name must be at most 100 characters"),
      body("description")
        .optional()
        .trim()
        .isLength({ max: 1000 })
        .withMessage("Description must be at most 1000 characters"),
    ],
    validateRequest,
    updatePlaylist
  )
  .delete(verifyJWT, deletePlaylist);

router.route("/:playlistId/videos").get(optionalVerifyJWT, getPlaylistVideos);

router
  .route("/:playlistId/videos/:videoId")
  .post(verifyJWT, addVideoToPlaylist)
  .delete(verifyJWT, removeVideoFromPlaylist);

export default router;
