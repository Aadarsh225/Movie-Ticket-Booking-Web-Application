// Matches text anywhere, treating the wildcard characters % and _ literally.
export const containsPattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
