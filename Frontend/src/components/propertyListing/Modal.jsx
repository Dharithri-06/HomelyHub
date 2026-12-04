import React, { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import "../../css/Modal.css";
import gsap from "gsap";
import { ImageWithFallback } from "../common/States";

const Modal = ({ images, onClose }) => {
  const modalRef = useRef(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    if (modalRef.current) {
      gsap.fromTo(
        modalRef.current,
        { opacity: 0, scale: 0.96 },
        { opacity: 1, scale: 1, duration: 0.3, ease: "power3.out" },
      );
    }

    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-content gallery"
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Property photos"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="close-button" onClick={onClose} aria-label="Close gallery">
          <span>&times;</span>
        </button>
        <div className="modal-images-container">
          {images.map((image, index) => (
            <ImageWithFallback
              key={image.url + index}
              src={image.url}
              alt={`Property photo ${index + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

Modal.propTypes = {
  images: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default Modal;
