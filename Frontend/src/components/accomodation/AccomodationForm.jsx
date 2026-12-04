import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useForm } from "@tanstack/react-form";
import { useNavigate, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";
import ImagesUploading from "./ImagesUploading";
import { AddressField } from "./AddressField";
import AmenitiesField from "./AmenitiesField";
import { getAiDescription } from "../../ai/aiDescription";
import {
  createAccomodation,
  fetchMyAccomodation,
  resetAccomodationForm,
  updateAccomodation,
  uploadPropertyImages,
} from "../../store/Accomodation/accomodation-action";
import "../../css/Accomodation.css";
import "../../css/Common.css";
import { PROPERTY_TYPES, ROOM_TYPES } from "../../utils/constants";
import { ErrorState } from "../common/States";

const Section = ({ icon, title, hint, children }) => (
  <section className="accf-card">
    <div className="accf-sec">
      <span className="material-symbols-outlined">{icon}</span>
      <h2>{title}</h2>
      {hint && <span className="accf-hint">{hint}</span>}
    </div>
    {children}
  </section>
);

Section.propTypes = {
  icon: PropTypes.string,
  title: PropTypes.string,
  hint: PropTypes.string,
  children: PropTypes.node,
};

const DEFAULT_VALUES = {
  name: "",
  description: "",
  propertyType: "",
  roomType: "",
  extraInfo: "",
  images: [],
  amenities: [],
  address: { area: "", city: "", state: "", pincode: "" },
  checkIn: "13:00",
  checkOut: "10:00",
  maximumGuest: 2,
  price: "",
};

// Create a new listing, or edit an existing one by id.
// Images are uploaded right after the listing is created (a real
// multipart upload, not base64 in the JSON body).
const AccomodationForm = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { id } = useParams();
  const isEdit = Boolean(id);

  const { saving, accomodation, error } = useSelector((state) => state.accomodation);
  const { isAuthenticated, initialised } = useSelector((state) => state.user);
  const [aiLoading, setAiLoading] = useState(false);
  const [initialising, setInitialising] = useState(isEdit);

  useEffect(() => {
    if (initialised && !isAuthenticated) {
      toast.error("Please log in to list your place");
      navigate("/login", { state: { from: isEdit ? `/accomodationform/${id}` : "/accomodationform" } });
    }
  }, [initialised, isAuthenticated, navigate, isEdit, id]);

  const form = useForm({
    defaultValues: DEFAULT_VALUES,
    onSubmit: async ({ value }) => {
      const payload = {
        propertyName: value.name,
        description: value.description,
        propertyType: value.propertyType,
        roomType: value.roomType,
        extraInfo: value.extraInfo,
        amenities: value.amenities,
        address: value.address,
        checkInTime: value.checkIn,
        checkOutTime: value.checkOut,
        maximumGuest: Number(value.maximumGuest),
        price: Number(value.price),
      };

      const pendingFiles = value.images.filter((image) => image.file).map((image) => image.file);

      if (isEdit) {
        const result = await dispatch(updateAccomodation(id, payload));
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        if (pendingFiles.length > 0) {
          const upload = await dispatch(uploadPropertyImages(id, pendingFiles));
          if (!upload.ok) toast.error(upload.message);
        }
        toast.success("Listing updated");
        navigate("/accomodation");
        return;
      }

      if (pendingFiles.length === 0) {
        toast.error("Please add at least one photo of your property");
        return;
      }

      // Photos travel with the create request, so the listing is
      // never published without a picture.
      const result = await dispatch(createAccomodation(payload, pendingFiles));
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      dispatch(resetAccomodationForm());
      toast.success("Your place is live on HomelyHub");
      navigate("/accomodation");
    },
  });

  // Edit mode: load the listing, confirm ownership on the server,
  // and pour its values into the form.
  useEffect(() => {
    if (!isEdit || !isAuthenticated) return;
    const load = async () => {
      await dispatch(fetchMyAccomodation());
      setInitialising(false);
    };
    load();
  }, [dispatch, isEdit, isAuthenticated]);

  useEffect(() => {
    if (!isEdit || initialising) return;
    const listing = accomodation.find((item) => item._id === id);
    if (!listing) return;
    form.setFieldValue("name", listing.propertyName || "");
    form.setFieldValue("description", listing.description || "");
    form.setFieldValue("propertyType", listing.propertyType || "");
    form.setFieldValue("roomType", listing.roomType || "");
    form.setFieldValue("extraInfo", listing.extraInfo || "");
    form.setFieldValue("amenities", listing.amenities || []);
    form.setFieldValue("address", {
      area: listing.address?.area || "",
      city: listing.address?.city || "",
      state: listing.address?.state || "",
      pincode: listing.address?.pincode || "",
      latitude: listing.address?.latitude,
      longitude: listing.address?.longitude,
    });
    form.setFieldValue("checkIn", listing.checkInTime || "13:00");
    form.setFieldValue("checkOut", listing.checkOutTime || "10:00");
    form.setFieldValue("maximumGuest", listing.maximumGuest || 2);
    form.setFieldValue("price", listing.price || "");
    form.setFieldValue(
      "images",
      (listing.images || []).map((image) => ({ url: image.url, public_id: image.public_id })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accomodation, id, initialising, isEdit]);

  const handleAiDescription = async (field) => {
    const values = form.state.values;
    if (!values.name) {
      toast.error("Add a title first - the AI writes from your details");
      return;
    }
    setAiLoading(true);
    try {
      const description = await getAiDescription(values);
      field.handleChange(description);
      toast.success("Draft added - edit it however you like");
    } catch (err) {
      toast.error(err.message || "Could not generate a description");
    } finally {
      setAiLoading(false);
    }
  };

  if (isEdit && initialising) {
    return (
      <div className="page-container">
        <div className="route-loading" role="status">
          <span className="loader" />
          <p>Loading your listing…</p>
        </div>
      </div>
    );
  }

  if (isEdit && !initialising && !accomodation.some((item) => item._id === id)) {
    return (
      <div className="page-container">
        <ErrorState
          title="Listing not available"
          message={error || "This listing does not exist, or it belongs to another host."}
        />
      </div>
    );
  }

  return (
    <div className="accf-page">
      <header className="accf-hero">
        <h1>
          <span className="material-symbols-outlined">home_work</span>
          {isEdit ? "Edit your listing" : "List your place"}
        </h1>
        <p>Guests see exactly what you enter here. Be specific and honest.</p>
      </header>

      <form
        className="accf-form"
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
      >
        <Section icon="title" title="Title" hint="Short and descriptive">
          <form.Field
            name="name"
            validators={{
              onChange: ({ value }) =>
                !value || value.trim().length < 4
                  ? "Give your place a name of at least 4 characters"
                  : undefined,
            }}
          >
            {(field) => (
              <div className="accf-field">
                <input
                  className="accf-input"
                  type="text"
                  placeholder="Sunny cottage near the beach"
                  maxLength={120}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                />
                {field.state.meta.errors?.length > 0 && (
                  <span className="field-error">{field.state.meta.errors[0]}</span>
                )}
              </div>
            )}
          </form.Field>
        </Section>

        <Section icon="location_on" title="Address">
          <AddressField form={form} />
        </Section>

        <Section icon="home" title="Property">
          <div className="accf-grid-2">
            <form.Field
              name="propertyType"
              validators={{
                onChange: ({ value }) => (value ? undefined : "Choose a property type"),
              }}
            >
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="propertyType">Property type</label>
                  <select
                    id="propertyType"
                    className="accf-input"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  >
                    <option value="">Select</option>
                    {PROPERTY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                  {field.state.meta.errors?.length > 0 && (
                    <span className="field-error">{field.state.meta.errors[0]}</span>
                  )}
                </div>
              )}
            </form.Field>

            <form.Field
              name="roomType"
              validators={{
                onChange: ({ value }) => (value ? undefined : "Choose a room type"),
              }}
            >
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="roomType">Room type</label>
                  <select
                    id="roomType"
                    className="accf-input"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  >
                    <option value="">Select</option>
                    {ROOM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                  {field.state.meta.errors?.length > 0 && (
                    <span className="field-error">{field.state.meta.errors[0]}</span>
                  )}
                </div>
              )}
            </form.Field>
          </div>
        </Section>

        <Section icon="checklist" title="Amenities" hint="Only tick what you really offer">
          <AmenitiesField form={form} />
        </Section>

        <Section icon="event" title="Stay details" hint="24-hour clock">
          <div className="accf-grid-4">
            <form.Field name="checkIn">
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="checkIn">Check-in</label>
                  <input
                    id="checkIn"
                    className="accf-input"
                    type="time"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                </div>
              )}
            </form.Field>

            <form.Field name="checkOut">
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="checkOut">Check-out</label>
                  <input
                    id="checkOut"
                    className="accf-input"
                    type="time"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                </div>
              )}
            </form.Field>

            <form.Field
              name="maximumGuest"
              validators={{
                onChange: ({ value }) =>
                  Number(value) >= 1 && Number(value) <= 50
                    ? undefined
                    : "Guests must be between 1 and 50",
              }}
            >
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="maximumGuest">Max guests</label>
                  <input
                    id="maximumGuest"
                    className="accf-input"
                    type="number"
                    min="1"
                    max="50"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {field.state.meta.errors?.length > 0 && (
                    <span className="field-error">{field.state.meta.errors[0]}</span>
                  )}
                </div>
              )}
            </form.Field>

            <form.Field
              name="price"
              validators={{
                onChange: ({ value }) =>
                  Number(value) >= 1 ? undefined : "Enter the price per night",
              }}
            >
              {(field) => (
                <div className="accf-field">
                  <label htmlFor="price">Price / night (₹)</label>
                  <input
                    id="price"
                    className="accf-input"
                    type="number"
                    min="1"
                    placeholder="2000"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {field.state.meta.errors?.length > 0 && (
                    <span className="field-error">{field.state.meta.errors[0]}</span>
                  )}
                </div>
              )}
            </form.Field>
          </div>
        </Section>

        <Section icon="photo_library" title="Photos" hint="Up to 12">
          <form.Field name="images">
            {(field) => <ImagesUploading field={field} propertyId={isEdit ? id : undefined} />}
          </form.Field>
        </Section>

        <Section icon="description" title="Description">
          <form.Field
            name="description"
            validators={{
              onChange: ({ value }) =>
                !value || value.trim().length < 20
                  ? "Write at least 20 characters"
                  : undefined,
            }}
          >
            {(field) => (
              <>
                <div className="accf-desc-row">
                  <span className="accf-hint">
                    Describe the space, who it suits and what makes it comfortable.
                  </span>
                  <button
                    type="button"
                    className="accf-ai"
                    disabled={aiLoading}
                    onClick={() => handleAiDescription(field)}
                  >
                    <span className="material-symbols-outlined">auto_awesome</span>
                    {aiLoading ? "Writing…" : "Write with AI"}
                  </button>
                </div>
                <textarea
                  className="accf-input accf-textarea"
                  rows="6"
                  maxLength={5000}
                  placeholder="Write a few lines, or let AI draft it from your details - then edit."
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                />
                <div className="desc-meta">
                  <span>{field.state.value.length}/5000</span>
                  {field.state.meta.errors?.length > 0 && (
                    <span className="field-error">{field.state.meta.errors[0]}</span>
                  )}
                </div>
              </>
            )}
          </form.Field>
        </Section>

        <Section icon="gavel" title="House rules" hint="Optional">
          <form.Field name="extraInfo">
            {(field) => (
              <textarea
                className="accf-input accf-textarea"
                rows="3"
                maxLength={1000}
                placeholder="No smoking indoors, quiet hours after 10pm, pets on request..."
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            )}
          </form.Field>
        </Section>

        <button className="accf-save" type="submit" disabled={saving}>
          {saving ? "Saving…" : isEdit ? "Save changes" : "Publish listing"}
        </button>
      </form>
    </div>
  );
};

export default AccomodationForm;
