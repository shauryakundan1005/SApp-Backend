# YouTube Backend REST API

A modular, production-ready REST API backend for a YouTube-like video sharing platform built with **Node.js**, **Express.js**, **MongoDB**, **Mongoose**, **JWT**, **Multer**, and **Cloudinary**.

## Technology Stack

- **Runtime & Framework**: Node.js (ES6 Modules), Express.js v5
- **Database**: MongoDB, Mongoose ODM, `mongoose-aggregate-paginate-v2`
- **Authentication & Security**: JSON Web Tokens (Access + Refresh Token Rotation), `bcrypt`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, `express-validator`
- **Media Handling**: Multer (local temp disk storage with MIME/size validation) + Cloudinary (video & image hosting + cleanup on delete/replace)
- **Testing**: Node.js built-in test runner (`node --test`)

## Project Structure

```text
├── src/
│   ├── controllers/
│   │   ├── comment.controller.js
│   │   ├── dashboard.controller.js
│   │   ├── like.controller.js
│   │   ├── playlist.controller.js
│   │   ├── subscription.controller.js
│   │   ├── user.controller.js
│   │   ├── video.controller.js
│   │   └── watchHistory.controller.js
│   ├── db/
│   │   └── index.js
│   ├── middlewares/
│   │   ├── auth.middleware.js
│   │   ├── error.middleware.js
│   │   ├── multer.middleware.js
│   │   ├── rateLimiter.middleware.js
│   │   └── validate.middleware.js
│   ├── models/
│   │   ├── comment.model.js
│   │   ├── like.model.js
│   │   ├── playlist.model.js
│   │   ├── subscription.model.js
│   │   ├── user.model.js
│   │   ├── video.model.js
│   │   └── watchHistory.model.js
│   ├── routes/
│   │   ├── comment.routes.js
│   │   ├── dashboard.routes.js
│   │   ├── like.routes.js
│   │   ├── playlist.routes.js
│   │   ├── subscription.routes.js
│   │   ├── user.routes.js
│   │   ├── video.routes.js
│   │   └── watchHistory.routes.js
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── ApiResponse.js
│   │   ├── asyncHandler.js
│   │   ├── cloudinary.js
│   │   └── helpers.js
│   ├── app.js
│   ├── constants.js
│   └── index.js
├── tests/
│   └── api.test.js
├── .env.example
├── DEVELOPMENT_PROGRESS.md
└── package.json
```

## Setup & Installation

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill in your values:
   ```env
   PORT=8000
   NODE_ENV=development
   MONGODB_URI=mongodb://127.0.0.1:27017
   CORS_ORIGIN=http://localhost:5173

   ACCESS_TOKEN_SECRET=your_access_token_secret
   ACCESS_TOKEN_EXPIRY=1d
   REFRESH_TOKEN_SECRET=your_refresh_token_secret
   REFRESH_TOKEN_EXPIRY=10d

   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```

3. **Database & Cloudinary Setup**:
   - Ensure MongoDB is running locally or provide a MongoDB Atlas connection string in `MONGODB_URI` (without a trailing database name; the app connects to `/Youtube`).
   - Create a free Cloudinary account and add `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to `.env`.

4. **Run the server**:
   ```bash
   # Development (with nodemon)
   npm run dev

   # Production
   npm start
   ```

## Authentication

- Protected routes require either:
  - An `Authorization: Bearer <accessToken>` header, or
  - The HTTP-only `accessToken` cookie set during login/refresh.
- Refresh tokens are rotated on `POST /api/v1/users/refresh-token` using a unique `jti`. Reusing a previously rotated refresh token invalidates the user's stored session.

## API Endpoints

Base URL: `/api/v1`

### Health
- `GET /health` — Server health check

### Users & Auth (`/users` or `/user`)
- `POST /users/register` — Register user (`multipart/form-data`: `avatar` required, `coverImage` optional)
- `POST /users/login` — Login with `email` or `username` and `password`
- `POST /users/refresh-token` — Rotate access & refresh tokens
- `POST /users/logout` — Logout and clear tokens *(Auth)*
- `GET /users/current-user` — Get authenticated user profile *(Auth)*
- `PATCH /users/update-account` — Update `fullName` / `email` *(Auth)*
- `PATCH /users/change-password` — Change password *(Auth)*
- `PATCH /users/avatar` — Upload new avatar & delete old one from Cloudinary *(Auth)*
- `PATCH /users/cover-image` — Upload new cover image & delete old one *(Auth)*
- `DELETE /users/delete-account` — Delete account and cascade-delete user data & media *(Auth)*
- `GET /users/channel/:username` — Get channel profile with subscriber counts

### Videos (`/videos`)
- `GET /videos` — List published videos (`page`, `limit`, `query`, `sortBy`, `sortType`, `userId`)
- `GET /videos/trending` — Trending videos ranked by `(views + likes*3 + comments*2) / (ageHours + 2)^1.5`
- `GET /videos/user/:userId` — List videos uploaded by a user
- `POST /videos` — Upload video & thumbnail (`multipart/form-data`) *(Auth)*
- `GET /videos/:videoId` — Get video details with owner, likes, and subscription status
- `PATCH /videos/:videoId/views` — Increment video view count
- `PATCH /videos/:videoId` — Update title, description, or thumbnail *(Owner)*
- `DELETE /videos/:videoId` — Delete video, Cloudinary assets, and related records *(Owner)*
- `PATCH /videos/:videoId/toggle-publish` — Toggle publish/unpublish status *(Owner)*

### Subscriptions (`/subscriptions`) *(All Auth)*
- `POST /subscriptions/c/:channelId` — Subscribe to a channel
- `DELETE /subscriptions/c/:channelId` — Unsubscribe from a channel
- `GET /subscriptions/c/:channelId/status` — Check subscription status
- `GET /subscriptions/c/:channelId` — List channel subscribers (paginated)
- `GET /subscriptions/u/:subscriberId` — List channels subscribed to by a user (paginated)

### Likes (`/likes`) *(All Auth)*
- `POST /likes/video/:videoId` — Like a video
- `DELETE /likes/video/:videoId` — Unlike a video
- `POST /likes/comment/:commentId` — Like a comment
- `DELETE /likes/comment/:commentId` — Unlike a comment
- `GET /likes/videos` — List liked videos (paginated)
- `GET /likes/status?videoId=...` or `?commentId=...` — Check like status

### Comments (`/comments`)
- `GET /comments/:videoId` — Get paginated video comments (`sortBy`: `createdAt` | `likesCount`, `sortType`: `asc` | `desc`)
- `POST /comments/:videoId` — Add a comment *(Auth)*
- `PATCH /comments/c/:commentId` — Update a comment *(Owner)*
- `DELETE /comments/c/:commentId` — Delete a comment and its likes *(Owner)*

### Playlists (`/playlists`)
- `POST /playlists` — Create playlist (`name`, `description`, `isPublic`) *(Auth)*
- `GET /playlists/user/:userId` — Get user playlists (private playlists visible only to owner)
- `GET /playlists/:playlistId` — Get playlist metadata
- `GET /playlists/:playlistId/videos` — Get ordered playlist videos (paginated)
- `PATCH /playlists/:playlistId` — Update playlist *(Owner)*
- `DELETE /playlists/:playlistId` — Delete playlist *(Owner)*
- `POST /playlists/:playlistId/videos/:videoId` — Add video to playlist *(Owner)*
- `DELETE /playlists/:playlistId/videos/:videoId` — Remove video from playlist *(Owner)*

### Watch History (`/history`) *(All Auth)*
- `GET /history` — Get watch history sorted by most recently watched (paginated)
- `POST /history/:videoId` — Add or update video in watch history
- `DELETE /history/:videoId` — Remove single video from watch history
- `DELETE /history` — Clear all watch history

### Dashboard (`/dashboard`) *(All Auth)*
- `GET /dashboard/stats` — Channel stats (`totalVideos`, `publishedVideos`, `totalViews`, `totalLikes`, `totalComments`, `totalSubscribers`) and watch history stats
- `GET /dashboard/videos` — Get all channel videos (including unpublished) with like/comment counts

## Response Format & Error Handling

**Success Response**:
```json
{
  "statusCode": 200,
  "data": {},
  "message": "Operation successful",
  "success": true
}
```

**Error Response**:
```json
{
  "success": false,
  "message": "Something went wrong"
}
```

Centralized error middleware in `src/middlewares/error.middleware.js` handles `ApiError`, Mongoose `ValidationError` (`400`), `CastError` (`400`), duplicate key `11000` (`409`), `MulterError` (`400`), and JWT errors (`401`).

## Testing

Run the integration test suite (requires a running local MongoDB instance):
```bash
npm test
```
