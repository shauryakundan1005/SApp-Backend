import { Video } from "../models/video.model.js";
import { Subscription } from "../models/subscription.model.js";
import { WatchHistory } from "../models/watchHistory.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { parsePagination } from "../utils/helpers.js";

// GET /api/v1/dashboard/stats
const getChannelStats = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const [videoStatsAgg, totalSubscribers, watchHistoryStatsAgg] =
    await Promise.all([
      Video.aggregate([
        { $match: { owner: userId } },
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
          $group: {
            _id: null,
            totalVideos: { $sum: 1 },
            publishedVideos: {
              $sum: { $cond: ["$isPublished", 1, 0] },
            },
            totalViews: { $sum: "$views" },
            totalLikes: { $sum: { $size: "$likes" } },
            totalComments: { $sum: { $size: "$comments" } },
          },
        },
      ]),
      Subscription.countDocuments({ channel: userId }),
      WatchHistory.aggregate([
        { $match: { user: userId } },
        {
          $lookup: {
            from: "videos",
            localField: "video",
            foreignField: "_id",
            as: "video",
            pipeline: [{ $project: { duration: 1 } }],
          },
        },
        { $unwind: { path: "$video", preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: null,
            totalVideosWatched: { $sum: 1 },
            totalWatchedDuration: { $sum: { $ifNull: ["$video.duration", 0] } },
            lastWatchedAt: { $max: "$watchedAt" },
          },
        },
      ]),
    ]);

  const videoStats = videoStatsAgg[0] || {
    totalVideos: 0,
    publishedVideos: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
  };

  const watchHistoryStats = watchHistoryStatsAgg[0] || {
    totalVideosWatched: 0,
    totalWatchedDuration: 0,
    lastWatchedAt: null,
  };

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        channelStats: {
          totalVideos: videoStats.totalVideos,
          publishedVideos: videoStats.publishedVideos,
          totalViews: videoStats.totalViews,
          totalLikes: videoStats.totalLikes,
          totalComments: videoStats.totalComments,
          totalSubscribers,
        },
        watchHistoryStats: {
          totalVideosWatched: watchHistoryStats.totalVideosWatched,
          totalWatchedDuration: watchHistoryStats.totalWatchedDuration,
          lastWatchedAt: watchHistoryStats.lastWatchedAt,
        },
      },
      "Channel statistics fetched successfully"
    )
  );
});

// GET /api/v1/dashboard/videos
const getChannelVideos = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 10,
  });

  const [videos, totalDocs] = await Promise.all([
    Video.aggregate([
      { $match: { owner: req.user._id } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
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
        $addFields: {
          likesCount: { $size: "$likes" },
          commentsCount: { $size: "$comments" },
        },
      },
      { $project: { likes: 0, comments: 0 } },
    ]),
    Video.countDocuments({ owner: req.user._id }),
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
      "Channel videos fetched successfully"
    )
  );
});

export { getChannelStats, getChannelVideos };
