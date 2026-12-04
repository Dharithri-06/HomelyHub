import React from "react";
import PropTypes from "prop-types";
import { AMENITIES } from "../../utils/constants";

// Canonical amenity names - the API rejects anything else, so the
// form can never submit a value the model does not understand.
const AmenitiesField = ({ form }) => {
  const Form = form;
  return (
  <div className="perks-container">
    <Form.Field name="amenities">
      {(field) => {
        const selected = field.state.value || [];
        const toggle = (amenity) => {
          const exists = selected.some((item) => item.name === amenity.name);
          field.handleChange(
            exists
              ? selected.filter((item) => item.name !== amenity.name)
              : [...selected, { name: amenity.name, icon: amenity.icon }],
          );
        };

        return (
          <div className="perks row">
            {AMENITIES.map((amenity) => {
              const checked = selected.some((item) => item.name === amenity.name);
              return (
                <label
                  key={amenity.name}
                  className={`amenity-box ${checked ? "checked" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(amenity)}
                  />
                  <span className="material-symbols-outlined">{amenity.icon}</span>
                  <span>{amenity.label}</span>
                </label>
              );
            })}
          </div>
        );
      }}
    </Form.Field>
  </div>
  );
};

AmenitiesField.propTypes = {
  form: PropTypes.object.isRequired,
};

export default AmenitiesField;
