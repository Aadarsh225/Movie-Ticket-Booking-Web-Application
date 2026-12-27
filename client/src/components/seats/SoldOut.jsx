import SwitchButton from '../auth/SwitchButton.jsx';

export default function SoldOut({ showId }) {
  return (
    <div className="mx-auto mb-8 flex max-w-2xl flex-col items-center gap-3 rounded-xl bg-midnight p-5 text-center">
      <p>
        <strong>Every seat is taken.</strong> We can email you when one is free again.
      </p>
      <SwitchButton
        path={`/shows/${encodeURIComponent(showId)}/alert`}
        labels={['Email me when a seat is free', 'Stop waiting for a seat']}
        messages={['You will not get an email about this showtime', 'We will email you when a seat is free']}
        signIn="Sign in to get an email"
      />
    </div>
  );
}
