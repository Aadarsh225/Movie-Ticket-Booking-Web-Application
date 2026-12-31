// The same rules as the bookings file of the server.
function cell(value) {
  // Spreadsheet programs run text that starts like a formula.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// Plain rupees, which spreadsheets can add up.
export const rupees = (paise) => (paise / 100).toFixed(2);

// The first character tells Excel that the text is Unicode.
export const toCsv = (rows) => `\uFEFF${rows.map((row) => `${row.map(cell).join(',')}\r\n`).join('')}`;
