import React, { useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { getTripPlan } from "../../ai/tripPlanner";
import "../../css/AiTripPlanner.css";
import "../../css/Common.css";
import { ImageWithFallback } from "../common/States";
import { formatMoney } from "../../utils/constants";

const INTEREST_OPTIONS = [
  { name: "Beach", icon: "beach_access" },
  { name: "Food", icon: "restaurant" },
  { name: "Nightlife", icon: "nightlife" },
  { name: "Nature", icon: "park" },
  { name: "Adventure", icon: "hiking" },
  { name: "Shopping", icon: "shopping_bag" },
  { name: "History", icon: "museum" },
  { name: "Relaxation", icon: "spa" },
];

const AiTripPlanner = () => {
  const [destination, setDestination] = useState("");
  const [budget, setBudget] = useState("");
  const [days, setDays] = useState("3");
  const [people, setPeople] = useState("2");
  const [interests, setInterests] = useState([]);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const toggleInterest = (interest) => {
    setInterests((previous) =>
      previous.includes(interest)
        ? previous.filter((item) => item !== interest)
        : [...previous, interest],
    );
  };

  const handleGenerate = async (event) => {
    event.preventDefault();

    if (!destination.trim()) {
      toast.error("Where are you going?");
      return;
    }
    if (!(Number(budget) >= 500)) {
      toast.error("Enter a total budget of at least ₹500");
      return;
    }
    if (!(Number(days) >= 1 && Number(days) <= 14)) {
      toast.error("Trips can be between 1 and 14 days");
      return;
    }
    if (!(Number(people) >= 1 && Number(people) <= 20)) {
      toast.error("Between 1 and 20 travellers");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await getTripPlan({
        destination: destination.trim(),
        budget: Number(budget),
        days: Number(days),
        people: Number(people),
        interests,
      });
      setResult(data);
      toast.success("Your trip plan is ready");
    } catch (err) {
      setError(err.message || "Could not create a trip plan");
      toast.error(err.message || "Could not create a trip plan");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="trip-page">
      <header className="trip-hero">
        <h1>
          <span className="material-symbols-outlined trip-sparkle">auto_awesome</span>
          Trip Genie
        </h1>
        <p>
          Tell us where you are going, how long for and what you enjoy. Trip Genie
          drafts a day-by-day plan and shows HomelyHub stays that fit your budget.
        </p>
      </header>

      <form className="trip-form" onSubmit={handleGenerate}>
        <div className="trip-fields">
          <div className="trip-field">
            <label htmlFor="destination">Destination</label>
            <div className="trip-input">
              <span className="material-symbols-outlined">location_on</span>
              <input
                id="destination"
                type="text"
                placeholder="Goa"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
              />
            </div>
          </div>

          <div className="trip-field">
            <label htmlFor="budget">Total budget (₹)</label>
            <div className="trip-input">
              <span className="material-symbols-outlined">currency_rupee</span>
              <input
                id="budget"
                type="number"
                min="500"
                placeholder="15000"
                value={budget}
                onChange={(event) => setBudget(event.target.value)}
              />
            </div>
          </div>

          <div className="trip-field">
            <label htmlFor="days">Days</label>
            <div className="trip-input">
              <span className="material-symbols-outlined">calendar_month</span>
              <input
                id="days"
                type="number"
                min="1"
                max="14"
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </div>
          </div>

          <div className="trip-field">
            <label htmlFor="people">Travellers</label>
            <div className="trip-input">
              <span className="material-symbols-outlined">group</span>
              <input
                id="people"
                type="number"
                min="1"
                max="20"
                value={people}
                onChange={(event) => setPeople(event.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="trip-interests">
          <span className="trip-label">Interests</span>
          <div className="trip-chips">
            {INTEREST_OPTIONS.map((interest) => {
              const picked = interests.includes(interest.name);
              return (
                <button
                  type="button"
                  key={interest.name}
                  className={picked ? "trip-chip trip-chip-on" : "trip-chip"}
                  onClick={() => toggleInterest(interest.name)}
                  aria-pressed={picked}
                >
                  <span className="material-symbols-outlined">{interest.icon}</span>
                  {interest.name}
                </button>
              );
            })}
          </div>
        </div>

        <button className="trip-generate" type="submit" disabled={loading}>
          <span className="material-symbols-outlined">auto_awesome</span>
          {loading ? "Planning your trip…" : "Generate trip plan"}
        </button>
      </form>

      {loading && (
        <div className="trip-loading" role="status">
          <div className="trip-spinner" />
          <p>Our AI is putting your itinerary together</p>
        </div>
      )}

      {error && !loading && (
        <div className="state-box state-error" role="alert">
          <span className="material-symbols-outlined state-icon">error</span>
          <h3>Trip Genie could not finish</h3>
          <p>{error}</p>
        </div>
      )}

      {result?.plan?.days && !loading && (
        <section className="trip-result">
          <div className="trip-summary">
            <h2>
              Your {result.plan.days.length}-day trip to {destination}
            </h2>
            <p>{result.plan.summary}</p>
            <p className="trip-budget">
              About {formatMoney(result.perNight)} per night for the whole group ·
              estimated {formatMoney(result.estimatedTotal)} total
            </p>
            {result.disclaimer && <p className="trip-disclaimer">{result.disclaimer}</p>}
          </div>

          <div className="trip-days">
            {result.plan.days.map((day) => (
              <article className="trip-day" key={day.day}>
                <div className="trip-day-number">Day {day.day}</div>
                <h3>{day.title}</h3>
                <ul>
                  {day.activities.map((activity, index) => {
                    const [slot, ...rest] = activity.split(":");
                    return (
                      <li key={index}>
                        <strong>{slot}:</strong>
                        {rest.join(":")}
                      </li>
                    );
                  })}
                </ul>
              </article>
            ))}
          </div>

          {result.plan.tips?.length > 0 && (
            <div className="trip-tips">
              <h3>Good to know</h3>
              <ul>
                {result.plan.tips.map((tip, index) => (
                  <li key={index}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="trip-stays">
            <h3>Stays for you in {destination}</h3>
            <p className="trip-stays-note">
              HomelyHub listings at or below {formatMoney(result.stayBudgetPerNight)} a night
              (about 40% of your daily budget) that host {people}{" "}
              {Number(people) === 1 ? "guest" : "guests"}.
            </p>

            {(result.properties || []).length === 0 ? (
              <p className="trip-empty">
                We do not have a listed stay in {destination} inside this budget yet.
                Try a higher budget, fewer days, or{" "}
                <Link to="/accomodationform">be the first host here</Link>.
              </p>
            ) : (
              <div className="trip-property-grid">
                {(result.properties || []).map((property) => (
                  <article className="trip-property" key={property._id}>
                    <ImageWithFallback
                      src={property.images?.[0]?.url}
                      alt={property.propertyName}
                    />
                    <div className="trip-property-body">
                      <h4>{property.propertyName}</h4>
                      <p className="trip-property-place">
                        {property.address?.city}, {property.address?.state}
                      </p>
                      <p className="trip-property-price">
                        <span>{formatMoney(property.price)}</span> per night
                      </p>
                      <Link className="trip-view" to={`/propertylist/${property._id}`}>
                        View property
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default AiTripPlanner;
