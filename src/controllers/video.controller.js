import { Video } from "../models/video.model.js";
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
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

const ALLOWED_SORT_FIELDS = new Set(["createdAt", "views", "duration", "title"]);

// GET /api/v1/videos
const getAllVideos = asyncHandler(async (req, res) => {
  const { page, limit } = parsePagination(req.query, { defaultLimit: 10 });
  const { query, sortBy = "createdAt", sortType = "desc" } = req.query;
  const userId = req.params?.userId || req.query.userId;

  const matchStage = {};

  if (userId) {
    const ownerObjectId = ensureValidObjectId(userId, "user ID");
    matchStage.owner = ownerObjectId;
    if (!req.user || !req.user._id.equals(ownerObjectId)) {
      matchStage.isPublished = true;
    }
  } else {
    matchStage.isPublished = true;
  }

  if (query && query.trim()) {
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    matchStage.$or = [
      { title: { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ];
  }

  const sortField = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : "createdAt";
  const sortOrder = sortType === "asc" ? 1 : -1;

  const aggregate = Video.aggregate([
    { $match: matchStage },
    { $sort: { [sortField]: sortOrder } },
    {
      $lookup: {
        from: "users",
        localField: "owner",
        foreignField: "_id",
        as: "owner",
        pipeline: [
          {
            $project: {
              username: 1,
              fullName: 1,
              avatar: 1,
            },
          },
        ],
      },
    },
    { $unwind: "$owner" },
  ]);

  const result = await Video.aggregatePaginate(aggregate, { page, limit });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos: result.docs,
        pagination: {
          totalDocs: result.totalDocs,
          limit: result.limit,
          totalPages: result.totalPages,
          page: result.page,
          hasPrevPage: result.hasPrevPage,
          hasNextPage: result.hasNextPage,
        },
      },
      "Videos fetched successfully"
    )
  );
});

// GET /api/v1/videos/user/:userId
const getVideosByUser = asyncHandler(async (req, res) => {
  return getAllVideos(req, res);
});

// POST /api/v1/videos
const publishAVideo = asyncHandler(async (req, res) => {
  const { title, description, isPublished } = req.body;

  const videoLocalPath = req.files?.videoFile?.[0]?.path;
  const thumbnailLocalPath = req.files?.thumbnail?.[0]?.path;

  if (!videoLocalPath || !thumbnailLocalPath) {
    removeLocalFile(videoLocalPath);
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(400, "Both video file and thumbnail are required");
  }

  const videoUpload = await uploadOnCloudinary(videoLocalPath, {
    resource_type: "video",
  });
  if (!videoUpload?.secure_url) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(500, "Failed to upload video file");
  }

  const thumbnailUpload = await uploadOnCloudinary(thumbnailLocalPath, {
    resource_type: "image",
  });
  if (!thumbnailUpload?.secure_url) {
    await deleteFromCloudinary(videoUpload.secure_url, "video");
    throw new ApiError(500, "Failed to upload thumbnail image");
  }

  const publishedFlag =
    isPublished === undefined
      ? true
      : isPublished === true || isPublished === "true";

  const video = await Video.create({
    videoFile: videoUpload.secure_url,
    thumbnail: thumbnailUpload.secure_url,
    title: title.trim(),
    description: description.trim(),
    duration: Number(videoUpload.duration) || 0,
    isPublished: publishedFlag,
    owner: req.user._id,
  });

  return res
    .status(201)
    .json(new ApiResponse(201, video, "Video published successfully"));
});

// GET /api/v1/videos/:videoId
const getVideoById = asyncHandler(async (req, res) => {
  const videoObjectId = ensureValidObjectId(req.params.videoId, "video ID");
  const currentUserId = req.user?._id || null;

  const videos = await Video.aggregate([
    { $match: { _id: videoObjectId } },
    {
      $lookup: {
        from: "likes",
        localField: "_id",
        foreignField: "video",
        as: "likes",
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "owner",
        foreignField: "_id",
        as: "ownerDetails",
        pipeline: [
          {
            $lookup: {
              from: "subscriptions",
              localField: "_id",
              foreignField: "channel",
              as: "subscribers",
            },
          },
          {
            $addFields: {
              subscribersCount: { $size: "$subscribers" },
              isSubscribed: {
                $cond: {
                  if: {
                    $and: [
                      { $ne: [currentUserId, null] },
                      { $in: [currentUserId, "$subscribers.subscriber"] },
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
              username: 1,
              fullName: 1,
              avatar: 1,
              subscribersCount: 1,
              isSubscribed: 1,
            },
          },
        ],
      },
    },
    { $unwind: "$ownerDetails" },
    {
      $addFields: {
        likesCount: { $size: "$likes" },
        isLiked: {
          $cond: {
            if: {
              $and: [
                { $ne: [currentUserId, null] },
                { $in: [currentUserId, "$likes.likedBy"] },
              ],
            },
            then: true,
            else: false,
          },
        },
        owner: "$ownerDetails",
      },
    },
    {
      $project: {
        likes: 0,
        ownerDetails: 0,
      },
    },
  ]);

  if (!videos.length) {
    throw new ApiError(404, "Video not found");
  }

  const video = videos[0];
  if (
    !video.isPublished &&
    (!currentUserId || !currentUserId.equals(video.owner._id))
  ) {
    throw new ApiError(403, "This video is private");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, video, "Video fetched successfully"));
});

// PATCH /api/v1/videos/:videoId/views
const incrementVideoViews = asyncHandler(async (req, res) => {
  const videoObjectId = ensureValidObjectId(req.params.videoId, "video ID");

  const video = await Video.findById(videoObjectId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  if (
    !video.isPublished &&
    (!req.user || !req.user._id.equals(video.owner))
  ) {
    throw new ApiError(403, "Cannot increment views for a private video");
  }

  const updated = await Video.findByIdAndUpdate(
    videoObjectId,
    { $inc: { views: 1 } },
    { new: true }
  ).select("_id views");

  return res
    .status(200)
    .json(new ApiResponse(200, updated, "Video view incremented"));
});

// PATCH /api/v1/videos/:videoId
const updateVideo = asyncHandler(async (req, res) => {
  const videoObjectId = ensureValidObjectId(req.params.videoId, "video ID");
  const { title, description } = req.body;
  const thumbnailLocalPath = req.file?.path;

  const video = await Video.findById(videoObjectId);
  if (!video) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(404, "Video not found");
  }

  if (!video.owner.equals(req.user._id)) {
    removeLocalFile(thumbnailLocalPath);
    throw new ApiError(403, "You are not authorized to update this video");
  }

  const updates = {};
  if (title !== undefined) updates.title = title.trim();
  if (description !== undefined) updates.description = description.trim();

  let previousThumbnail = null;
  if (thumbnailLocalPath) {
    const uploadedThumbnail = await uploadOnCloudinary(thumbnailLocalPath, {
      resource_type: "image",
    });
    if (!uploadedThumbnail?.secure_url) {
      throw new ApiError(500, "Failed to upload new thumbnail");
    }
    previousThumbnail = video.thumbnail;
    updates.thumbnail = uploadedThumbnail.secure_url;
  }

  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, "At least one field or thumbnail is required");
  }

  const updatedVideo = await Video.findByIdAndUpdate(
    videoObjectId,
    { $set: updates },
    { new: true, runValidators: true }
  );

  if (previousThumbnail) {
    await deleteFromCloudinary(previousThumbnail, "image");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, updatedVideo, "Video updated successfully"));
});

// DELETE /api/v1/videos/:videoId
const deleteVideo = asyncHandler(async (req, res) => {
  const videoObjectId = ensureValidObjectId(req.params.videoId, "video ID");

  const video = await Video.findById(videoObjectId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  if (!video.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to delete this video");
  }

  await Promise.all([
    deleteFromCloudinary(video.videoFile, "video"),
    deleteFromCloudinary(video.thumbnail, "image"),
    Like.deleteMany({ video: videoObjectId }),
    Comment.deleteMany({ video: videoObjectId }),
    WatchHistory.deleteMany({ video: videoObjectId }),
    Playlist.updateMany(
      { videos: videoObjectId },
      { $pull: { videos: videoObjectId } }
    ),
  ]);

  await Video.findByIdAndDelete(videoObjectId);

  return res
    .status(200)
    .json(new ApiResponse(200, null, "Video deleted successfully"));
});

// PATCH /api/v1/videos/:videoId/toggle-publish
const togglePublishStatus = asyncHandler(async (req, res) => {
  const videoObjectId = ensureValidObjectId(req.params.videoId, "video ID");

  const video = await Video.findById(videoObjectId);
  if (!video) {
    throw new ApiError(404, "Video not found");
  }

  if (!video.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to modify this video");
  }

  video.isPublished = !video.isPublished;
  await video.save();

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        video,
        `Video ${video.isPublished ? "published" : "unpublished"} successfully`
      )
    );
});

// GET /api/v1/videos/trending
// Explainable time-decay score: (views + likes*3 + comments*2) / (ageHours + 2)^1.5
const getTrendingVideos = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 10,
  });

  const matchStage = { isPublished: true };
  if (req.query.days) {
    const days = Math.max(1, parseInt(req.query.days, 10) || 7);
    matchStage.createdAt = {
      $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000),
    };
  }

  const [videos, totalDocs] = await Promise.all([
    Video.aggregate([
      { $match: matchStage },
      {
        $lookup: {
          from: "likes",
          localField: "_id",
          foreignField: "video",
          as: "likes",
        },
      },
      {
        $lookup: {
          from: "comments",
          localField: "_id",
          foreignField: "video",
          as: "comments",
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "owner",
          foreignField: "_id",
          as: "owner",
          pipeline: [
            {
              $project: {
                username: 1,
                fullName: 1,
                avatar: 1,
              },
            },
          ],
        },
      },
      { $unwind: "$owner" },
      {
        $addFields: {
          likesCount: { $size: "$likes" },
          commentsCount: { $size: "$comments" },
          ageHours: {
            $divide: [{ $subtract: ["$$NOW", "$createdAt"] }, 3600000],
          },
        },
      },
      {
        $addFields: {
          trendingScore: {
            $divide: [
              {
                $add: [
                  "$views",
                  { $multiply: ["$likesCount", 3] },
                  { $multiply: ["$commentsCount", 2] },
                ],
              },
              { $pow: [{ $add: ["$ageHours", 2] }, 1.5] },
            ],
          },
        },
      },
      { $sort: { trendingScore: -1, views: -1, createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: { likes: 0, comments: 0, ageHours: 0 } },
    ]),
    Video.countDocuments(matchStage),
  ]);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Trending videos fetched successfully"
    )
  );
});

export {
  getAllVideos,
  getVideosByUser,
  publishAVideo,
  getVideoById,
  incrementVideoViews,
  updateVideo,
  deleteVideo,
  togglePublishStatus,
  getTrendingVideos,
};
