// What the cinema answered to a review.
export default function CinemaReply({ text }) {
  return (
    <div className="mt-3 border-l-4 border-marquee pl-4">
      <p className="text-sm text-haze">Reply from the cinema</p>
      <p className="mt-1 break-words whitespace-pre-line">{text}</p>
    </div>
  );
}
