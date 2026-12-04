import React from "react";
import PropTypes from "prop-types";

const PropertyAmenities = ({ amenities = [] }) => (
  <>
    <h2 className="property-amenities">What this place offers</h2>
    {amenities.length === 0 ? (
      <p className="property-empty-note">The host has not listed any amenities yet.</p>
    ) : (
      <div className="amenities">
        {amenities.map((amenity) => (
          <p key={amenity.name}>
            <span className="material-symbols-outlined">{amenity.icon || "check_circle"}</span>
            <span>{amenity.name}</span>
          </p>
        ))}
      </div>
    )}
  </>
);

PropertyAmenities.propTypes = {
  amenities: PropTypes.array,
};

export default PropertyAmenities;
