import multer from "multer";
import path from "path";
import fs from "fs";
import { ApiError } from "../utils/ApiError.js";

const TEMP_DIR = "./public/temp";
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
]);

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, TEMP_DIR);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.fieldname === "videoFile") {
    if (VIDEO_MIME_TYPES.has(file.mimetype)) {
      return cb(null, true);
    }
    return cb(
      new ApiError(
        400,
        "Invalid video format. Allowed formats: mp4, webm, mov, mkv"
      )
    );
  }

  if (
    file.fieldname === "avatar" ||
    file.fieldname === "coverImage" ||
    file.fieldname === "thumbnail"
  ) {
    if (IMAGE_MIME_TYPES.has(file.mimetype)) {
      return cb(null, true);
    }
    return cb(
      new ApiError(
        400,
        "Invalid image format. Allowed formats: jpeg, jpg, png, webp"
      )
    );
  }

  return cb(new ApiError(400, `Unexpected upload field: ${file.fieldname}`));
};

export const uploader = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB max (video uploads); images validated per-controller if needed
  },
});
