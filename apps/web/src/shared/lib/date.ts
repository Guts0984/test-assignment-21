const format = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  // Fixed, so that the server and the browser render the same text.
  timeZone: 'UTC',
});

export const formatDate = (iso: string): string => `${format.format(new Date(iso))} UTC`;
