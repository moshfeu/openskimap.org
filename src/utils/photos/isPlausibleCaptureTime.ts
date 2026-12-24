export const EARLIEST_CAPTURE_TIME = new Date(2000, 0, 1);

// Catches a half typed year and a date that has not come yet
export function isPlausibleCaptureTime(date: Date): boolean {
  return date >= EARLIEST_CAPTURE_TIME && date.getTime() <= Date.now();
}
