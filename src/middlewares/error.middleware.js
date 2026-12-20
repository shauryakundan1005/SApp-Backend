import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal Server Error";
  let errors = err.errors || [];

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds maximum allowed size"
        : err.message;
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message =
      fields.length > 0
        ? `Duplicate value for field(s): ${fields.join(", ")}`
        : "Duplicate record exists";
  } else if (
    err.name === "JsonWebTokenError" ||
    err.name === "TokenExpiredError"
  ) {
    statusCode = 401;
    message =
      err.name === "TokenExpiredError"
        ? "Token has expired"
        : "Invalid authentication token";
  } else if (!(err instanceof ApiError)) {
    if (process.env.NODE_ENV === "production") {
      message = "Internal Server Error";
    }
  }

  console.error(
    `[BACKEND ERROR] ${new Date().toISOString()} | ${req.method} ${req.originalUrl} | ${statusCode} - ${message}`,
    statusCode >= 500 && err?.stack ? `\n${err.stack}` : ""
  );

  return res.status(statusCode).json({
    success: false,
    message,
    ...(errors.length > 0 ? { errors } : {}),
  });
};

export { errorHandler };
