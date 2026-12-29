// Nothing when the cinema has no phone number.
export default function CallLink({ phone }) {
  if (!phone) return null;
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center font-semibold text-marquee underline underline-offset-4">
      Call {phone}
    </a>
  );
}
