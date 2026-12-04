import React, { useState } from "react";
import { DatePicker, Space } from "antd";
import "react-datepicker/dist/react-datepicker.css";
import "../../css/Home.css";

import { useDispatch, useSelector } from "react-redux";
import { setSearchParams } from "../../store/Property/property-action";
import { toIsoDate } from "../../utils/constants";

const { RangePicker } = DatePicker;

const Search = () => {
  const dispatch = useDispatch();
  const { searchParams } = useSelector((state) => state.properties);

  const [city, setCity] = useState(searchParams.city || "");
  const [guests, setGuests] = useState(searchParams.guests || "");
  const [range, setRange] = useState(
    searchParams.dateIn && searchParams.dateOut
      ? [searchParams.dateIn, searchParams.dateOut]
      : [],
  );

  const searchHandler = (event) => {
    event.preventDefault();
    dispatch(
      setSearchParams({
        ...searchParams,
        page: 1,
        ...(city.trim() ? { city: city.trim() } : { city: undefined }),
        ...(guests ? { guests } : { guests: undefined }),
        ...(range.length === 2
          ? { dateIn: range[0], dateOut: range[1] }
          : { dateIn: undefined, dateOut: undefined }),
      }),
    );
  };

  const clearHandler = () => {
    setCity("");
    setGuests("");
    setRange([]);
    dispatch(setSearchParams({}));
  };

  return (
    <form className="searchbar" onSubmit={searchHandler} role="search">
      <label className="visually-hidden" htmlFor="search_destination">
        Search destinations
      </label>
      <input
        className="search"
        id="search_destination"
        placeholder="Search destinations"
        type="text"
        value={city}
        onChange={(event) => setCity(event.target.value)}
      />

      <Space direction="vertical" size={12} className="search-dates">
        <RangePicker
          value={undefined}
          format="DD-MM-YYYY"
          picker="date"
          className="date_picker"
          allowClear
          disabledDate={(current) => current && current.isBefore(Date.now(), "day")}
          onChange={(dates) => {
            if (!dates || dates.length !== 2) {
              setRange([]);
              return;
            }
            setRange([toIsoDate(dates[0]), toIsoDate(dates[1])]);
          }}
          placeholder={["Check-in", "Check-out"]}
        />
      </Space>

      <label className="visually-hidden" htmlFor="addguest">
        Number of guests
      </label>
      <input
        className="search"
        id="addguest"
        placeholder="Guests"
        type="number"
        min="1"
        max="50"
        value={guests}
        onChange={(event) => setGuests(event.target.value)}
      />

      <button type="submit" className="search-submit" aria-label="Search stays">
        <span className="material-symbols-outlined searchicon">search</span>
      </button>
      {(city || guests || range.length > 0) && (
        <button type="button" className="search-clear" onClick={clearHandler}>
          Clear
        </button>
      )}
    </form>
  );
};

export default Search;
