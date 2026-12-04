import React, { useState } from "react";
import FilterModal from "./FilterModal";
import { useDispatch, useSelector } from "react-redux";
import { setSearchParams } from "../../store/Property/property-action";

const Filter = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const dispatch = useDispatch();
  const { searchParams } = useSelector((state) => state.properties);

  // Called by the modal only when "Apply filters" is pressed.
  const handleFilterChange = (propertyType, roomType, amenities, minPrice, maxPrice) => {
    dispatch(
      setSearchParams({
        ...searchParams,
        page: 1,
        propertyType: propertyType || undefined,
        roomType: roomType || undefined,
        amenities: amenities.length > 0 ? amenities : undefined,
        minPrice,
        maxPrice,
      }),
    );
  };

  const activeCount = [
    searchParams.propertyType,
    searchParams.roomType,
    searchParams.minPrice !== undefined,
    searchParams.maxPrice !== undefined,
    (searchParams.amenities || []).length > 0,
  ].filter(Boolean).length;

  return (
    <>
      <button
        type="button"
        className="filter-button"
        onClick={() => setIsModalOpen(true)}
        aria-label="Open filters"
      >
        <span className="material-symbols-outlined filter">tune</span>
        {activeCount > 0 && <span className="filter-count">{activeCount}</span>}
      </button>
      {isModalOpen && (
        <FilterModal
          selectedFilters={searchParams}
          onFilterChange={handleFilterChange}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
  );
};

export default Filter;
