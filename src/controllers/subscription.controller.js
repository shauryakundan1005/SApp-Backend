import { Subscription } from "../models/subscription.model.js";
import { User } from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

// POST /api/v1/subscriptions/c/:channelId
const subscribeToChannel = asyncHandler(async (req, res) => {
  const channelId = ensureValidObjectId(req.params.channelId, "channel ID");

  if (channelId.equals(req.user._id)) {
    throw new ApiError(400, "You cannot subscribe to your own channel");
  }

  const channelExists = await User.exists({ _id: channelId });
  if (!channelExists) {
    throw new ApiError(404, "Channel not found");
  }

  const existing = await Subscription.findOne({
    subscriber: req.user._id,
    channel: channelId,
  });
  if (existing) {
    throw new ApiError(409, "Already subscribed to this channel");
  }

  const subscription = await Subscription.create({
    subscriber: req.user._id,
    channel: channelId,
  });

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { subscribed: true, subscription },
        "Subscribed to channel successfully"
      )
    );
});

// DELETE /api/v1/subscriptions/c/:channelId
const unsubscribeFromChannel = asyncHandler(async (req, res) => {
  const channelId = ensureValidObjectId(req.params.channelId, "channel ID");

  const deleted = await Subscription.findOneAndDelete({
    subscriber: req.user._id,
    channel: channelId,
  });

  if (!deleted) {
    throw new ApiError(404, "Subscription not found");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { subscribed: false },
        "Unsubscribed from channel successfully"
      )
    );
});

// GET /api/v1/subscriptions/c/:channelId/status
const getSubscriptionStatus = asyncHandler(async (req, res) => {
  const channelId = ensureValidObjectId(req.params.channelId, "channel ID");

  const exists = await Subscription.exists({
    subscriber: req.user._id,
    channel: channelId,
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { subscribed: Boolean(exists) },
        "Subscription status fetched successfully"
      )
    );
});

// GET /api/v1/subscriptions/c/:channelId
const getUserChannelSubscribers = asyncHandler(async (req, res) => {
  const channelId = ensureValidObjectId(req.params.channelId, "channel ID");
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 20,
  });

  const channelExists = await User.exists({ _id: channelId });
  if (!channelExists) {
    throw new ApiError(404, "Channel not found");
  }

  const [subscribers, totalDocs] = await Promise.all([
    Subscription.aggregate([
      { $match: { channel: channelId } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: "subscriber",
          foreignField: "_id",
          as: "subscriber",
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
      { $unwind: "$subscriber" },
      {
        $project: {
          _id: "$subscriber._id",
          username: "$subscriber.username",
          fullName: "$subscriber.fullName",
          avatar: "$subscriber.avatar",
          subscribedAt: "$createdAt",
        },
      },
    ]),
    Subscription.countDocuments({ channel: channelId }),
  ]);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        subscribers,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Channel subscribers fetched successfully"
    )
  );
});

// GET /api/v1/subscriptions/u/:subscriberId
const getSubscribedChannels = asyncHandler(async (req, res) => {
  const subscriberId = ensureValidObjectId(
    req.params.subscriberId,
    "subscriber ID"
  );
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 20,
  });

  const userExists = await User.exists({ _id: subscriberId });
  if (!userExists) {
    throw new ApiError(404, "User not found");
  }

  const [channels, totalDocs] = await Promise.all([
    Subscription.aggregate([
      { $match: { subscriber: subscriberId } },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: "channel",
          foreignField: "_id",
          as: "channel",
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
      { $unwind: "$channel" },
      {
        $project: {
          _id: "$channel._id",
          username: "$channel.username",
          fullName: "$channel.fullName",
          avatar: "$channel.avatar",
          subscribedAt: "$createdAt",
        },
      },
    ]),
    Subscription.countDocuments({ subscriber: subscriberId }),
  ]);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        channels,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Subscribed channels fetched successfully"
    )
  );
});

export {
  subscribeToChannel,
  unsubscribeFromChannel,
  getSubscriptionStatus,
  getUserChannelSubscribers,
  getSubscribedChannels,
};
