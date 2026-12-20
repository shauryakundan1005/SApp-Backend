import { Comment } from "../models/comment.model.js";
import { Video } from "../models/video.model.js";
import { Like } from "../models/like.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

// GET /api/v1/comments/:videoId
const getVideoComments = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");
  const { page, limit } = parsePagination(req.query, { defaultLimit: 10 });
  const { sortBy = "createdAt", sortType = "desc" } = req.query;

  const video = await Video.findById(videoId).select("owner isPublished");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (
    !video.isPublished &&
    (!req.user || !req.user._id.equals(video.owner))
  ) {
    throw new ApiError(403, "Cannot view comments on a private video");
  }

  const currentUserId = req.user?._id || null;
  const sortOrder = sortType === "asc" ? 1 : -1;
  const sortStage =
    sortBy === "likesCount"
      ? { likesCount: sortOrder, createdAt: -1 }
      : { createdAt: sortOrder };

  const aggregate = Comment.aggregate([
    { $match: { video: videoId } },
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
      $lookup: {
        from: "likes",
        localField: "_id",
        foreignField: "comment",
        as: "likes",
      },
    },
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
      },
    },
    { $project: { likes: 0 } },
    { $sort: sortStage },
  ]);

  const result = await Comment.aggregatePaginate(aggregate, { page, limit });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        comments: result.docs,
        pagination: {
          totalDocs: result.totalDocs,
          limit: result.limit,
          totalPages: result.totalPages,
          page: result.page,
          hasPrevPage: result.hasPrevPage,
          hasNextPage: result.hasNextPage,
        },
      },
      "Comments fetched successfully"
    )
  );
});

// POST /api/v1/comments/:videoId
const addComment = asyncHandler(async (req, res) => {
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");
  const { content } = req.body;

  const video = await Video.findById(videoId).select("owner isPublished");
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (!video.isPublished && !video.owner.equals(req.user._id)) {
    throw new ApiError(403, "Cannot comment on a private video");
  }

  const comment = await Comment.create({
    content: content.trim(),
    video: videoId,
    owner: req.user._id,
  });

  const populatedComment = await Comment.findById(comment._id).populate(
    "owner",
    "username fullName avatar"
  );

  return res
    .status(201)
    .json(new ApiResponse(201, populatedComment, "Comment added successfully"));
});

// PATCH /api/v1/comments/c/:commentId
const updateComment = asyncHandler(async (req, res) => {
  const commentId = ensureValidObjectId(req.params.commentId, "comment ID");
  const { content } = req.body;

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }

  if (!comment.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to update this comment");
  }

  comment.content = content.trim();
  await comment.save();

  return res
    .status(200)
    .json(new ApiResponse(200, comment, "Comment updated successfully"));
});

// DELETE /api/v1/comments/c/:commentId
const deleteComment = asyncHandler(async (req, res) => {
  const commentId = ensureValidObjectId(req.params.commentId, "comment ID");

  const comment = await Comment.findById(commentId);
  if (!comment) {
    throw new ApiError(404, "Comment not found");
  }

  if (!comment.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to delete this comment");
  }

  await Promise.all([
    Like.deleteMany({ comment: commentId }),
    Comment.findByIdAndDelete(commentId),
  ]);

  return res
    .status(200)
    .json(new ApiResponse(200, null, "Comment deleted successfully"));
});

export { getVideoComments, addComment, updateComment, deleteComment };
