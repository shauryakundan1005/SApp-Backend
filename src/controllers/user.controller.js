import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { Like } from "../models/like.model.js";
import { Comment } from "../models/comment.model.js";
import { Playlist } from "../models/playlist.model.js";
import { WatchHistory } from "../models/watchHistory.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import {
  uploadOnCloudinary,
  deleteFromCloudinary,
  removeLocalFile,
} from "../utils/cloudinary.js";

const getCookieOptions = () => {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "none" : "lax",
  };
};

const generateAccessAndRefreshTokens = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const accessToken = user.generateAccessToken();
  const refreshToken = user.generateRefreshToken();

  user.refreshToken = refreshToken;
  await user.save({ validateBeforeSave: false });

  return { accessToken, refreshToken };
};

const getDefaultAvatar = (name = "U") => {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#7C3AED"/><stop offset="100%" stop-color="#C084FC"/></linearGradient></defs><rect width="128" height="128" rx="64" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#F5F3FA" font-family="Inter,Arial,sans-serif" font-size="48" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

// POST /register
const registerUser = asyncHandler(async (req, res) => {
  const { fullName, email, username, password } = req.body;

  const avatarLocalPath = req.files?.avatar?.[0]?.path;
  const coverImageLocalPath = req.files?.coverImage?.[0]?.path;

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim().toLowerCase();

  const existedUser = await User.findOne({
    $or: [{ email: normalizedEmail }, { username: normalizedUsername }],
  });

  if (existedUser) {
    removeLocalFile(avatarLocalPath);
    removeLocalFile(coverImageLocalPath);
    throw new ApiError(409, "User with email or username already exists");
  }

  let avatarUrl = "";
  if (avatarLocalPath) {
    const avatar = await uploadOnCloudinary(avatarLocalPath);
    if (avatar?.secure_url) {
      avatarUrl = avatar.secure_url;
    } else {
      console.warn("Avatar upload failed; falling back to default avatar.");
    }
  }
  if (!avatarUrl) {
    avatarUrl = getDefaultAvatar(fullName);
  }

  let coverImage = null;
  if (coverImageLocalPath) {
    coverImage = await uploadOnCloudinary(coverImageLocalPath);
    if (!coverImage?.secure_url) {
      console.warn("Cover image upload failed; continuing without cover image.");
    }
  }

  const user = await User.create({
    fullName: fullName.trim(),
    email: normalizedEmail,
    username: normalizedUsername,
    password,
    avatar: avatarUrl,
    coverImage: coverImage?.secure_url || "",
  });

  const createdUser = await User.findById(user._id);
  if (!createdUser) {
    throw new ApiError(500, "Error creating new user");
  }

  return res
    .status(201)
    .json(new ApiResponse(201, createdUser, "User registered successfully"));
});

// POST /login
const loginUser = asyncHandler(async (req, res) => {
  const { username, email, password } = req.body;

  if (!(username || email)) {
    throw new ApiError(400, "Username or email is required");
  }

  const query = [];
  if (email) query.push({ email: email.trim().toLowerCase() });
  if (username) query.push({ username: username.trim().toLowerCase() });

  const user = await User.findOne({ $or: query }).select("+password");
  if (!user) {
    throw new ApiError(404, "User does not exist");
  }

  const isPasswordValid = await user.isPasswordCorrect(password);
  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid user credentials");
  }

  const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(
    user._id
  );

  const loggedInUser = await User.findById(user._id);
  const cookieOptions = getCookieOptions();

  return res
    .status(200)
    .cookie("accessToken", accessToken, cookieOptions)
    .cookie("refreshToken", refreshToken, cookieOptions)
    .json(
      new ApiResponse(
        200,
        {
          user: loggedInUser,
          accessToken,
          refreshToken,
        },
        "User logged in successfully"
      )
    );
});

// POST /logout
const logoutUser = asyncHandler(async (req, res) => {
  await User.findByIdAndUpdate(
    req.user._id,
    { $unset: { refreshToken: 1 } },
    { new: true }
  );

  const cookieOptions = getCookieOptions();
  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, null, "User logged out successfully"));
});

// POST /refresh-token
const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingRefreshToken =
    req.cookies?.refreshToken || req.body?.refreshToken;

  if (!incomingRefreshToken) {
    throw new ApiError(401, "Unauthorized request: refresh token missing");
  }

  let decodedToken;
  try {
    decodedToken = jwt.verify(
      incomingRefreshToken,
      process.env.REFRESH_TOKEN_SECRET
    );
  } catch (error) {
    throw new ApiError(
      401,
      error.name === "TokenExpiredError"
        ? "Refresh token expired"
        : "Invalid refresh token"
    );
  }

  const user = await User.findById(decodedToken._id).select("+refreshToken");
  if (!user) {
    throw new ApiError(401, "Invalid refresh token");
  }

  // Detect token reuse / revocation and invalidate stored token
  if (incomingRefreshToken !== user.refreshToken) {
    user.refreshToken = undefined;
    await user.save({ validateBeforeSave: false });
    throw new ApiError(401, "Refresh token is expired or already used");
  }

  // Rotate both access and refresh tokens
  const { accessToken, refreshToken: newRefreshToken } =
    await generateAccessAndRefreshTokens(user._id);

  const cookieOptions = getCookieOptions();
  return res
    .status(200)
    .cookie("accessToken", accessToken, cookieOptions)
    .cookie("refreshToken", newRefreshToken, cookieOptions)
    .json(
      new ApiResponse(
        200,
        { accessToken, refreshToken: newRefreshToken },
        "Access token refreshed successfully"
      )
    );
});

// PATCH /change-password
const changeCurrentPassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select("+password");
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const isPasswordCorrect = await user.isPasswordCorrect(oldPassword);
  if (!isPasswordCorrect) {
    throw new ApiError(400, "Invalid current password");
  }

  user.password = newPassword;
  await user.save();

  return res
    .status(200)
    .json(new ApiResponse(200, null, "Password changed successfully"));
});

// GET /current-user
const getCurrentUser = asyncHandler(async (req, res) => {
  return res
    .status(200)
    .json(new ApiResponse(200, req.user, "Current user fetched successfully"));
});

// PATCH /update-account
const updateAccountDetails = asyncHandler(async (req, res) => {
  const { fullName, email } = req.body;

  const updates = {};
  if (fullName !== undefined) updates.fullName = fullName.trim();
  if (email !== undefined) {
    const normalizedEmail = email.trim().toLowerCase();
    const existingEmailUser = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: req.user._id },
    });
    if (existingEmailUser) {
      throw new ApiError(409, "Email is already in use");
    }
    updates.email = normalizedEmail;
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, "At least one field is required to update");
  }

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: updates },
    { new: true, runValidators: true }
  );

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Account details updated successfully"));
});

// PATCH /avatar
const updateUserAvatar = asyncHandler(async (req, res) => {
  const avatarLocalPath = req.file?.path;
  if (!avatarLocalPath) {
    throw new ApiError(400, "Avatar file is required");
  }

  const uploadedAvatar = await uploadOnCloudinary(avatarLocalPath);
  if (!uploadedAvatar?.secure_url) {
    throw new ApiError(500, "Failed to upload avatar");
  }

  const previousAvatar = req.user.avatar;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { avatar: uploadedAvatar.secure_url } },
    { new: true }
  );

  if (previousAvatar) {
    await deleteFromCloudinary(previousAvatar, "image");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Avatar updated successfully"));
});

// PATCH /cover-image
const updateUserCoverImage = asyncHandler(async (req, res) => {
  const coverImageLocalPath = req.file?.path;
  if (!coverImageLocalPath) {
    throw new ApiError(400, "Cover image file is required");
  }

  const uploadedCover = await uploadOnCloudinary(coverImageLocalPath);
  if (!uploadedCover?.secure_url) {
    throw new ApiError(500, "Failed to upload cover image");
  }

  const previousCover = req.user.coverImage;

  const user = await User.findByIdAndUpdate(
    req.user._id,
    { $set: { coverImage: uploadedCover.secure_url } },
    { new: true }
  );

  if (previousCover) {
    await deleteFromCloudinary(previousCover, "image");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Cover image updated successfully"));
});

// DELETE /delete-account
const deleteUserAccount = asyncHandler(async (req, res) => {
  const { password } = req.body;

  const user = await User.findById(req.user._id).select("+password");
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const isPasswordValid = await user.isPasswordCorrect(password);
  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid password");
  }

  // Clean up user's uploaded videos and media on Cloudinary
  const userVideos = await Video.find({ owner: user._id }).select(
    "videoFile thumbnail"
  );
  await Promise.all([
    ...userVideos.map((v) => deleteFromCloudinary(v.videoFile, "video")),
    ...userVideos.map((v) => deleteFromCloudinary(v.thumbnail, "image")),
    user.avatar ? deleteFromCloudinary(user.avatar, "image") : Promise.resolve(),
    user.coverImage
      ? deleteFromCloudinary(user.coverImage, "image")
      : Promise.resolve(),
  ]);

  const userVideoIds = userVideos.map((v) => v._id);

  await Promise.all([
    Video.deleteMany({ owner: user._id }),
    Subscription.deleteMany({
      $or: [{ subscriber: user._id }, { channel: user._id }],
    }),
    Like.deleteMany({
      $or: [{ likedBy: user._id }, { video: { $in: userVideoIds } }],
    }),
    Comment.deleteMany({
      $or: [{ owner: user._id }, { video: { $in: userVideoIds } }],
    }),
    Playlist.deleteMany({ owner: user._id }),
    WatchHistory.deleteMany({
      $or: [{ user: user._id }, { video: { $in: userVideoIds } }],
    }),
  ]);

  await User.findByIdAndDelete(user._id);

  const cookieOptions = getCookieOptions();
  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, null, "User account deleted successfully"));
});

// GET /channel/:username
const getUserChannelProfile = asyncHandler(async (req, res) => {
  const { username } = req.params;
  if (!username?.trim()) {
    throw new ApiError(400, "Username is required");
  }

  const channel = await User.aggregate([
    {
      $match: {
        username: username.trim().toLowerCase(),
      },
    },
    {
      $lookup: {
        from: "subscriptions",
        localField: "_id",
        foreignField: "channel",
        as: "subscribers",
      },
    },
    {
      $lookup: {
        from: "subscriptions",
        localField: "_id",
        foreignField: "subscriber",
        as: "subscribedTo",
      },
    },
    {
      $addFields: {
        subscribersCount: { $size: "$subscribers" },
        channelsSubscribedToCount: { $size: "$subscribedTo" },
        isSubscribed: {
          $cond: {
            if: {
              $and: [
                { $ne: [req.user?._id || null, null] },
                { $in: [req.user?._id, "$subscribers.subscriber"] },
              ],
            },
            then: true,
            else: false,
          },
        },
      },
    },
    {
      $project: {
        fullName: 1,
        username: 1,
        email: 1,
        avatar: 1,
        coverImage: 1,
        subscribersCount: 1,
        channelsSubscribedToCount: 1,
        isSubscribed: 1,
        createdAt: 1,
      },
    },
  ]);

  if (!channel.length) {
    throw new ApiError(404, "Channel does not exist");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, channel[0], "Channel profile fetched successfully")
    );
});

export {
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
};
