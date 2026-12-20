import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const extractToken = (req) => {
  const authHeader = req.header("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return req.cookies?.accessToken || null;
};

const verifyJWT = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw new ApiError(401, "Unauthorized request: access token missing");
  }

  let decodedToken;
  try {
    decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
  } catch (error) {
    throw new ApiError(
      401,
      error.name === "TokenExpiredError"
        ? "Access token expired"
        : "Invalid access token"
    );
  }

  const user = await User.findById(decodedToken._id);
  if (!user) {
    throw new ApiError(401, "Invalid access token: user not found");
  }

  req.user = user;
  next();
});

const optionalVerifyJWT = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    const user = await User.findById(decodedToken._id);
    req.user = user || null;
  } catch {
    req.user = null;
  }

  next();
});

export { verifyJWT, optionalVerifyJWT };
