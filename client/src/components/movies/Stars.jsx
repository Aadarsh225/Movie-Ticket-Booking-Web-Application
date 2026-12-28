export default function Stars({ rating }) {
  return (
    <span className="text-lg text-marquee" role="img" aria-label={`${rating} out of 5 stars`}>
      {'★'.repeat(rating)}
      <span className="text-seam">{'★'.repeat(5 - rating)}</span>
    </span>
  );
}
