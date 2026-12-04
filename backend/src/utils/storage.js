// ------------------------------------------------------------
//  Image storage
// ------------------------------------------------------------
// Production: ImageKit (keyed off IMAGEKIT_* in .env).
// Development / tests without ImageKit keys: files are written
// to backend/uploads and served from /uploads.
//
// The API never accepts raw base64 blobs from the browser - the
// frontend uploads the actual file through multer, so format
// and size are validated here before anything is stored.

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import config from "../config/env.js";
import logger from "./logger.js";
import { AppError } from "./AppError.js";

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 8;

const ensureDir = async (dir) => {
  await fs.mkdir(dir, { recursive: true });
  return dir;
};

// multer keeps the file in memory so we can hand the buffer to
// ImageKit directly when it is configured.
export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_FILES },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      return cb(
        new AppError("Only JPEG, PNG or WebP images are allowed", 400),
      );
    }
    return cb(null, true);
  },
});

const extensionFor = (mimetype) => {
  if (mimetype === "image/png") return ".png";
  if (mimetype === "image/webp") return ".webp";
  return ".jpg";
};

const saveLocally = async (file, folder) => {
  const dir = await ensureDir(path.join(config.uploadsDir, folder));
  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${extensionFor(
    file.mimetype,
  )}`;
  await fs.writeFile(path.join(dir, name), file.buffer);
  return {
    public_id: `local/${folder}/${name}`,
    url: `/uploads/${folder}/${name}`,
    provider: "local",
  };
};

const saveToImageKit = async (file, folder) => {
  const { default: imagekit } = await import("./ImagekitIO.js");
  const result = await imagekit.upload({
    file: file.buffer,
    fileName: `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${extensionFor(
      file.mimetype,
    )}`,
    folder,
  });
  return {
    public_id: result.fileId,
    url: result.url,
    provider: "imagekit",
  };
};

export const storeImage = async (file, folder = "properties") => {
  if (!file || !file.buffer) {
    throw new AppError("No image was uploaded", 400);
  }
  if (!ALLOWED_MIME.includes(file.mimetype)) {
    throw new AppError("Only JPEG, PNG or WebP images are allowed", 400);
  }
  if (file.size > MAX_BYTES) {
    throw new AppError("Each image must be 5 MB or smaller", 400);
  }

  if (config.imageKitEnabled) {
    try {
      return await saveToImageKit(file, folder);
    } catch (error) {
      logger.error("ImageKit upload failed", { message: error.message });
      // Fall through to local storage so a listing can still be
      // published during an ImageKit outage.
    }
  }
  return saveLocally(file, folder);
};

export const storeImages = async (files = [], folder = "properties") => {
  const stored = [];
  for (const file of files) {
    stored.push(await storeImage(file, folder));
  }
  return stored;
};

export const deleteImage = async (image = {}) => {
  if (!image?.public_id) return;

  if (config.imageKitEnabled && image.public_id && !image.public_id.startsWith("local/")) {
    try {
      const { default: imagekit } = await import("./ImagekitIO.js");
      await imagekit.deleteFile(image.public_id);
      return;
    } catch (error) {
      logger.warn("ImageKit delete failed", { message: error.message });
      return;
    }
  }

  if (image.public_id.startsWith("local/")) {
    const relative = image.public_id.replace(/^local\//, "");
    const target = path.resolve(config.uploadsDir, relative);
    // never delete outside the uploads directory
    if (!target.startsWith(path.resolve(config.uploadsDir))) return;
    await fs.rm(target, { force: true });
  }
};

export const UPLOAD_LIMITS = { ALLOWED_MIME, MAX_BYTES, MAX_FILES };
