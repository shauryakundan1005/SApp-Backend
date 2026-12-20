import { validationResult } from "express-validator";
import { ApiError } from "../utils/ApiError.js";
import { removeLocalFile } from "../utils/cloudinary.js";

const cleanupUploadedFiles = (req) => {
  if (req.file?.path) {
    removeLocalFile(req.file.path);
  }
  if (req.files) {
    if (Array.isArray(req.files)) {
      req.files.forEach((file) => removeLocalFile(file.path));
    } else {
      Object.values(req.files).forEach((fileList) => {
        if (Array.isArray(fileList)) {
          fileList.forEach((file) => removeLocalFile(file.path));
        }
      });
    }
  }
};

const validateRequest = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  // Clean up any files Multer already saved before validation failed
  cleanupUploadedFiles(req);

  const errors = result.array().map((err) => ({
    field: err.path,
    message: err.msg,
  }));

  return next(new ApiError(400, errors[0]?.message || "Validation failed", errors));
};

export { validateRequest };
