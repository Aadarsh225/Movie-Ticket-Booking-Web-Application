import { formatLanguage } from './format.js';

export const formats = ['2D', '3D', 'IMAX 2D', 'IMAX 3D'];

// What sets this showtime apart from others of the film, such as "3D, Hindi, English subtitles".
export const describeVersion = ({ format, language, subtitles }) => [format, formatLanguage(language), subtitles && `${formatLanguage(subtitles)} subtitles`].filter(Boolean).join(', ');
