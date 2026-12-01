require('dotenv').config();

const { assertSecureConfig } = require('./config/security');

try {
  assertSecureConfig();
} catch (error) {
  console.error(`[config] ${error.message}`);
  process.exit(1);
}

const app = require('./app');

const port = Number(process.env.PORT) || 3000;

app.listen(port, () => {
  console.log(`Park Ease API listening on http://localhost:${port}`);
});