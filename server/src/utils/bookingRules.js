const MIN_DURATION_MINUTES = 15;
const MAX_DURATION_HOURS = 24;
const PAST_TOLERANCE_MS = 60 * 1000;
const DAY_MINUTES = 24 * 60;

/** Pure validation for a booking time window. Returns an error message or null. */
function validateBookingWindow(startTime, endTime, now = Date.now()) {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Invalid start or end time';
  }
  if (end <= start) {
    return 'End time must be after start time';
  }
  if (start.getTime() < now - PAST_TOLERANCE_MS) {
    return 'Start time cannot be in the past';
  }
  const durationMinutes = (end - start) / (1000 * 60);
  if (durationMinutes < MIN_DURATION_MINUTES) {
    return `Bookings must be at least ${MIN_DURATION_MINUTES} minutes long`;
  }
  if (durationMinutes > MAX_DURATION_HOURS * 60) {
    return `Bookings cannot exceed ${MAX_DURATION_HOURS} hours`;
  }
  return null;
}

/**
 * Calculates the amount entirely on the server. Slot price multipliers and
 * discounts are applied here; the client never supplies a price.
 */
function calculateBookingAmount({
  hours,
  hourlyRate,
  dailyRate = null,
  priceMultiplier = 1,
  discountAmount = 0,
}) {
  const rate = Number(hourlyRate) || 0;
  const multiplier = Number(priceMultiplier) > 0 ? Number(priceMultiplier) : 1;
  let amount = hours * rate * multiplier;
  const daily = dailyRate ? Number(dailyRate) : null;
  if (daily && hours >= 24) {
    amount = Math.ceil(hours / 24) * daily * multiplier;
  }
  const discount = Number(discountAmount) > 0 ? Number(discountAmount) : 0;
  amount = Math.max(0, amount - discount);
  return Math.round(amount * 100) / 100;
}

function parseClockTime(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function formatClockTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Validates that a booking window fits inside a lot's operating hours.
 * A null open/close time means 24/7; a close time earlier than the open time
 * describes an overnight window.
 */
function validateOperatingHours(hours = {}, start, end) {
  const open = parseClockTime(hours.openTime ?? hours.open_time);
  const close = parseClockTime(hours.closeTime ?? hours.close_time);
  if (open === null || close === null) return null;

  const label = `${formatClockTime(open)}–${formatClockTime(close)}`;
  const windowMinutes = close > open
    ? close - open
    : DAY_MINUTES - open + close;

  const minuteOfDay = (date) => date.getHours() * 60 + date.getMinutes();
  const offsetFromOpen = (minutes) => {
    const value = minutes - open;
    return value < 0 ? value + DAY_MINUTES : value;
  };

  const startOffset = offsetFromOpen(minuteOfDay(start));
  let endOffset = offsetFromOpen(minuteOfDay(end));
  while (endOffset <= startOffset) endOffset += DAY_MINUTES;

  if (startOffset >= windowMinutes || endOffset > windowMinutes) {
    return `Parking lot is open from ${label}`;
  }
  return null;
}

module.exports = {
  DAY_MINUTES,
  MIN_DURATION_MINUTES,
  MAX_DURATION_HOURS,
  calculateBookingAmount,
  formatClockTime,
  parseClockTime,
  validateBookingWindow,
  validateOperatingHours,
};
