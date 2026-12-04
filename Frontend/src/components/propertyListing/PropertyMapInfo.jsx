import React from "react";
import PropTypes from "prop-types";
import MapComponent from "./MapComponent";

const PropertMapInfo = ({ address, checkInTime, checkOutTime, extraInfo }) => (
  <>
    <div className="map-image-container col-md-6 col-sm-12 col-12">
      <h2 className="map-header">Where you&apos;ll be</h2>
      <MapComponent address={address} />
    </div>
    <div className="extra-info col-md-6 col-sm-12 col-12">
      <h2 className="extra-heading">Good to know</h2>
      <div className="extra-facts">
        <p>
          <span className="material-symbols-outlined">login</span>
          Check-in from {checkInTime || "13:00"}
        </p>
        <p>
          <span className="material-symbols-outlined">logout</span>
          Check-out by {checkOutTime || "10:00"}
        </p>
        {address?.pincode && (
          <p>
            <span className="material-symbols-outlined">pin_drop</span>
            {address.area}, {address.city}, {address.state} {address.pincode}
          </p>
        )}
      </div>
      {extraInfo ? (
        <p className="extra-description">{extraInfo}</p>
      ) : (
        <p className="extra-description">
          House rules are set by the host. Message them after booking if you need
          an early check-in or a late check-out.
        </p>
      )}
    </div>
  </>
);

PropertMapInfo.propTypes = {
  address: PropTypes.object,
  checkInTime: PropTypes.string,
  checkOutTime: PropTypes.string,
  extraInfo: PropTypes.string,
};

export default PropertMapInfo;
