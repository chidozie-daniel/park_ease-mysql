const express = require('express');
const cors = require('cors');

const { HttpError } = require('./errors');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { isOriginAllowed } = require('./config/security');
const {
  authLimiter,
  loginLimiter,
  otpLimiter,
} = require('./middleware/rateLimit');

const app = express();

app.use(cors({
  origin(origin, callback) {
    // Requests without an Origin header (mobile apps, curl, server-to-server)
    // are not subject to browser CORS rules. In development any localhost
    // port is allowed so Flutter web can use its random dev-server port.
    if (isOriginAllowed(origin)) return callback(null, true);
    return callback(new HttpError(403, 'Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
// Stripe verifies webhooks against the raw request body, so this route must
// keep the Buffer before the global JSON parser runs.
app.use('/api/v1/payments/webhook', express.raw({ type: '*/*' }));
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'park-ease-api' });
});

app.use('/api/v1/auth/login', loginLimiter);
app.use('/api/v1/auth/otp', otpLimiter);
app.use('/api/v1/auth', authLimiter);
app.use('/api/v1/auth', require('./routes/auth'));
app.use('/api/v1/users', require('./routes/users'));
app.use('/api/v1/parking', require('./routes/parking'));
app.use('/api/v1/offers', require('./routes/offers'));
app.use('/api/v1/bookings', require('./routes/bookings'));
app.use('/api/v1/vehicles', require('./routes/vehicles'));
app.use('/api/v1/payments', require('./routes/payments'));
app.use('/api/v1/notifications', require('./routes/notifications'));
app.use('/api/v1/admin', require('./routes/admin'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;