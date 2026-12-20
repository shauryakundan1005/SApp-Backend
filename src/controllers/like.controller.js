import { Like } from "../models/like.model.js";
import { Video } from "../models/video.model.js";
import { Comment } from "../models/comment.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

// POST /api/v1/likes/video/:videoId
const likeVideo = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const video = await Video.findById(videoId).select("owner isPublished");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (!video.isPublished && !video.owner.equals(req.user._id)) {
    throw new ApiError(403, "Cannot like a private video");
  }

  const existing = await Like.findOne({
    video: videoId,
    likedBy: req.user._id,
  });
  if (existing) {
    throw new ApiError(409, "Video already liked");
  }

  const like = await Like.create({
    video: videoId,
    likedBy: req.user._id,
  });

  return res
    .status(201)
    .json(new ApiResponse(201, { liked: true, like }, "Video liked successfully"));
});

// DELETE /api/v1/likes/video/:videoId
const unlikeVideo = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const deleted = await Like.findOneAndDelete({
    video: videoId,
    likedBy: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, "Like not found for this video");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, { liked: false }, "Video unliked successfully"));
});

// POST /api/v1/likes/comment/:commentId
const likeComment = asyncHandler(async (req, res) => {
  const commentId = ensureValidObjectId(req.params.commentId, "comment ID");

  const commentExists = await Comment.exists({ _id: commentId });
  if (!commentExists) {
    throw new ApiError(404, "Comment not found");
  }

  const existing = await Like.findOne({
    comment: commentId,
    likedBy: req.user._id,
  });
  if (existing) {
    throw new ApiError(409, "Comment already liked");
  }

  const like = await Like.create({
    comment: commentId,
    likedBy: req.user._id,
  });

  return res
    .status(201)
    .json(
      new ApiResponse(201, { liked: true, like }, "Comment liked successfully")
    );
});

// DELETE /api/v1/likes/comment/:commentId
const unlikeComment = asyncHandler(async (req, res) => {
  const commentId = ensureValidObjectId(req.params.commentId, "comment ID");

  const deleted = await Like.findOneAndDelete({
    comment: commentId,
    likedBy: req.user._id,
  });

  if (!deleted) {
    throw new ApiError(404, "Like not found for this comment");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(200, { liked: false }, "Comment unliked successfully")
    );
});

// GET /api/v1/likes/videos
const getLikedVideos = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 10,
  });

  const pipeline = [
    {
      $match: {
        likedBy: req.user._id,
        video: { $ne: null },
      },
    },
    { $sort: { createdAt: -1 } },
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
        videoFile: "$video.videoFile",
        thumbnail: "$video.thumbnail",
        title: "$video.title",
        description: "$video.description",
        duration: "$video.duration",
        views: "$video.views",
        isPublished: "$video.isPublished",
        owner: "$video.owner",
        createdAt: "$video.createdAt",
        likedAt: "$createdAt",
      },
    },
  ];

  const [likedVideos, countResult] = await Promise.all([
    Like.aggregate([...pipeline, { $skip: skip }, { $limit: limit }]),
    Like.aggregate([...pipeline, { $count: "totalDocs" }]),
  ]);

  const totalDocs = countResult[0]?.totalDocs || 0;

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos: likedVideos,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Liked videos fetched successfully"
    )
  );
});

// GET /api/v1/likes/status?videoId=... OR ?commentId=...
const checkLikeStatus = asyncHandler(async (req, res) => {
  const { videoId, commentId } = req.query;

  if (!videoId && !commentId) {
    throw new ApiError(400, "videoId or commentId query parameter is required");
  }

  const filter = { likedBy: req.user._id };
  if (videoId) {
    filter.video = ensureValidObjectId(videoId, "video ID");
  } else {
    filter.comment = ensureValidObjectId(commentId, "comment ID");
  }

  const exists = await Like.exists(filter);

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { liked: Boolean(exists) },
        "Like status fetched successfully"
      )
    );
});

export {
  likeVideo,
  unlikeVideo,
  likeComment,
  unlikeComment,
  getLikedVideos,
  checkLikeStatus,
};
