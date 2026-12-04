import React, { useState } from "react";
import PropTypes from "prop-types";
import toast from "react-hot-toast";

// Area / city / state / pincode plus an optional "use my current
// location" button. Coordinates are only ever saved when the
// browser actually reports them - never guessed.
export const AddressField = ({ form }) => {
  const Form = form;
  const [locating, setLocating] = useState(false);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Your browser cannot share a location");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        form.setFieldValue("address.latitude", position.coords.latitude);
        form.setFieldValue("address.longitude", position.coords.longitude);
        toast.success("Location added to this listing");
        setLocating(false);
      },
      () => {
        toast.error("Location permission was denied - you can still publish without it");
        setLocating(false);
      },
      { timeout: 8000 },
    );
  };

  const fields = [
    { name: "address.area", placeholder: "Area / locality", type: "text" },
    { name: "address.city", placeholder: "City", type: "text" },
    { name: "address.state", placeholder: "State", type: "text" },
    { name: "address.pincode", placeholder: "Pincode", type: "number" },
  ];

  return (
    <div className="address-container">
      <div className="address-fields">
        {fields.map((item) => (
          <Form.Field key={item.name} name={item.name}>
            {(field) => (
              <label className="address-input">
                <span className="form-labels">{item.placeholder}</span>
                <input
                  className="accf-input"
                  type={item.type}
                  placeholder={item.placeholder}
                  value={field.state.value ?? ""}
                  onChange={(event) => field.handleChange(event.target.value)}
                  required
                />
              </label>
            )}
          </Form.Field>
        ))}
      </div>

      <button
        type="button"
        className="btn-ghost locate-button"
        onClick={useMyLocation}
        disabled={locating}
      >
        <span className="material-symbols-outlined">my_location</span>
        {locating ? "Getting location…" : "Use my current location (optional)"}
      </button>
    </div>
  );
};

AddressField.propTypes = {
  form: PropTypes.object.isRequired,
};

export default AddressField;
