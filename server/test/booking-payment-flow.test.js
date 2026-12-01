const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Module = require('module');

function stubModule(request, exports) {
  const filename = require.resolve(request);
  const module = new Module(filename);
  module.filename = filename;
  module.loaded = true;
  module.exports = exports;
  require.cache[filename] = module;
}

function createFakeDb() {
  const state = {
    vehicles: [{ id: 'v-owned', user_id: 'u1' }],
    lots: [{
      id: 'lot1',
      name: 'Test Lot',
      hourly_rate: 3.5,
      daily_rate: null,
      available_slots: 5,
      total_slots: 5,
      is_active: 1,
      status: 'available',
    }],
    slots: [{
      id: 'slot1',
      parking_lot_id: 'lot1',
      status: 'available',
      price_multiplier: 1.5,
    }],
    bookings: [],
    payments: [],
    notifications: [],
    offers: [{
      id: 'offer-1',
      code: 'WELCOME20',
      title: '20% off',
      description: 'Save on your booking',
      discount_type: 'percentage',
      discount_value: 20,
      min_amount: 5,
      max_discount: 10,
      parking_lot_id: null,
      usage_limit: 10,
      used_count: 0,
      valid_from: null,
      valid_until: '2099-01-01 00:00:00',
      is_active: 1,
    }],
  };

  const query = async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();

    if (text.startsWith('SELECT id FROM vehicles')) {
      return [state.vehicles.filter((row) =>
        row.id === params[0] && row.user_id === params[1]), []];
    }
    if (text.startsWith('SELECT name, hourly_rate')) {
      const lot = state.lots.find((row) => row.id === params[0] &&
        row.is_active === 1 && row.status !== 'closed');
      return [lot ? [{
        name: lot.name,
        hourly_rate: lot.hourly_rate,
        daily_rate: lot.daily_rate,
        available_slots: lot.available_slots,
        open_time: lot.open_time,
        close_time: lot.close_time,
      }] : [], []];
    }
    if (text.startsWith('SELECT id, price_multiplier')) {
      const slot = state.slots.find((row) => row.id === params[0] &&
        row.parking_lot_id === params[1] && row.status === 'available');
      return [slot ? [{ id: slot.id, price_multiplier: slot.price_multiplier }] : [], []];
    }
    if (text.startsWith('SELECT id FROM bookings WHERE parking_lot_id')) {
      const overlaps = state.bookings.filter((row) =>
        row.parking_lot_id === params[0] &&
        row.parking_slot_id === params[1] &&
        ['pending', 'confirmed', 'checked_in'].includes(row.status) &&
        row.start_time < params[2] && row.end_time > params[3]);
      return [overlaps.length ? [{ id: overlaps[0].id }] : [], []];
    }
    if (text.startsWith('UPDATE parking_slots SET status =')) {
      const slot = state.slots.find((row) => row.id === params[0] && row.status === 'available');
      if (slot) slot.status = params[1] || 'reserved';
      return [{ affectedRows: slot ? 1 : 0 }, []];
    }
    if (text.startsWith('INSERT INTO bookings')) {
      const columns = between(text, '(', ')').split(',').map((value) => value.trim());
      const row = Object.fromEntries(columns.map((column, index) => [column, params[index]]));
      state.bookings.push(row);
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('UPDATE parking_lots SET available_slots = GREATEST')) {
      const lot = state.lots.find((row) => row.id === params[0]);
      if (lot) lot.available_slots = Math.max(lot.available_slots - 1, 0);
      return [{ affectedRows: lot ? 1 : 0 }, []];
    }
    if (text.startsWith('INSERT INTO notifications')) {
      state.notifications.push({ id: params[0], userId: params[1] });
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('SELECT') && text.includes('FROM bookings WHERE id = ?')) {
      const booking = state.bookings.find((row) => row.id === params[0] &&
        (params.length === 1 || row.user_id === params[1]));
      return [booking ? [booking] : [], []];
    }
    if (text.startsWith('SELECT id, user_id, total_amount, status FROM bookings')) {
      const booking = state.bookings.find((row) => row.id === params[0]);
      return [booking ? [booking] : [], []];
    }
    if (text.startsWith('SELECT DISTINCT push_token FROM users')) {
      return [[], []];
    }
    if (text.includes('FROM offers WHERE is_active = 1')) {
      return [state.offers.filter((row) => row.is_active), []];
    }
    if (text.startsWith('SELECT id, code, title') && text.includes('WHERE code = ?')) {
      const offer = state.offers.find((row) => row.code === params[0]);
      return [offer ? [offer] : [], []];
    }
    if (text.startsWith('UPDATE offers SET used_count')) {
      const offer = state.offers.find((row) => row.code === params[0]);
      if (offer) offer.used_count += 1;
      return [{ affectedRows: offer ? 1 : 0 }, []];
    }
    if (text.startsWith('SELECT id FROM payments WHERE booking_id')) {
      const existing = state.payments.find((row) => row.booking_id === params[0] &&
        ['completed', 'pending'].includes(row.status));
      return [existing ? [{ id: existing.id }] : [], []];
    }
    if (text.startsWith('INSERT INTO payments')) {
      const row = {
        id: params[0],
        booking_id: params[1],
        user_id: params[2],
        amount: params[3],
        method: params[4],
        status: params[5],
        transaction_id: params[6],
        gateway_response: params[8],
      };
      state.payments.push(row);
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('SELECT') && text.includes('FROM payments WHERE id = ?')) {
      const payment = state.payments.find((row) => row.id === params[0] &&
        (params.length === 1 || row.user_id === params[1]));
      return [payment ? [payment] : [], []];
    }

    throw new Error(`Unexpected SQL in fake db: ${text}`);
  };

  return {
    state,
    query,
    async withTransaction(fn) {
      return fn({ query });
    },
  };
}

function between(value, open, close) {
  const start = value.indexOf(open);
  const end = value.indexOf(close, start + 1);
  return value.slice(start + 1, end);
}

test('booking and payment validation is enforced end to end', async (t) => {
  const db = createFakeDb();
  stubModule('../src/db', db);
  stubModule('../src/middleware/auth', {
    requireAuth(req, res, next) {
      req.user = { id: 'u1' };
      next();
    },
    hashToken: () => '',
  });
  stubModule('../src/config/stripe', null);

  const { errorHandler } = require('../src/middleware/errorHandler');
  const bookings = require('../src/routes/bookings');
  const payments = require('../src/routes/payments');
  const offers = require('../src/routes/offers');
  const app = express();
  app.use(express.json());
  app.use('/bookings', bookings);
  app.use('/payments', payments);
  app.use('/offers', offers);
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const post = async (path, body) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  const future = new Date(Date.now() + 60 * 60 * 1000);
  const futureEnd = new Date(future.getTime() + 90 * 60 * 1000);

  const past = await post('/bookings', {
    parkingLotId: 'lot1',
    parkingSlotId: 'slot1',
    vehicleId: 'v-owned',
    startTime: '2020-01-01T10:00:00Z',
    endTime: '2020-01-01T11:00:00Z',
  });
  assert.equal(past.status, 400);
  assert.equal(db.state.bookings.length, 0);

  const foreignVehicle = await post('/bookings', {
    parkingLotId: 'lot1',
    parkingSlotId: 'slot1',
    vehicleId: 'someone-elses',
    startTime: future.toISOString(),
    endTime: futureEnd.toISOString(),
  });
  assert.equal(foreignVehicle.status, 400);
  assert.match(foreignVehicle.body.message, /Vehicle does not belong/);

  const created = await post('/bookings', {
    parkingLotId: 'lot1',
    parkingSlotId: 'slot1',
    vehicleId: 'v-owned',
    startTime: future.toISOString(),
    endTime: futureEnd.toISOString(),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.totalAmount, 7.88, 'slot price multiplier is applied');
  const bookingId = created.body.data.id;

  const overlap = await post('/bookings', {
    parkingLotId: 'lot1',
    parkingSlotId: 'slot1',
    vehicleId: 'v-owned',
    startTime: future.toISOString(),
    endTime: futureEnd.toISOString(),
  });
  assert.equal(overlap.status, 409);
  assert.equal(db.state.bookings.length, 1);

  const missingToken = await post('/payments', {
    bookingId,
    method: 'upi',
  });
  assert.equal(missingToken.status, 400);
  assert.match(missingToken.body.message, /gateway token/);

  const tokenWithoutGateway = await post('/payments', {
    bookingId,
    method: 'credit_card',
    gatewayToken: 'pm_test',
  });
  assert.equal(tokenWithoutGateway.status, 503);

  const cash = await post('/payments', { bookingId, method: 'cash' });
  assert.equal(cash.status, 201);
  assert.equal(cash.body.data.status, 'pending', 'cash cannot be auto-confirmed');

  const duplicate = await post('/payments', { bookingId, method: 'cash' });
  assert.equal(duplicate.status, 409);
  assert.equal(db.state.payments.length, 1);

  const listed = await fetch(`${base}/offers`);
  const listedBody = await listed.json();
  assert.equal(listed.status, 200);
  assert.equal(listedBody.data.length, 1);
  assert.equal(listedBody.data[0].code, 'WELCOME20');

  const validated = await post('/offers/validate', {
    code: 'welcome20',
    amount: 10,
  });
  assert.equal(validated.status, 200);
  assert.equal(validated.body.data.discountAmount, 2);
  assert.equal(validated.body.data.totalAmount, 8);

  const discountedStart = new Date(future.getTime() + 3 * 60 * 60 * 1000);
  const discountedEnd = new Date(discountedStart.getTime() + 90 * 60 * 1000);
  const withOffer = await post('/bookings', {
    parkingLotId: 'lot1',
    vehicleId: 'v-owned',
    startTime: discountedStart.toISOString(),
    endTime: discountedEnd.toISOString(),
    offerCode: 'welcome20',
  });
  assert.equal(withOffer.status, 201);
  assert.equal(withOffer.body.data.discountAmount, 1.05);
  assert.equal(withOffer.body.data.totalAmount, 4.2);
  assert.equal(db.state.offers[0].used_count, 1, 'redeemed code usage is tracked');

  const invalidOffer = await post('/bookings', {
    parkingLotId: 'lot1',
    vehicleId: 'v-owned',
    startTime: discountedStart.toISOString(),
    endTime: discountedEnd.toISOString(),
    offerCode: 'DOES-NOT-EXIST',
  });
  assert.equal(invalidOffer.status, 400);
  assert.equal(db.state.bookings.length, 2);
  assert.equal(db.state.offers[0].used_count, 1);

  db.state.lots[0].open_time = '08:00:00';
  db.state.lots[0].close_time = '18:00:00';
  const outsideStart = new Date();
  outsideStart.setDate(outsideStart.getDate() + 1);
  outsideStart.setHours(20, 0, 0, 0);
  const outsideEnd = new Date(outsideStart.getTime() + 60 * 60 * 1000);
  const outsideHours = await post('/bookings', {
    parkingLotId: 'lot1',
    vehicleId: 'v-owned',
    startTime: outsideStart.toISOString(),
    endTime: outsideEnd.toISOString(),
  });
  assert.equal(outsideHours.status, 400);
  assert.match(outsideHours.body.message, /open from 08:00–18:00/);

  db.state.lots[0].open_time = null;
  db.state.lots[0].close_time = null;
  const openAllDay = await post('/bookings', {
    parkingLotId: 'lot1',
    vehicleId: 'v-owned',
    startTime: outsideStart.toISOString(),
    endTime: outsideEnd.toISOString(),
  });
  assert.equal(openAllDay.status, 201);
});
