export function BankMark({
  className = "catalog-bank-mark",
  logoUrl,
  name
}: {
  className?: string;
  logoUrl: string | null;
  name: string;
}) {
  return (
    <span className={`${className} bank-mark`} aria-hidden="true">
      {logoUrl === null ? (
        name.slice(0, 2).toUpperCase()
      ) : (
        // Logos are managed editorially and can come from different official bank domains.
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" loading="lazy" src={logoUrl} />
      )}
    </span>
  );
}

export function BankRating({
  className = "",
  rating
}: {
  className?: string;
  rating: string | null;
}) {
  if (rating === null) return null;

  const numericRating = Number(rating);
  if (!Number.isFinite(numericRating)) return null;

  const tone =
    numericRating >= 4.6
      ? "gold"
      : numericRating >= 4
        ? "amber"
        : numericRating > 3.5
          ? "orange"
          : numericRating > 2
            ? "red"
            : "burgundy";

  return (
    <b
      aria-label={`Рейтинг ${numericRating} из 5`}
      className={`rating-badge ${className}`.trim()}
      data-rating-tone={tone}
    >
      <span aria-hidden="true">★</span>
      {new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(numericRating)}
    </b>
  );
}
