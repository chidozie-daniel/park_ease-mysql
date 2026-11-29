const test = require('node:test');
const assert = require('node:assert/strict');

const {
  formatClockTime,
  parseClockTime,
  validateOperatingHours,
} = require('../src/utils/bookingRules');

const localTime = (hours, minutes = 0) => {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
};

test('clock times are parsed and formatted', () => {
  assert.equal(parseClockTime('08:30'), 510);
  assert.equal(parseClockTime('08:30:00'), 510);
  assert.equal(parseClockTime('24:00'), null);
  assert.equal(parseClockTime('08:60'), null);
  assert.equal(parseClockTime(null), null);
  assert.equal(formatClockTime(510), '08:30');
});

test('null hours mean the lot is open 24/7', () => {
  assert.equal(
    validateOperatingHours({ openTime: null, closeTime: null },
      localTime(3), localTime(5)),
    null
  );
});

test('daytime hours reject bookings outside the window', () => {
  const hours = { openTime: '08:00:00', closeTime: '18:00:00' };
  assert.equal(
    validateOperatingHours(hours, localTime(9), localTime(11)),
    null
  );
  assert.equal(
    validateOperatingHours(hours, localTime(17), localTime(19)),
    'Parking lot is open from 08:00–18:00'
  );
  assert.equal(
    validateOperatingHours(hours, localTime(7), localTime(9)),
    'Parking lot is open from 08:00–18:00'
  );
});

test('overnight hours allow a window across midnight', () => {
  const hours = { openTime: '22:00:00', closeTime: '05:00:00' };
  assert.equal(
    validateOperatingHours(hours, localTime(23), localTime(1)),
    null
  );
  assert.equal(
    validateOperatingHours(hours, localTime(2), localTime(4)),
    null
  );
  assert.equal(
    validateOperatingHours(hours, localTime(21), localTime(23)),
    'Parking lot is open from 22:00–05:00'
  );
  assert.equal(
    validateOperatingHours(hours, localTime(23), localTime(6)),
    'Parking lot is open from 22:00–05:00'
  );
});
