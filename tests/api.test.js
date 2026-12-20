import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";

process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "test_access_secret_12345";
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "test_refresh_secret_12345";
process.env.ACCESS_TOKEN_EXPIRY = "15m";
process.env.REFRESH_TOKEN_EXPIRY = "7d";

const { app } = await import("../src/app.js");

let server;
let baseUrl;
let cloudinaryShouldFail = false;
let destroyCalls = [];

// Stub Cloudinary uploader so tests run offline & deterministically
const originalUpload = cloudinary.uploader.upload;
const originalDestroy = cloudinary.uploader.destroy;

cloudinary.uploader.upload = async (localPath, options = {}) => {
  if (cloudinaryShouldFail) {
    throw new Error("Simulated Cloudinary upload failure");
  }
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const isVideo = options.resource_type === "video";
  return {
    secure_url: `https://res.cloudinary.com/demo/${isVideo ? "video" : "image"}/upload/v1/test_${id}.${isVideo ? "mp4" : "png"}`,
    duration: isVideo ? 120 : undefined,
  };
};

cloudinary.uploader.destroy = async (publicId, options = {}) => {
  destroyCalls.push({ publicId, resourceType: options.resource_type });
  return { result: "ok" };
};

// Minimal valid 1x1 PNG and MP4-like buffers for multipart uploads
const PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);
const VIDEO_BUFFER = Buffer.from("00000018667479706d703432", "hex");

const createMultipartBody = (fields = {}, files = []) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(key, String(value));
  }
  for (const file of files) {
    const blob = new Blob([file.buffer], { type: file.mimeType });
    form.append(file.fieldName, blob, file.filename);
  }
  return form;
};

const apiFetch = async (path, { method = "GET", token, body, headers = {} } = {}) => {
  const finalHeaders = { ...headers };
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }
  let finalBody = body;
  if (body && !(body instanceof FormData) && typeof body === "object") {
    finalHeaders["Content-Type"] = "application/json";
    finalBody = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: finalBody,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
};

before(async () => {
  const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
  await mongoose.connect(`${mongoUri}/Youtube_Test`);
  await mongoose.connection.dropDatabase();

  // Ensure indexes are built before tests
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.createIndexes())
  );

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  cloudinary.uploader.upload = originalUpload;
  cloudinary.uploader.destroy = originalDestroy;
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("Full YouTube Backend API Integration Suite", async (t) => {
  let user1Token;
  let user1RefreshToken;
  let user1Id;
  let user2Token;
  let user2Id;
  let videoId;
  let commentId;
  let playlistId;

  await t.test("Health check returns 200", async () => {
    const { status, data } = await apiFetch("/api/v1/health");
    assert.equal(status, 200);
    assert.equal(data.success, true);
  });

  await t.test("Unknown route returns 404", async () => {
    const { status, data } = await apiFetch("/api/v1/nonexistent");
    assert.equal(status, 404);
    assert.equal(data.success, false);
  });

  await t.test("Auth: Register validation & duplicate prevention", async () => {
    const badRes = await apiFetch("/api/v1/users/register", {
      method: "POST",
      body: createMultipartBody({ username: "ab", email: "bad", password: "123" }),
    });
    assert.equal(badRes.status, 400);

    // Register user1
    const reg1 = await apiFetch("/api/v1/users/register", {
      method: "POST",
      body: createMultipartBody(
        {
          fullName: "Alice Creator",
          username: "alice_creator",
          email: "alice@example.com",
          password: "password123",
        },
        [
          {
            fieldName: "avatar",
            buffer: PNG_BUFFER,
            mimeType: "image/png",
            filename: "avatar.png",
          },
        ]
      ),
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.data.success, true);
    assert.equal(reg1.data.data.password, undefined);
    assert.equal(reg1.data.data.refreshToken, undefined);
    user1Id = reg1.data.data._id;

    // Duplicate user -> 409
    const dupRes = await apiFetch("/api/v1/users/register", {
      method: "POST",
      body: createMultipartBody(
        {
          fullName: "Alice Duplicate",
          username: "alice_creator",
          email: "alice@example.com",
          password: "password123",
        },
        [
          {
            fieldName: "avatar",
            buffer: PNG_BUFFER,
            mimeType: "image/png",
            filename: "avatar.png",
          },
        ]
      ),
    });
    assert.equal(dupRes.status, 409);

    // Register user2
    const reg2 = await apiFetch("/api/v1/users/register", {
      method: "POST",
      body: createMultipartBody(
        {
          fullName: "Bob Viewer",
          username: "bob_viewer",
          email: "bob@example.com",
          password: "password123",
        },
        [
          {
            fieldName: "avatar",
            buffer: PNG_BUFFER,
            mimeType: "image/png",
            filename: "avatar.png",
          },
        ]
      ),
    });
    assert.equal(reg2.status, 201);
    user2Id = reg2.data.data._id;
  });

  await t.test("Auth: Login, JWT protection, refresh token rotation, password change", async () => {
    const wrongPass = await apiFetch("/api/v1/users/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "wrongpassword" },
    });
    assert.equal(wrongPass.status, 401);

    const login1 = await apiFetch("/api/v1/users/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "password123" },
    });
    assert.equal(login1.status, 200);
    user1Token = login1.data.data.accessToken;
    user1RefreshToken = login1.data.data.refreshToken;
    assert.ok(user1Token);
    assert.ok(user1RefreshToken);

    const login2 = await apiFetch("/api/v1/users/login", {
      method: "POST",
      body: { username: "bob_viewer", password: "password123" },
    });
    assert.equal(login2.status, 200);
    user2Token = login2.data.data.accessToken;

    // Missing auth -> 401
    const noAuth = await apiFetch("/api/v1/users/current-user");
    assert.equal(noAuth.status, 401);

    // Invalid token -> 401
    const badAuth = await apiFetch("/api/v1/users/current-user", {
      token: "invalid.jwt.token",
    });
    assert.equal(badAuth.status, 401);

    // Valid token -> 200
    const me = await apiFetch("/api/v1/users/current-user", {
      token: user1Token,
    });
    assert.equal(me.status, 200);
    assert.equal(me.data.data.username, "alice_creator");

    // Refresh token rotation
    const rotated = await apiFetch("/api/v1/users/refresh-token", {
      method: "POST",
      body: { refreshToken: user1RefreshToken },
    });
    assert.equal(rotated.status, 200);
    const oldRefresh = user1RefreshToken;
    user1Token = rotated.data.data.accessToken;
    user1RefreshToken = rotated.data.data.refreshToken;

    // Reusing old refresh token fails -> 401
    const reuse = await apiFetch("/api/v1/users/refresh-token", {
      method: "POST",
      body: { refreshToken: oldRefresh },
    });
    assert.equal(reuse.status, 401);

    // Re-login after reuse invalidated session
    const relogin = await apiFetch("/api/v1/users/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "password123" },
    });
    user1Token = relogin.data.data.accessToken;

    // Update avatar cleans up previous Cloudinary asset
    destroyCalls = [];
    const avatarRes = await apiFetch("/api/v1/users/avatar", {
      method: "PATCH",
      token: user1Token,
      body: createMultipartBody({}, [
        {
          fieldName: "avatar",
          buffer: PNG_BUFFER,
          mimeType: "image/png",
          filename: "new-avatar.png",
        },
      ]),
    });
    assert.equal(avatarRes.status, 200);
    assert.equal(destroyCalls.length, 1);
  });

  await t.test("Videos: Upload, Cloudinary failure handling, search, pagination, views, ownership", async () => {
    // Simulated Cloudinary failure -> 500
    cloudinaryShouldFail = true;
    const failUpload = await apiFetch("/api/v1/videos", {
      method: "POST",
      token: user1Token,
      body: createMultipartBody(
        { title: "Fail Video", description: "Should fail" },
        [
          {
            fieldName: "videoFile",
            buffer: VIDEO_BUFFER,
            mimeType: "video/mp4",
            filename: "vid.mp4",
          },
          {
            fieldName: "thumbnail",
            buffer: PNG_BUFFER,
            mimeType: "image/png",
            filename: "thumb.png",
          },
        ]
      ),
    });
    assert.equal(failUpload.status, 500);
    cloudinaryShouldFail = false;

    // Successful upload
    const uploadRes = await apiFetch("/api/v1/videos", {
      method: "POST",
      token: user1Token,
      body: createMultipartBody(
        {
          title: "Node.js Backend Tutorial",
          description: "Complete REST API guide",
        },
        [
          {
            fieldName: "videoFile",
            buffer: VIDEO_BUFFER,
            mimeType: "video/mp4",
            filename: "vid.mp4",
          },
          {
            fieldName: "thumbnail",
            buffer: PNG_BUFFER,
            mimeType: "image/png",
            filename: "thumb.png",
          },
        ]
      ),
    });
    assert.equal(uploadRes.status, 201);
    videoId = uploadRes.data.data._id;

    // Invalid ObjectId -> 400
    const badId = await apiFetch("/api/v1/videos/not-an-objectid");
    assert.equal(badId.status, 400);

    // Search & pagination
    const listRes = await apiFetch("/api/v1/videos?query=Node.js&page=1&limit=5");
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.data.videos.length, 1);

    // Increment views
    const viewRes = await apiFetch(`/api/v1/videos/${videoId}/views`, {
      method: "PATCH",
    });
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.data.data.views, 1);

    // Non-owner cannot update -> 403
    const forbiddenUpdate = await apiFetch(`/api/v1/videos/${videoId}`, {
      method: "PATCH",
      token: user2Token,
      body: { title: "Hacked Title" },
    });
    assert.equal(forbiddenUpdate.status, 403);

    // Owner updates -> 200
    const ownerUpdate = await apiFetch(`/api/v1/videos/${videoId}`, {
      method: "PATCH",
      token: user1Token,
      body: { title: "Node.js Backend Masterclass" },
    });
    assert.equal(ownerUpdate.status, 200);
    assert.equal(ownerUpdate.data.data.title, "Node.js Backend Masterclass");

    // Trending videos
    const trending = await apiFetch("/api/v1/videos/trending");
    assert.equal(trending.status, 200);
    assert.equal(trending.data.data.videos.length, 1);
  });

  await t.test("Subscriptions & Likes: Subscribe, prevent self/duplicate, like/unlike", async () => {
    // Self-subscribe -> 400
    const selfSub = await apiFetch(`/api/v1/subscriptions/c/${user1Id}`, {
      method: "POST",
      token: user1Token,
    });
    assert.equal(selfSub.status, 400);

    // User2 subscribes to User1
    const sub = await apiFetch(`/api/v1/subscriptions/c/${user1Id}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(sub.status, 201);

    // Duplicate subscribe -> 409
    const dupSub = await apiFetch(`/api/v1/subscriptions/c/${user1Id}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(dupSub.status, 409);

    // Check status
    const subStatus = await apiFetch(
      `/api/v1/subscriptions/c/${user1Id}/status`,
      { token: user2Token }
    );
    assert.equal(subStatus.status, 200);
    assert.equal(subStatus.data.data.subscribed, true);

    // Like video
    const likeRes = await apiFetch(`/api/v1/likes/video/${videoId}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(likeRes.status, 201);

    // Duplicate like -> 409
    const dupLike = await apiFetch(`/api/v1/likes/video/${videoId}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(dupLike.status, 409);

    // Liked videos
    const likedVideos = await apiFetch("/api/v1/likes/videos", {
      token: user2Token,
    });
    assert.equal(likedVideos.status, 200);
    assert.equal(likedVideos.data.data.videos.length, 1);
  });

  await t.test("Comments: Add, list, like, ownership enforcement", async () => {
    const addRes = await apiFetch(`/api/v1/comments/${videoId}`, {
      method: "POST",
      token: user2Token,
      body: { content: "Great tutorial!" },
    });
    assert.equal(addRes.status, 201);
    commentId = addRes.data.data._id;

    // Like comment
    const likeComment = await apiFetch(`/api/v1/likes/comment/${commentId}`, {
      method: "POST",
      token: user1Token,
    });
    assert.equal(likeComment.status, 201);

    // List comments
    const listComments = await apiFetch(
      `/api/v1/comments/${videoId}?sortBy=likesCount&sortType=desc`
    );
    assert.equal(listComments.status, 200);
    assert.equal(listComments.data.data.comments.length, 1);
    assert.equal(listComments.data.data.comments[0].likesCount, 1);

    // Non-owner cannot edit comment -> 403
    const forbiddenEdit = await apiFetch(`/api/v1/comments/c/${commentId}`, {
      method: "PATCH",
      token: user1Token,
      body: { content: "Edited by someone else" },
    });
    assert.equal(forbiddenEdit.status, 403);

    // Owner edits comment -> 200
    const ownerEdit = await apiFetch(`/api/v1/comments/c/${commentId}`, {
      method: "PATCH",
      token: user2Token,
      body: { content: "Great tutorial, thanks!" },
    });
    assert.equal(ownerEdit.status, 200);
  });

  await t.test("Playlists: Create, add video, prevent duplicates, privacy, ordering", async () => {
    const createRes = await apiFetch("/api/v1/playlists", {
      method: "POST",
      token: user2Token,
      body: {
        name: "Backend Favorites",
        description: "Must watch",
        isPublic: false,
      },
    });
    assert.equal(createRes.status, 201);
    playlistId = createRes.data.data._id;

    const addVid = await apiFetch(
      `/api/v1/playlists/${playlistId}/videos/${videoId}`,
      { method: "POST", token: user2Token }
    );
    assert.equal(addVid.status, 200);

    // Duplicate video -> 409
    const dupVid = await apiFetch(
      `/api/v1/playlists/${playlistId}/videos/${videoId}`,
      { method: "POST", token: user2Token }
    );
    assert.equal(dupVid.status, 409);

    // Private playlist blocked for user1 -> 403
    const privateRes = await apiFetch(`/api/v1/playlists/${playlistId}`, {
      token: user1Token,
    });
    assert.equal(privateRes.status, 403);

    // Owner fetches playlist videos -> 200
    const vidsRes = await apiFetch(`/api/v1/playlists/${playlistId}/videos`, {
      token: user2Token,
    });
    assert.equal(vidsRes.status, 200);
    assert.equal(vidsRes.data.data.videos.length, 1);
  });

  await t.test("Watch History: Upsert deduplication, ordering, remove & clear", async () => {
    const add1 = await apiFetch(`/api/v1/history/${videoId}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(add1.status, 200);

    // Upsert same video again
    const add2 = await apiFetch(`/api/v1/history/${videoId}`, {
      method: "POST",
      token: user2Token,
    });
    assert.equal(add2.status, 200);

    const listHistory = await apiFetch("/api/v1/history", {
      token: user2Token,
    });
    assert.equal(listHistory.status, 200);
    assert.equal(listHistory.data.data.history.length, 1);

    const removeEntry = await apiFetch(`/api/v1/history/${videoId}`, {
      method: "DELETE",
      token: user2Token,
    });
    assert.equal(removeEntry.status, 200);

    const clearRes = await apiFetch("/api/v1/history", {
      method: "DELETE",
      token: user2Token,
    });
    assert.equal(clearRes.status, 200);
  });

  await t.test("Dashboard: Channel stats & videos", async () => {
    const statsRes = await apiFetch("/api/v1/dashboard/stats", {
      token: user1Token,
    });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.data.data.channelStats.totalVideos, 1);
    assert.equal(statsRes.data.data.channelStats.totalViews, 1);
    assert.equal(statsRes.data.data.channelStats.totalSubscribers, 1);
    assert.equal(statsRes.data.data.channelStats.totalLikes, 1);

    const channelVideos = await apiFetch("/api/v1/dashboard/videos", {
      token: user1Token,
    });
    assert.equal(channelVideos.status, 200);
    assert.equal(channelVideos.data.data.videos.length, 1);
  });

  await t.test("Cleanup: Delete video & account cascade", async () => {
    destroyCalls = [];
    const delVideo = await apiFetch(`/api/v1/videos/${videoId}`, {
      method: "DELETE",
      token: user1Token,
    });
    assert.equal(delVideo.status, 200);
    assert.equal(destroyCalls.length, 2); // video + thumbnail

    const delUser = await apiFetch("/api/v1/users/delete-account", {
      method: "DELETE",
      token: user2Token,
      body: { password: "password123" },
    });
    assert.equal(delUser.status, 200);
  });
});
