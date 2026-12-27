import { formatLanguage } from './format.js';

const codes = ['en', 'hi', 'or', 'bn', 'ta', 'te', 'ml', 'kn', 'mr', 'gu', 'pa', 'ur', 'ja', 'ko', 'fr', 'es'];

// Choices for a Select. A language that is already in use stays possible, even one that is not in the list.
export const languageOptions = (current) => (!current || codes.includes(current) ? codes : [current, ...codes]).map((code) => [code, formatLanguage(code)]);
