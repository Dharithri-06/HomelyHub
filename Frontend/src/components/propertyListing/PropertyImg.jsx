import React, { useState } from "react";
import PropTypes from "prop-types";
import Modal from "./Modal";
import { ImageWithFallback } from "../common/States";

const PropertyImg = ({ images = [], name }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const gallery = images.filter((image) => image?.url);
  if (gallery.length === 0) {
    return (
      <div className="property-img-container single">
        <ImageWithFallback src={null} alt={name} className="images" />
      </div>
    );
  }

  const shown = gallery.slice(0, 5);

  return (
    <>
      <div
        className={`property-img-container${
          shown.length === 1 ? " single" : shown.length === 2 ? " pair" : ""
        }`}
      >
        {shown.map((image, index) => (
          <button
            type="button"
            className="img-item"
            key={image.url + index}
            onClick={() => setIsModalOpen(true)}
            aria-label={`Open photo ${index + 1}`}
          >
            <ImageWithFallback
              src={image.url}
              alt={`${name} photo ${index + 1}`}
              className="images"
            />
          </button>
        ))}
        <button
          type="button"
          className="similar-photos"
          onClick={() => setIsModalOpen(true)}
        >
          <span className="material-symbols-outlined">photo_library</span>
          Show all {gallery.length} photos
        </button>
      </div>

      {isModalOpen && (
        <Modal images={gallery} onClose={() => setIsModalOpen(false)} />
      )}
    </>
  );
};

PropertyImg.propTypes = {
  images: PropTypes.array,
  name: PropTypes.string,
};

export default PropertyImg;
