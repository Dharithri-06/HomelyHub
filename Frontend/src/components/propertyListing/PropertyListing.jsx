import React, { useEffect } from "react";
import "../../css/PropertyListing.css";
import "../../css/Common.css";
import { Link, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import PropertyImg from "./PropertyImg";
import PaymentForm from "./PaymentForm";
import PropertyAmenities from "./PropertyAmenities";
import PropertMapInfo from "./PropertyMapInfo";
import { getPropertyDetails } from "../../store/PropertyDetails/propertyDetails-action";
import { DetailSkeleton, ErrorState } from "../common/States";
import { formatMoney } from "../../utils/constants";

const PropertyListing = () => {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { loading, propertydetails, error } = useSelector(
    (state) => state.propertydetails,
  );

  useEffect(() => {
    if (id) dispatch(getPropertyDetails(id));
  }, [dispatch, id]);

  if (loading) return <DetailSkeleton />;

  if (error) {
    return (
      <div className="page-container">
        <ErrorState
          title="This stay could not be loaded"
          message={error}
          onRetry={() => dispatch(getPropertyDetails(id))}
        />
        <p className="back-link">
          <Link to="/">← Back to all stays</Link>
        </p>
      </div>
    );
  }

  if (!propertydetails) return <DetailSkeleton />;

  const {
    propertyName,
    address,
    description,
    images,
    amenities,
    maximumGuest,
    price,
    currentBookings,
    checkInTime,
    checkOutTime,
    extraInfo,
    propertyType,
    roomType,
    userId,
  } = propertydetails;

  return (
    <div className="property-container">
      <div className="property-heading">
        <p className="property-header">{propertyName}</p>
        <h6 className="property-location">
          <span className="material-symbols-outlined">house</span>
          <span className="location">
            {[address?.area, address?.city, address?.state].filter(Boolean).join(", ")}
          </span>
        </h6>
        <div className="property-tags">
          <span className="badge badge-expired">{propertyType}</span>
          <span className="badge badge-expired">{roomType}</span>
          <span className="badge badge-confirmed">
            <span className="material-symbols-outlined">group</span>
            Up to {maximumGuest} guests
          </span>
        </div>
      </div>

      <PropertyImg images={images} name={propertyName} />

      <div className="middle-container row">
        <div className="des-and-amenities col-md-8 col-sm-12 col-12">
          <h2 className="property-description-header">About this place</h2>
          <p className="property-description">{description}</p>
          <hr />
          <PropertyAmenities amenities={amenities} />
          <hr />
          <div className="host-line">
            <span className="material-symbols-outlined">badge</span>
            Hosted by {userId?.name || "a HomelyHub host"}
          </div>
        </div>

        <div className="property-payment col-md-4 col-sm-12 col-12">
          <PaymentForm
            propertyId={id}
            price={price}
            propertyName={propertyName}
            maximumGuest={maximumGuest}
            currentBookings={currentBookings}
          />
        </div>
      </div>

      <hr />
      <div className="property-map">
        <div className="map-image-exinfo-container row">
          <PropertMapInfo
            address={address}
            checkInTime={checkInTime}
            checkOutTime={checkOutTime}
            extraInfo={extraInfo}
          />
        </div>
      </div>

      <div className="booking-note">
        <p>
          <strong>{formatMoney(price)} per night.</strong> You will not be charged
          until you confirm the payment on the next screen.
        </p>
      </div>
    </div>
  );
};

export default PropertyListing;
