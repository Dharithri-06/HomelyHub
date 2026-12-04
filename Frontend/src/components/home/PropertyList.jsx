import React, { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import "react-datepicker/dist/react-datepicker.css";
import "../../css/Home.css";

import { useDispatch, useSelector } from "react-redux";
import { getAllProperties, goToPage, resetSearch } from "../../store/Property/property-action";
import {
  EmptyState,
  ErrorState,
  ImageWithFallback,
  PropertyGridSkeleton,
} from "../common/States";
import { formatMoney } from "../../utils/constants";

const Card = ({ property }) => {
  const cover = property.images?.[0]?.url;
  const address = [
    property.address?.area,
    property.address?.city,
    property.address?.state,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <figure className="property">
      <Link to={`/propertylist/${property._id}`} aria-label={property.propertyName}>
        <ImageWithFallback
          src={cover}
          alt={property.propertyName}
          className="property-cover"
        />
      </Link>
      <div className="property-body">
        <h4>{property.propertyName}</h4>
        <figcaption>
          <div className="propertydetails">
            <h6>
              <span className="material-symbols-outlined houseicon">home_pin</span>
              {address || "Location shared on request"}
            </h6>
            <div className="property-meta">
              <span className="badge badge-expired">{property.propertyType}</span>
              <span className="property-guests">
                <span className="material-symbols-outlined">group</span>
                {property.maximumGuest} guests
              </span>
            </div>
            <p className="property-price">
              <span className="price">{formatMoney(property.price)}</span> per night
            </p>
          </div>
        </figcaption>
      </div>
    </figure>
  );
};

const PropertyList = () => {
  const dispatch = useDispatch();
  const { properties, totalProperties, loading, error, initialised, page, totalPages } =
    useSelector((state) => state.properties);

  const propertyListRef = useRef(null);

  useEffect(() => {
    dispatch(getAllProperties());
  }, [dispatch]);

  useEffect(() => {
    if (propertyListRef.current && properties.length > 0) {
      gsap.fromTo(
        propertyListRef.current.children,
        { y: 24, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: "power2.out" },
      );
    }
  }, [properties]);

  if (loading && !initialised) {
    return (
      <div className="home-list-wrap">
        <PropertyGridSkeleton count={6} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="home-list-wrap">
        <ErrorState
          title="Could not load stays"
          message={error}
          onRetry={() => dispatch(getAllProperties())}
        />
      </div>
    );
  }

  if (initialised && properties.length === 0) {
    return (
      <div className="home-list-wrap">
        <EmptyState
          icon="search_off"
          title="No stays match your search"
          message="Try a different destination, widen the price range, or clear the filters."
          action={
            <button
              type="button"
              className="btn-primary"
              onClick={() => dispatch(resetSearch())}
            >
              Clear search
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="home-list-wrap">
      <div className="list-header">
        <p className="list-count">
          {totalProperties} stay{totalProperties === 1 ? "" : "s"} available
        </p>
        {loading && <span className="loader small" aria-label="Refreshing" />}
      </div>

      <div className="propertylist" ref={propertyListRef}>
        {properties.map((property) => (
          <Card key={property._id} property={property} />
        ))}
      </div>

      {totalPages > 1 && (
        <div className="pagination">
          <button
            type="button"
            className="previous_btn"
            onClick={() => dispatch(goToPage(page - 1))}
            disabled={page <= 1 || loading}
            aria-label="Previous page"
          >
            <span className="material-symbols-outlined">arrow_back_ios_new</span>
          </button>
          <span className="page-indicator">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="next_btn"
            onClick={() => dispatch(goToPage(page + 1))}
            disabled={page >= totalPages || loading}
            aria-label="Next page"
          >
            <span className="material-symbols-outlined">arrow_forward_ios</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default PropertyList;
