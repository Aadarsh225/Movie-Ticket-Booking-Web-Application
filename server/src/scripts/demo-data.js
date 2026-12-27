// Everything here is fictional. The pictures are in client/public/demo.
const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const people = (...pairs) => pairs.map(([name, character]) => ({ name, character, imageUrl: null }));

const movies = [
  { art: 'train', title: 'Night Train', genres: ['Drama', 'Mystery'], runtime: 124, language: 'hi', released: -20, rating: 7.8, isFeatured: true, overview: 'A night guard finds a ticket for a train that stopped running thirty years ago, and decides to wait on the platform.', cast: people(['Asha Rao', 'The guard'], ['Vikram Das', 'The stationmaster']) },
  { art: 'salt', title: 'The Salt Road', genres: ['Adventure', 'Drama'], runtime: 138, language: 'en', released: -12, rating: 8.1, isFeatured: true, overview: 'Two sisters lead the last caravan across a white desert before the new highway opens.', cast: people(['Meera Pillai', 'Tara'], ['Nisha Verma', 'Leela']) },
  { art: 'rain', title: 'Monsoon Letters', genres: ['Romance', 'Drama'], runtime: 116, language: 'or', released: -8, rating: 7.2, isFeatured: true, overview: 'A postman in a flooded town starts answering the letters he can no longer deliver.', cast: people(['John Mathew', 'The postman'], ['Asha Rao', 'Ila']) },
  { art: 'moons', title: 'Paper Moons', genres: ['Family', 'Fantasy'], runtime: 98, language: 'en', released: -30, rating: 6.9, overview: 'When the moon goes missing, a class of ten-year-olds makes a new one every night.', cast: people(['Kabir Sen', 'Mr Bose']) },
  { art: 'floor', title: 'Ninth Floor', genres: ['Thriller', 'Mystery'], runtime: 109, language: 'hi', released: -5, rating: 7.5, overview: 'One window is lit in an empty office tower. The cleaner knows that nobody works there.', cast: people(['Nisha Verma', 'The cleaner'], ['Vikram Das', 'The voice']) },
  { art: 'copper', title: 'Copper Sky', genres: ['Action', 'Science Fiction'], runtime: 142, language: 'en', released: -2, rating: null, overview: 'The sun has not set for eleven days, and the city is running out of shade.', cast: people(['Meera Pillai', 'Captain Roy']) },
  { art: 'light', title: 'The Lighthouse Tax', genres: ['Comedy'], runtime: 104, language: 'en', released: 25, rating: null, overview: 'A tax inspector is sent to a lighthouse that has not paid since 1911.', cast: people(['John Mathew', 'The inspector']) },
  { art: 'reel', title: 'Last Reel', genres: ['Documentary'], runtime: 88, language: 'hi', released: 40, rating: null, overview: 'The projectionists of three small towns thread a film for the final time.', cast: [] },
];

export const demoMovies = (clientUrl) =>
  movies.map(({ art, released, ...movie }, index) => ({
    ...movie,
    releaseDate: daysFromNow(released),
    popularity: movies.length - index,
    posterUrl: `${clientUrl}/demo/${art}-poster.svg`,
    backdropUrl: `${clientUrl}/demo/${art}-wide.svg`,
  }));

// Rows from the screen to the back, with aisles at the given numbers.
function hall(rows, width, aisles, categoryOf) {
  const numbers = Array.from({ length: width }, (_, index) => index + 1).filter((number) => !aisles.includes(number));
  return [...rows].map((row, index) => ({ row, category: categoryOf(index), numbers }));
}

export const demoCinemas = [
  {
    name: 'Regal Riverside',
    city: 'Bhubaneswar',
    address: '12 Riverside Road',
    facilities: ['parking', 'lift', 'wheelchair', 'food_court'],
    screens: [
      { name: 'Screen 1', rows: hall('ABCDEFGHJ', 16, [4, 13], (row) => (row > 7 ? 'recliner' : row > 4 ? 'premium' : 'standard')) },
      { name: 'Screen 2', rows: hall('ABCDEF', 12, [7], (row) => (row > 3 ? 'premium' : 'standard')) },
    ],
  },
  { name: 'Galaxy House', city: 'Cuttack', address: '3 Station Square', facilities: ['parking'], screens: [{ name: 'Main Hall', rows: hall('ABCDEFGH', 14, [5, 10], (row) => (row > 6 ? 'recliner' : row > 3 ? 'premium' : 'standard')) }] },
];

export const demoTimes = ['10:00', '13:30', '17:00', '20:30'];
export const demoPrices = { standard: 18000, premium: 26000, recliner: 42000 };
