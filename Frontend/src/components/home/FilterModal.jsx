import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import "../../css/FilterModal.css";
import "../../css/Common.css";
import { AMENITIES, PROPERTY_TYPES, ROOM_TYPES } from "../../utils/constants";

// Values must match what the API stores exactly:
//   propertyType: "House" | "Flat" | "Guest House" | "Hotel"
//   roomType:     "Anytype" | "Room" | "Entire Home"
//   amenities:    canonical names from utils/constants
const PROPERTY_TYPE_ICONS = {
  House: "home",
  Flat: "apartment",
  "Guest House": "hotel",
  Hotel: "meeting_room",
};
const ROOM_TYPE_ICONS = {
  "Entire Home": "holiday_village",
  Room: "bed",
  Anytype: "apartment",
};

const PRICE_FLOOR = 0;
const PRICE_CEIL = 50000;
const PRICE_STEP = 500;

const FilterModal = ({ selectedFilters, onFilterChange, onClose }) => {
  const [minPrice, setMinPrice] = useState(selectedFilters.minPrice ?? PRICE_FLOOR);
  const [maxPrice, setMaxPrice] = useState(selectedFilters.maxPrice ?? PRICE_CEIL);
  const [propertyType, setPropertyType] = useState(selectedFilters.propertyType || "");
  const [roomType, setRoomType] = useState(selectedFilters.roomType || "");
  const [amenities, setAmenities] = useState(selectedFilters.amenities || []);

  useEffect(() => {
    setMinPrice(selectedFilters.minPrice ?? PRICE_FLOOR);
    setMaxPrice(selectedFilters.maxPrice ?? PRICE_CEIL);
    setPropertyType(selectedFilters.propertyType || "");
    setRoomType(selectedFilters.roomType || "");
    setAmenities(selectedFilters.amenities || []);
  }, [
    selectedFilters.minPrice,
    selectedFilters.maxPrice,
    selectedFilters.propertyType,
    selectedFilters.roomType,
    selectedFilters.amenities,
  ]);

  // Esc closes the dialog
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const clampPrice = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));

  const apply = () => {
    const low = Math.min(minPrice, maxPrice);
    const high = Math.max(minPrice, maxPrice);
    onFilterChange(
      propertyType,
      roomType,
      amenities,
      low === PRICE_FLOOR ? undefined : low,
      high === PRICE_CEIL ? undefined : high,
    );
    onClose();
  };

  const clear = () => {
    setMinPrice(PRICE_FLOOR);
    setMaxPrice(PRICE_CEIL);
    setPropertyType("");
    setRoomType("");
    setAmenities([]);
  };

  const toggleAmenity = (name) => {
    setAmenities((previous) =>
      previous.includes(name)
        ? previous.filter((item) => item !== name)
        : [...previous, name],
    );
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        onClick={(event) => event.stopPropagation()}
      >
        <h4>
          Filters <hr />
        </h4>
        <button className="close-button" onClick={onClose} aria-label="Close filters">
          <span>&times;</span>
        </button>

        <div className="modal-filters-container">
          <div className="filter-section">
            <label htmlFor="min-price">Price per night (₹)</label>
            <div className="range-inputs">
              <input
                id="min-price"
                type="number"
                min={PRICE_FLOOR}
                max={PRICE_CEIL}
                step={PRICE_STEP}
                value={minPrice}
                onChange={(event) =>
                  setMinPrice(clampPrice(event.target.value, PRICE_FLOOR, PRICE_CEIL))
                }
                placeholder="Min"
              />
              <span>to</span>
              <input
                type="number"
                min={PRICE_FLOOR}
                max={PRICE_CEIL}
                step={PRICE_STEP}
                value={maxPrice}
                onChange={(event) =>
                  setMaxPrice(clampPrice(event.target.value, PRICE_FLOOR, PRICE_CEIL))
                }
                placeholder="Max"
              />
            </div>
          </div>

          <div className="filter-section">
            <label>Property type</label>
            <div className="icon-box">
              {PROPERTY_TYPES.map((type) => (
                <button
                  type="button"
                  key={type}
                  className={`selectable-box ${propertyType === type ? "selected" : ""}`}
                  onClick={() => setPropertyType(propertyType === type ? "" : type)}
                  aria-pressed={propertyType === type}
                >
                  <span className="material-icons">{PROPERTY_TYPE_ICONS[type]}</span>
                  <span>{type}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="filter-section">
            <label>Room type</label>
            <div className="icon-box">
              {ROOM_TYPES.map((type) => (
                <button
                  type="button"
                  key={type}
                  className={`selectable-box ${roomType === type ? "selected" : ""}`}
                  onClick={() => setRoomType(roomType === type ? "" : type)}
                  aria-pressed={roomType === type}
                >
                  <span className="material-icons">{ROOM_TYPE_ICONS[type]}</span>
                  <span>{type}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="filter-section">
            <label>Amenities</label>
            <div className="amenities-checkboxes">
              {AMENITIES.map((amenity) => (
                <label key={amenity.name} className="amenity-checkbox">
                  <input
                    type="checkbox"
                    value={amenity.name}
                    checked={amenities.includes(amenity.name)}
                    onChange={() => toggleAmenity(amenity.name)}
                  />
                  <span className="material-icons amenitieslabel">{amenity.icon}</span>
                  <span>{amenity.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="filter-buttons">
            <button type="button" className="clear-button" onClick={clear}>
              Clear
            </button>
            <button type="button" onClick={apply}>
              Apply filters
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

FilterModal.propTypes = {
  selectedFilters: PropTypes.object.isRequired,
  onFilterChange: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default FilterModal;
