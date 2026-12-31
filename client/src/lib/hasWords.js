// Whether the text has every word of a search, in any order.
export const hasWords = (text, search) => search.toLowerCase().split(/\s+/).every((word) => text.toLowerCase().includes(word));
