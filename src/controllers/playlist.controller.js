import { Playlist } from "../models/playlist.model.js";
import { Video } from "../models/video.model.js";
import { User } from "../models/user.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { ensureValidObjectId, parsePagination } from "../utils/helpers.js";

// POST /api/v1/playlists
const createPlaylist = asyncHandler(async (req, res) => {
  const { name, description = "", isPublic = true } = req.body;

  const playlist = await Playlist.create({
    name: name.trim(),
    description: description.trim(),
    isPublic: isPublic === true || isPublic === "true",
    owner: req.user._id,
    videos: [],
  });

  return res
    .status(201)
    .json(new ApiResponse(201, playlist, "Playlist created successfully"));
});

// GET /api/v1/playlists/user/:userId
const getUserPlaylists = asyncHandler(async (req, res) => {
  const userId = ensureValidObjectId(req.params.userId, "user ID");
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 10,
  });

  const userExists = await User.exists({ _id: userId });
  if (!userExists) {
    throw new ApiError(404, "User not found");
  }

  const filter = { owner: userId };
  if (!req.user || !req.user._id.equals(userId)) {
    filter.isPublic = true;
  }

  const [playlists, totalDocs] = await Promise.all([
    Playlist.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("owner", "username fullName avatar")
      .lean(),
    Playlist.countDocuments(filter),
  ]);

  const enriched = playlists.map((p) => ({
    ...p,
    totalVideos: p.videos?.length || 0,
  }));

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        playlists: enriched,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "User playlists fetched successfully"
    )
  );
});

// GET /api/v1/playlists/:playlistId
const getPlaylistById = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId)
    .populate("owner", "username fullName avatar")
    .lean();

  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  if (
    !playlist.isPublic &&
    (!req.user || !req.user._id.equals(playlist.owner._id))
  ) {
    throw new ApiError(403, "This playlist is private");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { ...playlist, totalVideos: playlist.videos?.length || 0 },
        "Playlist fetched successfully"
      )
    );
});

// GET /api/v1/playlists/:playlistId/videos
const getPlaylistVideos = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");
  const { page, limit, skip } = parsePagination(req.query, {
    defaultLimit: 20,
  });

  const playlist = await Playlist.findById(playlistId).lean();
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  const isOwner = Boolean(req.user && req.user._id.equals(playlist.owner));
  if (!playlist.isPublic && !isOwner) {
    throw new ApiError(403, "This playlist is private");
  }

  const orderedIds = playlist.videos || [];
  const totalDocs = orderedIds.length;
  const pageIds = orderedIds.slice(skip, skip + limit);

  if (pageIds.length === 0) {
    return res.status(200).json(
      new ApiResponse(
        200,
        {
          videos: [],
          pagination: {
            totalDocs,
            limit,
            page,
            totalPages: Math.ceil(totalDocs / limit),
          },
        },
        "Playlist videos fetched successfully"
      )
    );
  }

  const videoFilter = { _id: { $in: pageIds } };
  if (!isOwner) {
    videoFilter.$or = [
      { isPublished: true },
      ...(req.user ? [{ owner: req.user._id }] : []),
    ];
  }

  const videos = await Video.find(videoFilter)
    .populate("owner", "username fullName avatar")
    .lean();

  // Preserve the exact ordering stored in playlist.videos
  const videoMap = new Map(videos.map((v) => [v._id.toString(), v]));
  const orderedVideos = pageIds
    .map((id) => videoMap.get(id.toString()))
    .filter(Boolean);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        videos: orderedVideos,
        pagination: {
          totalDocs,
          limit,
          page,
          totalPages: Math.ceil(totalDocs / limit),
        },
      },
      "Playlist videos fetched successfully"
    )
  );
});

// PATCH /api/v1/playlists/:playlistId
const updatePlaylist = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");
  const { name, description, isPublic } = req.body;

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  if (!playlist.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to update this playlist");
  }

  if (name !== undefined) playlist.name = name.trim();
  if (description !== undefined) playlist.description = description.trim();
  if (isPublic !== undefined) {
    playlist.isPublic = isPublic === true || isPublic === "true";
  }

  await playlist.save();

  return res
    .status(200)
    .json(new ApiResponse(200, playlist, "Playlist updated successfully"));
});

// DELETE /api/v1/playlists/:playlistId
const deletePlaylist = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }

  if (!playlist.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to delete this playlist");
  }

  await Playlist.findByIdAndDelete(playlistId);

  return res
    .status(200)
    .json(new ApiResponse(200, null, "Playlist deleted successfully"));
});

// POST /api/v1/playlists/:playlistId/videos/:videoId
const addVideoToPlaylist = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const [playlist, video] = await Promise.all([
    Playlist.findById(playlistId),
    Video.findById(videoId).select("owner isPublished"),
  ]);

  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }
  if (!playlist.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to modify this playlist");
  }
  if (!video) {
    throw new ApiError(404, "Video not found");
  }
  if (!video.isPublished && !video.owner.equals(req.user._id)) {
    throw new ApiError(403, "Cannot add a private video to playlist");
  }

  const alreadyExists = playlist.videos.some((id) => id.equals(videoId));
  if (alreadyExists) {
    throw new ApiError(409, "Video is already in this playlist");
  }

  playlist.videos.push(videoId);
  await playlist.save();

  return res
    .status(200)
    .json(
      new ApiResponse(200, playlist, "Video added to playlist successfully")
    );
});

// DELETE /api/v1/playlists/:playlistId/videos/:videoId
const removeVideoFromPlaylist = asyncHandler(async (req, res) => {
  const playlistId = ensureValidObjectId(req.params.playlistId, "playlist ID");
  const videoId = ensureValidObjectId(req.params.videoId, "video ID");

  const playlist = await Playlist.findById(playlistId);
  if (!playlist) {
    throw new ApiError(404, "Playlist not found");
  }
  if (!playlist.owner.equals(req.user._id)) {
    throw new ApiError(403, "You are not authorized to modify this playlist");
  }

  const existsInPlaylist = playlist.videos.some((id) => id.equals(videoId));
  if (!existsInPlaylist) {
    throw new ApiError(404, "Video not found in this playlist");
  }

  playlist.videos = playlist.videos.filter((id) => !id.equals(videoId));
  await playlist.save();

  return res
    .status(200)
    .json(
      new ApiResponse(200, playlist, "Video removed from playlist successfully")
    );
});

export {
  createPlaylist,
  getUserPlaylists,
  getPlaylistById,
  getPlaylistVideos,
  updatePlaylist,
  deletePlaylist,
  addVideoToPlaylist,
  removeVideoFromPlaylist,
};
