import { v2 as cloudinary } from "cloudinary";
import fs from "fs";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const removeLocalFile = (localPath) => {
  if (localPath && fs.existsSync(localPath)) {
    try {
      fs.unlinkSync(localPath);
    } catch {
      // Ignore cleanup errors for already-removed temp files
    }
  }
};

const uploadOnCloudinary = async (localPath, options = {}) => {
  try {
    if (!localPath) return null;

    const response = await cloudinary.uploader.upload(localPath, {
      resource_type: "auto",
      ...options,
    });

    removeLocalFile(localPath);
    return response;
  } catch (error) {
    removeLocalFile(localPath);
    return null;
  }
};

const extractPublicIdFromUrl = (fileUrl) => {
  if (!fileUrl || typeof fileUrl !== "string") return null;
  try {
    const url = new URL(fileUrl);
    const parts = url.pathname.split("/");
    const uploadIndex = parts.indexOf("upload");
    if (uploadIndex === -1) return null;

    // Skip version segment like v1234567890 if present
    let publicIdParts = parts.slice(uploadIndex + 1);
    if (publicIdParts[0] && /^v\d+$/.test(publicIdParts[0])) {
      publicIdParts = publicIdParts.slice(1);
    }
    if (publicIdParts.length === 0) return null;

    const joined = publicIdParts.join("/");
    return joined.replace(/\.[^/.]+$/, "");
  } catch {
    return null;
  }
};

const deleteFromCloudinary = async (fileUrl, resourceType = "image") => {
  try {
    const publicId = extractPublicIdFromUrl(fileUrl);
    if (!publicId) return null;

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
    return result;
  } catch {
    return null;
  }
};

export { uploadOnCloudinary, deleteFromCloudinary, removeLocalFile };
