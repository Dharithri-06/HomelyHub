import React from "react";
import "../../css/Common.css";

// Loading / empty / error building blocks shared by every page.

export const SkeletonCard = () => (
  <div className="skeleton-card" aria-hidden="true">
    <div className="skeleton skeleton-img" />
    <div className="skeleton skeleton-line wide" />
    <div className="skeleton skeleton-line" />
    <div className="skeleton skeleton-line short" />
  </div>
);

export const PropertyGridSkeleton = ({ count = 6 }) => (
  <div className="propertylist" aria-busy="true" aria-label="Loading properties">
    {Array.from({ length: count }).map((_, index) => (
      <SkeletonCard key={index} />
    ))}
  </div>
);

export const DetailSkeleton = () => (
  <div className="detail-skeleton" aria-busy="true" aria-label="Loading">
    <div className="skeleton skeleton-title" />
    <div className="skeleton skeleton-hero" />
    <div className="detail-skeleton-row">
      <div className="skeleton skeleton-block" />
      <div className="skeleton skeleton-block small" />
    </div>
  </div>
);

export const EmptyState = ({ icon = "search_off", title, message, action }) => (
  <div className="state-box" role="status">
    <span className="material-symbols-outlined state-icon">{icon}</span>
    <h3>{title}</h3>
    {message && <p>{message}</p>}
    {action}
  </div>
);

export const ErrorState = ({ title = "Something went wrong", message, onRetry }) => (
  <div className="state-box state-error" role="alert">
    <span className="material-symbols-outlined state-icon">error</span>
    <h3>{title}</h3>
    {message && <p>{message}</p>}
    {onRetry && (
      <button type="button" className="state-retry" onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

export const ImageWithFallback = ({
  src,
  alt,
  className,
  fallback = "/assets/template.jpeg",
  ...rest
}) => {
  const [source, setSource] = React.useState(src || fallback);

  React.useEffect(() => {
    setSource(src || fallback);
  }, [src, fallback]);

  return (
    <img
      {...rest}
      src={source}
      alt={alt || "Property"}
      className={className}
      loading="lazy"
      onError={(event) => {
        if (event.currentTarget.src.endsWith(fallback)) return;
        setSource(fallback);
      }}
    />
  );
};
