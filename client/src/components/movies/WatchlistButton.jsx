import SwitchButton from '../auth/SwitchButton.jsx';

export default function WatchlistButton({ movieId }) {
  return (
    <SwitchButton
      path={`/watchlist/${movieId}`}
      labels={['Add to watchlist', 'Remove from watchlist']}
      messages={['Removed from your watchlist', 'Added to your watchlist']}
      signIn="Sign in to save"
    />
  );
}
