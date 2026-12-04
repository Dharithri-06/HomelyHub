import React, { useEffect, useRef, useState } from "react";
import "../../css/Profile.css";
import "../../css/Common.css";
import { useDispatch, useSelector } from "react-redux";
import { updateUser } from "../../store/User/user-action";
import { userActions } from "../../store/User/user-slice";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";

const EditProfile = () => {
  const { user, errors, updating } = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [name, setName] = useState(user?.name || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || "");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(user?.avatar?.url || "");

  useEffect(() => {
    if (errors) {
      toast.error(errors);
      dispatch(userActions.clearErrors());
    }
  }, [errors, dispatch]);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setPhoneNumber(user.phoneNumber || "");
      setAvatarPreview(user.avatar?.url || "");
    }
  }, [user]);

  const onFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPEG, PNG or WebP images are allowed");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Avatar must be 5 MB or smaller");
      return;
    }
    setAvatarFile(file);
    const reader = new FileReader();
    reader.onload = () => setAvatarPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const submit = async (event) => {
    event.preventDefault();

    if (name.trim().length < 2) {
      toast.error("Please enter your name");
      return;
    }
    if (!/^[0-9+\-\s]{7,16}$/.test(phoneNumber)) {
      toast.error("Please enter a valid phone number");
      return;
    }

    let payload;
    if (avatarFile) {
      payload = new FormData();
      payload.append("name", name.trim());
      payload.append("phoneNumber", phoneNumber.trim());
      payload.append("avatar", avatarFile);
    } else {
      payload = { name: name.trim(), phoneNumber: phoneNumber.trim() };
    }

    const result = await dispatch(updateUser(payload));
    if (result.ok) {
      toast.success("Profile updated");
      navigate("/profile");
    } else {
      toast.error(result.message);
    }
  };

  return (
    <div className="row wrapper">
      <form className="col-11 col-md-9 col-lg-6 updateprofile" onSubmit={submit}>
        <h1 className="mt-2 mb-4">Update profile</h1>

        <div className="form-group">
          <label htmlFor="name_field">Name</label>
          <input
            type="text"
            id="name_field"
            className="form-control"
            value={name}
            maxLength={50}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="phone_field">Phone number</label>
          <input
            type="tel"
            id="phone_field"
            className="form-control"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="avatar_upload">Avatar</label>
          <div className="d-flex align-items-center profile-avatar-row">
            <figure className="avatar mr-3">
              {avatarPreview ? (
                <img className="rounded-circle" src={avatarPreview} alt="Avatar preview" />
              ) : (
                <span className="material-symbols-outlined">account_circle</span>
              )}
            </figure>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                id="avatar_upload"
                className="custom-file-input"
                onChange={onFileChange}
              />
              <small className="form-hint">JPEG, PNG or WebP · max 5 MB</small>
            </div>
          </div>
        </div>

        <div className="edit-actions">
          <button type="submit" className="btn-primary" disabled={updating}>
            {updating ? "Updating…" : "Save changes"}
          </button>
          <Link to="/profile" className="btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
};

export default EditProfile;
