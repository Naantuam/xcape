// Month-grid helpers for the calendar and the date picker (req #15).
import { isoDay } from './accountability.ts'

/** The 6×7 days shown for a month (Monday first), as YYYY-MM-DD. */
export function monthDays(year: number, month: number): string[] {
  const first = new Date(year, month, 1)
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => isoDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)))
}

export function monthTitle(year: number, month: number): string {
  return `${MONTHS[month]} ${year}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
