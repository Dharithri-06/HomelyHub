import React, { useEffect } from "react";
import "../../css/Accomodation.css";
import "../../css/Common.css";
import ProgressSteps from "../ProgressSteps";
import MyAccomodation from "./MyAccomodation";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchMyAccomodation } from "../../store/Accomodation/accomodation-action";
import { EmptyState, ErrorState } from "../common/States";

const Accomodation = () => {
  const dispatch = useDispatch();
  const { accomodation, loading, error } = useSelector((state) => state.accomodation);
  const { initialised } = useSelector((state) => state.user);

  useEffect(() => {
    if (initialised) dispatch(fetchMyAccomodation());
  }, [dispatch, initialised]);

  return (
    <>
      <ProgressSteps />
      <div className="page-container">
        <div className="accom-head">
          <div>
            <h1 className="page-title">My accommodations</h1>
            <p className="page-subtitle">
              Every place you host on HomelyHub, in one place.
            </p>
          </div>
          <Link to="/accomodationform" className="btn-primary add-new-place">
            <span className="material-symbols-outlined">add</span>
            Add a new place
          </Link>
        </div>

        {loading && accomodation.length === 0 && (
          <div className="route-loading" role="status">
            <span className="loader" />
            <p>Loading your listings…</p>
          </div>
        )}

        {error && accomodation.length === 0 && (
          <ErrorState
            title="Could not load your listings"
            message={error}
            onRetry={() => dispatch(fetchMyAccomodation())}
          />
        )}

        {!loading && !error && accomodation.length === 0 && (
          <EmptyState
            icon="add_home"
            title="You are not hosting yet"
            message="List your spare room, flat or entire home. It takes about five minutes."
            action={
              <Link to="/accomodationform" className="btn-primary">
                List your place
              </Link>
            }
          />
        )}

        {accomodation.length > 0 && (
          <MyAccomodation accomodation={accomodation} />
        )}
      </div>
    </>
  );
};

export default Accomodation;
