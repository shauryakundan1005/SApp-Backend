import { WatchHistory } from "../models/watchHistory.model.js";
import { Video } from "../models/video.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

// POST /api/v1/history/:videoId
const addToWatchHistory = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const video = await Video.findById(videoId).select("owner isPublished");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (!video.isPublished && !video.owner.equals(req.user._id)) {
    throw new ApiError(403, "Cannot add a private video to watch history");
  }

  const entry = await WatchHistory.findOneAndUpdate(
    { user: req.user._id, video: videoId },
    { $set: { watchedAt: new Date() } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  return res
    .status(200)
    .json(new ApiResponse(200, entry, "Watch history updated successfully"));
});

// GET /api/v1/history
const getWatchHistory = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 20,
  });

  const pipeline = [
    { $match: { user: req.user._id } },
    { $sort: { watchedAt: -1 } },
    {
      $lookup: {
        from: "videos",
        localField: "video",
        foreignField: "_id",
        as: "video",
        pipeline: [
          {
            $match: {
              $or: [{ isPublished: true }, { owner: req.user._id }],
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
        ],
      },
    },
    { $unwind: "$video" },
    {
      $project: {
        _id: "$video._id",
        historyId: "$_id",
        watchedAt: 1,
        videoFile: "$video.videoFile",
        thumbnail: "$video.thumbnail",
        title: "$video.title",
        description: "$video.description",
        duration: "$video.duration",
        views: "$video.views",
        isPublished: "$video.isPublished",
        owner: "$video.owner",
        createdAt: "$video.createdAt",
      },
    },
  ];

  const [history, countResult] = await Promise.all([
    WatchHistory.aggregate([...pipeline, { $skip: skip }, { $limit: limit }]),
    WatchHistory.aggregate([...pipeline, { $count: "totalDocs" }]),
  ]);

  const totalDocs = countResult[0]?.totalDocs || 0;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        history,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Watch history fetched successfully"
    )
  );
});

// DELETE /api/v1/history/:videoId
const removeFromWatchHistory = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const deleted = await WatchHistory.findOneAndDelete({
    user: req.user._id,
    video: videoId,
  });

  if (!deleted) {
    throw new ApiError(404, "Watch history entry not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, null, "Video removed from watch history successfully")
    );
});

// DELETE /api/v1/history
const clearWatchHistory = asyncHandler(async (req, res) => {
  const result = await WatchHistory.deleteMany({ user: req.user._id });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { deletedCount: result.deletedCount },
        "Watch history cleared successfully"
      )
    );
});

export {
  addToWatchHistory,
  getWatchHistory,
  removeFromWatchHistory,
  clearWatchHistory,
};
