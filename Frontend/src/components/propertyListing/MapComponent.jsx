import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Leaflet's default marker icon points at image files that Vite
// cannot resolve, so the marker is drawn as a simple div icon.
const pinIcon = L.divIcon({
  className: "hh-map-pin",
  html: '<span class="hh-map-pin-inner"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

// The model stores city/state/area lower-cased and without
// spaces. This turns them back into something a geocoder (and a
// human) understands. It only formats text - it never invents a
// location.
const PRETTY = {
  himachalpradesh: "Himachal Pradesh",
  tamilnadu: "Tamil Nadu",
  westbengal: "West Bengal",
  madhyapradesh: "Madhya Pradesh",
  andhrapradesh: "Andhra Pradesh",
  uttarpradesh: "Uttar Pradesh",
  jammuandkashmir: "Jammu and Kashmir",
  arunachalpradesh: "Arunachal Pradesh",
  andamanandnicobarislands: "Andaman and Nicobar Islands",
  dadraandnagarhaveli: "Dadra and Nagar Haveli",
  damananddiu: "Daman and Diu",
  anewdelhi: "New Delhi",
  newdelhi: "New Delhi",
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  mumbai: "Mumbai",
  goa: "Goa",
  jaipur: "Jaipur",
  udaipur: "Udaipur",
  alappuzha: "Alappuzha",
  alleppey: "Alappuzha",
  pondicherry: "Puducherry",
  puducherry: "Puducherry",
  koimtur: "Coimbatore",
  coimbatore: "Coimbatore",
};

const pretty = (value) => {
  if (!value) return "";
  const key = String(value).toLowerCase();
  if (PRETTY[key]) return PRETTY[key];
  return String(value)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

const MapComponent = ({ address }) => {
  const [coordinates, setCoordinates] = useState(
    Number.isFinite(address?.latitude) && Number.isFinite(address?.longitude)
      ? [address.latitude, address.longitude]
      : null,
  );
  const [state, setState] = useState(
    Number.isFinite(address?.latitude) ? "ready" : "loading",
  );

  useEffect(() => {
    // Real coordinates saved with the listing always win.
    if (Number.isFinite(address?.latitude) && Number.isFinite(address?.longitude)) {
      setCoordinates([address.latitude, address.longitude]);
      setState("ready");
      return undefined;
    }

    if (!address?.city) {
      setState("missing");
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();

    const query = [pretty(address.area), pretty(address.city), pretty(address.state), "India"]
      .filter(Boolean)
      .join(", ");

    setState("loading");
    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(
        query,
      )}`,
      { signal: controller.signal, headers: { Accept: "application/json" } },
    )
      .then((response) => {
        if (!response.ok) throw new Error("geocoder unavailable");
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data) && data.length > 0) {
          setCoordinates([Number(data[0].lat), Number(data[0].lon)]);
          setState("ready");
        } else {
          setState("missing");
        }
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [address?.area, address?.city, address?.state, address?.latitude, address?.longitude]);

  if (state === "loading") {
    return <p className="map-note">Locating the neighbourhood…</p>;
  }
  if (state === "missing") {
    return (
      <p className="map-note">
        An exact map is not available for this address yet. The host will share
        directions after you book.
      </p>
    );
  }
  if (state === "error" || !coordinates) {
    return (
      <p className="map-note">
        The map could not be loaded right now. The address above is the exact
        location.
      </p>
    );
  }

  return (
    <MapContainer
      key={coordinates.join(",")}
      center={coordinates}
      zoom={13}
      style={{ height: "320px", width: "100%", borderRadius: "12px" }}
      scrollWheelZoom={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Marker position={coordinates} icon={pinIcon}>
        <Popup>
          {pretty(address.area)}, {pretty(address.city)}
        </Popup>
      </Marker>
    </MapContainer>
  );
};

MapComponent.propTypes = {
  address: PropTypes.shape({
    area: PropTypes.string,
    city: PropTypes.string,
    state: PropTypes.string,
    latitude: PropTypes.number,
    longitude: PropTypes.number,
  }),
};

export default MapComponent;
