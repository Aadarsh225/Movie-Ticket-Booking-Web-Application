const languages = new Intl.DisplayNames('en-IN', { type: 'language' });
const releaseDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function formatLanguage(code) {
  try {
    return languages.of(code);
  } catch {
    return code;
  }
}

export function formatRuntime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

// Release dates are plain calendar days, so they must not shift with the visitor's time zone.
export const formatReleaseDate = (date) => releaseDate.format(new Date(`${date}T00:00:00Z`));
