import React, { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { deleteAccomodation } from "../../store/Accomodation/accomodation-action";
import { ImageWithFallback } from "../common/States";
import { formatMoney, PROPERTY_TYPES, ROOM_TYPES } from "../../utils/constants";

const MyAccomodation = ({ accomodation }) => {
  const dispatch = useDispatch();
  const [busyId, setBusyId] = useState(null);

  const remove = async (listing) => {
    if (
      !window.confirm(
        `Remove "${listing.propertyName}" from HomelyHub? Guests will no longer be able to book it.`,
      )
    ) {
      return;
    }
    setBusyId(listing._id);
    const result = await dispatch(deleteAccomodation(listing._id));
    setBusyId(null);
    if (result.ok) toast.success("Listing removed");
    else toast.error(result.message);
  };

  return (
    <div className="main-container">
      {accomodation.map((listing) => (
        <article className="myaccomodation-container row" key={listing._id}>
          <div className="myaccomodation-image-container col-lg-3 col-md-4 col-12">
            <ImageWithFallback
              className="myaccomodation-img"
              src={listing.images?.[0]?.url}
              alt={listing.propertyName}
            />
          </div>
          <div className="myaccomodation-information col-lg-9 col-md-8 col-12">
            <div className="accom-card-head">
              <h6 className="myaccomodation-hotel-name">{listing.propertyName}</h6>
              <span className="badge badge-expired">
                {listing.propertyType || PROPERTY_TYPES[0]} ·{" "}
                {listing.roomType || ROOM_TYPES[0]}
              </span>
            </div>

            <div className="stay-information">
              <span className="info">
                <span className="material-symbols-outlined icon">calendar_month</span>
                Check-in {listing.checkInTime || "13:00"}
              </span>
              <span className="material-symbols-outlined icon">arrow_forward</span>
              <span className="info">
                <span className="material-symbols-outlined icon">calendar_month</span>
                Check-out {listing.checkOutTime || "10:00"}
              </span>
              <span className="info">
                <span className="material-symbols-outlined icon">group</span>
                Up to {listing.maximumGuest} guests
              </span>
            </div>

            <p className="myaccomodation-city">
              <span className="material-symbols-outlined icon">location_on</span>
              {[listing.address?.area, listing.address?.city, listing.address?.state]
                .filter(Boolean)
                .join(", ")}
            </p>

            <div className="accom-card-foot">
              <h5 className="myaccomodation-price">
                <span className="material-symbols-outlined">payments</span>
                {formatMoney(listing.price)} / night
              </h5>
              <div className="accom-actions">
                <Link
                  to={`/accomodationform/${listing._id}`}
                  className="btn-ghost"
                >
                  Edit
                </Link>
                <Link to={`/propertylist/${listing._id}`} className="btn-ghost">
                  View
                </Link>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => remove(listing)}
                  disabled={busyId === listing._id}
                >
                  {busyId === listing._id ? "Removing…" : "Remove"}
                </button>
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
};

MyAccomodation.propTypes = {
  accomodation: PropTypes.array.isRequired,
};

export default MyAccomodation;
