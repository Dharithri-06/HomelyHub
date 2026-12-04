import React, { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { axiosInstance, readError } from "../../utils/axios";
import { ImageWithFallback } from "../common/States";

const MAX_MB = 5;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

// Uploads real files to POST /listing/:id/images (multipart).
// The old version converted photos to base64 strings in the form,
// which produced multi-megabyte JSON bodies - this streams the
// files to the server instead, with client-side size/type checks
// that the server repeats.
const ImagesUploading = ({ field, propertyId }) => {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const images = field.state.value || [];

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const invalidType = files.find((file) => !ALLOWED.includes(file.type));
    if (invalidType) {
      toast.error("Only JPEG, PNG or WebP images are allowed");
      return;
    }
    const tooBig = files.find((file) => file.size > MAX_MB * 1024 * 1024);
    if (tooBig) {
      toast.error(`Each image must be ${MAX_MB} MB or smaller`);
      return;
    }
    if (images.length + files.length > 12) {
      toast.error("A listing can have at most 12 photos");
      return;
    }

    if (!propertyId) {
      // The listing does not exist yet: keep the files in memory
      // and upload them right after the listing is created.
      const previews = await Promise.all(
        files.map(
          (file) =>
            new Promise((resolve) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({ url: reader.result, file, pending: true, public_id: undefined });
              reader.readAsDataURL(file);
            }),
        ),
      );
      field.handleChange([...images, ...previews]);
      return;
    }

    setUploading(true);
    const formData = new FormData();
    files.forEach((file) => formData.append("images", file));

    try {
      const { data } = await axiosInstance.post(
        `/v1/rent/listing/${propertyId}/images`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      field.handleChange(data.data.images.map((image) => ({ ...image })));
      toast.success("Photos uploaded");
    } catch (error) {
      toast.error(readError(error, "Upload failed").message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeAt = (index) => {
    const next = [...images];
    next.splice(index, 1);
    field.handleChange(next);
  };

  return (
    <div className="photos-container">
      <p className="form-labels">
        Add at least one photo. Clear, well-lit pictures get more bookings.
      </p>

      <div className="image-list-container">
        {images.map((image, index) => (
          <div key={image.url.slice(-40) + index} className="image-preview-box">
            <ImageWithFallback
              src={image.url}
              alt={`Photo ${index + 1}`}
              className="preview-image"
            />
            <button
              type="button"
              onClick={() => removeAt(index)}
              className="delete-btn"
              aria-label={`Remove photo ${index + 1}`}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}

        <label className={`upload${uploading ? " disabled" : ""}`}>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            disabled={uploading}
            onChange={(event) => handleFiles(event.target.files)}
          />
          <span className="material-symbols-outlined">upload</span>
          {uploading ? "Uploading…" : "Upload photos"}
        </label>
      </div>

      <p className="upload-hint">
        {images.length}/12 photos · JPEG, PNG or WebP · max {MAX_MB} MB each
        {!propertyId && images.length > 0
          ? " · uploaded when you publish"
          : ""}
      </p>
    </div>
  );
};

ImagesUploading.propTypes = {
  field: PropTypes.object.isRequired,
  propertyId: PropTypes.string,
};

export default ImagesUploading;
