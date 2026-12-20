import { Router } from "express";
import { body } from "express-validator";
import {
  registerUser,
  loginUser,
  logoutUser,
  refreshAccessToken,
  changeCurrentPassword,
  getCurrentUser,
  updateAccountDetails,
  updateUserAvatar,
  updateUserCoverImage,
  deleteUserAccount,
  getUserChannelProfile,
} from "../controllers/user.controller.js";
import { uploader } from "../middlewares/multer.middleware.js";
import { verifyJWT, optionalVerifyJWT } from "../middlewares/auth.middleware.js";
import { validateRequest } from "../middlewares/validate.middleware.js";
import { authRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

router.route("/register").post(
  authRateLimiter,
  uploader.fields([
    { name: "avatar", maxCount: 1 },
    { name: "coverImage", maxCount: 1 },
  ]),
  [
    body("fullName")
      .trim()
      .notEmpty()
      .withMessage("Full name is required")
      .isLength({ min: 2, max: 60 })
      .withMessage("Full name must be between 2 and 60 characters"),
    body("username")
      .trim()
      .notEmpty()
      .withMessage("Username is required")
      .isLength({ min: 3, max: 30 })
      .withMessage("Username must be between 3 and 30 characters")
      .matches(/^[a-zA-Z0-9_]+$/)
      .withMessage("Username can only contain letters, numbers, and underscores"),
    body("email")
      .trim()
      .notEmpty()
      .withMessage("Email is required")
      .isEmail()
      .withMessage("Invalid email address"),
    body("password")
      .notEmpty()
      .withMessage("Password is required")
      .isLength({ min: 6 })
      .withMessage("Password must be at least 6 characters"),
  ],
  validateRequest,
  registerUser
);

router.route("/login").post(
  authRateLimiter,
  [
    body("password").notEmpty().withMessage("Password is required"),
    body().custom((value) => {
      if (!value.email && !value.username) {
        throw new Error("Email or username is required");
      }
      return true;
    }),
  ],
  validateRequest,
  loginUser
);

router.route("/refresh-token").post(authRateLimiter, refreshAccessToken);

// Protected routes
router.route("/logout").post(verifyJWT, logoutUser);

router.route("/change-password").patch(
  verifyJWT,
  [
    body("oldPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword")
      .notEmpty()
      .withMessage("New password is required")
      .isLength({ min: 6 })
      .withMessage("New password must be at least 6 characters"),
  ],
  validateRequest,
  changeCurrentPassword
);

router.route("/current-user").get(verifyJWT, getCurrentUser);

router.route("/update-account").patch(
  verifyJWT,
  [
    body("fullName")
      .optional()
      .trim()
      .isLength({ min: 2, max: 60 })
      .withMessage("Full name must be between 2 and 60 characters"),
    body("email").optional().trim().isEmail().withMessage("Invalid email address"),
  ],
  validateRequest,
  updateAccountDetails
);

router
  .route("/avatar")
  .patch(verifyJWT, uploader.single("avatar"), updateUserAvatar);

router
  .route("/cover-image")
  .patch(verifyJWT, uploader.single("coverImage"), updateUserCoverImage);

router.route("/delete-account").delete(
  verifyJWT,
  [body("password").notEmpty().withMessage("Password is required")],
  validateRequest,
  deleteUserAccount
);

router
  .route("/channel/:username")
  .get(optionalVerifyJWT, getUserChannelProfile);

export default router;
