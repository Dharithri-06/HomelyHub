// ImageKit client, created once and shared.
// Keys come from .env; when they are missing `imagekit` is null
// and storage.js falls back to local disk (development only).

import ImageKit from "imagekit";
import config from "../config/env.js";

let imagekit = null;

if (config.imageKitEnabled) {
  imagekit = new ImageKit({
    publicKey: config.imagekit.publicKey,
    privateKey: config.imagekit.privateKey,
    urlEndpoint: config.imagekit.urlEndpoint,
  });
}

export default imagekit;
