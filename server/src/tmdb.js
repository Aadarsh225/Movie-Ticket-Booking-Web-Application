import { certificate } from './db/schema.js';
import { HttpError } from './errors.js';

const ADDRESS = 'https://api.themoviedb.org/3';
const CAST = 12;

const picture = (size, path) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null);

function trailer(videos) {
  const usable = videos.filter((video) => video.site === 'YouTube' && video.type === 'Trailer');
  const best = usable.find((video) => video.official) ?? usable[0];
  return best ? `https://www.youtube.com/watch?v=${encodeURIComponent(best.key)}` : null;
}

// 2 and 3 are cinema releases; the others are premieres, streaming, discs and television.
const indianReleases = (movie) => (movie.release_dates.results.find((country) => country.iso_3166_1 === 'IN')?.release_dates ?? []).filter(({ type }) => type === 2 || type === 3);

// People write the same mark as UA 13+, U/A 13+ or UA13+. Anything else is left out, and of several marks the strictest counts.
function indianCertificate(movie) {
  const plain = (mark) => mark.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const marks = indianReleases(movie).map((release) => plain(release.certification ?? ''));
  return certificate.enumValues.findLast((known) => marks.includes(plain(known))) ?? null;
}

// The first day in Indian cinemas, or the first day anywhere if TMDB does not know it.
function releaseDay(movie) {
  const days = indianReleases(movie).map((release) => release.release_date.slice(0, 10));
  return days.toSorted()[0] ?? movie.release_date;
}

// Reads films from The Movie Database. The token stays on the server.
export function createTmdb(token, send = fetch) {
  async function get(path) {
    if (!token) throw new HttpError(503, 'TMDB_NOT_SET', 'Importing is not set up. Add TMDB_ACCESS_TOKEN to the server settings.');
    let response;
    try {
      response = await send(`${ADDRESS}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
      if (response.ok) return await response.json();
    } catch (error) {
      console.error('TMDB could not be reached:', error.message);
    }
    if (response?.status === 404) throw new HttpError(404, 'TMDB_MOVIE_NOT_FOUND', 'TMDB does not have this movie.');
    if (response) console.error('TMDB answered', response.status);
    throw new HttpError(502, 'TMDB_UNAVAILABLE', 'TMDB could not be reached. Try again shortly, or add the movie by hand.');
  }

  return {
    // shortcut: only the 20 best matches; add pages if a more exact title is not enough.
    async search(title) {
      const { results } = await get(`/search/movie?${new URLSearchParams({ query: title, include_adult: 'false' })}`);
      return results.map((movie) => ({ tmdbId: movie.id, title: movie.title, releaseDate: movie.release_date || null, posterUrl: picture('w185', movie.poster_path) }));
    },

    // One film in the shape of our movies table.
    async load(tmdbId) {
      const movie = await get(`/movie/${tmdbId}?append_to_response=credits,videos,release_dates`);
      if (!movie.runtime || !movie.release_date) throw new HttpError(422, 'TMDB_INCOMPLETE', 'TMDB does not know the length or release date of this movie yet. Add it by hand.');
      return {
        tmdbId: movie.id,
        title: movie.title.slice(0, 200),
        overview: movie.overview.slice(0, 3000),
        genres: movie.genres.map((genre) => genre.name).slice(0, 10),
        runtime: movie.runtime,
        language: movie.original_language,
        releaseDate: releaseDay(movie),
        rating: movie.vote_count ? movie.vote_average : null,
        certificate: indianCertificate(movie),
        popularity: movie.popularity,
        cast: movie.credits.cast.slice(0, CAST).map((person) => ({ name: person.name.slice(0, 100), character: person.character?.slice(0, 200) || null, imageUrl: picture('w185', person.profile_path) })),
        posterUrl: picture('w500', movie.poster_path),
        backdropUrl: picture('w1280', movie.backdrop_path),
        trailerUrl: trailer(movie.videos.results),
      };
    },
  };
}
