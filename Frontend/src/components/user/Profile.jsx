import React from "react";
import ProgressSteps from "../ProgressSteps";
import { Link } from "react-router-dom";
import "../../css/Profile.css";
import "../../css/Common.css";
import { useSelector } from "react-redux";
import LoadingSpinner from "../LoadingSpinner";
import { formatDate } from "../../utils/constants";

const Profile = () => {
  const { user, loading, initialised } = useSelector((state) => state.user);

  if (loading && !initialised) return <LoadingSpinner label="Loading your profile" />;
  if (!user) {
    return (
      <div className="page-container">
        <p>
          Please <Link to="/login">log in</Link> to see your profile.
        </p>
      </div>
    );
  }

  return (
    <>
      <ProgressSteps />
      <div className="page-container">
        <div className="profile-layout">
          <aside className="profile-card">
            <figure className="avatar-profile">
              {user.avatar?.url ? (
                <img className="rounded-circle" src={user.avatar.url} alt="Your avatar" />
              ) : (
                <span className="material-symbols-outlined">account_circle</span>
              )}
            </figure>
            <h3>Welcome {user.name?.split(" ")[0]}!</h3>
            <p className="profile-since">
              Member since {formatDate(user.createdAt, { month: "long", year: "numeric" })}
            </p>
          </aside>

          <section className="profile-info">
            <h4>Full name</h4>
            <p>{user.name}</p>

            <h4>Email address</h4>
            <p>{user.email}</p>

            <h4>Phone number</h4>
            <p>{user.phoneNumber || "Not added"}</p>

            <div className="buttons">
              <Link to="/editprofile" className="btn-primary">
                Edit profile
              </Link>
              <Link to="/user/updatepassword" className="btn-ghost">
                Change password
              </Link>
              <Link to="/accomodation" className="btn-ghost">
                My accommodations
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
};

export default Profile;
