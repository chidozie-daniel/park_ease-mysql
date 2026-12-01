-- Park Ease database schema
-- Run via: npm run db:setup
-- Requires MySQL running locally with the DB_USER/DB_PASSWORD from .env

CREATE DATABASE IF NOT EXISTS park_ease
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE park_ease;

CREATE TABLE IF NOT EXISTS users (
  id            CHAR(36) PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(190) NOT NULL UNIQUE,
  phone         VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  profile_image VARCHAR(500) NULL,
  role          ENUM('user','admin') NOT NULL DEFAULT 'user',
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  push_token    VARCHAR(500) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS parking_lots (
  id              CHAR(36) PRIMARY KEY,
  name            VARCHAR(150) NOT NULL,
  address         VARCHAR(300) NOT NULL,
  latitude        DECIMAL(10,7) NOT NULL,
  longitude       DECIMAL(10,7) NOT NULL,
  type            ENUM('indoor','outdoor','covered','underground') NOT NULL DEFAULT 'indoor',
  total_slots     INT NOT NULL DEFAULT 0,
  available_slots INT NOT NULL DEFAULT 0,
  hourly_rate     DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  daily_rate      DECIMAL(10,2) NULL,
  description     TEXT NULL,
  amenities       JSON NULL,
  status          ENUM('available','full','closed') NOT NULL DEFAULT 'available',
  open_time       TIME NULL,
  close_time      TIME NULL,
  image_url       VARCHAR(500) NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  owner_id        CHAR(36) NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_lots_status (is_active, status),
  INDEX idx_lots_owner (owner_id),
  CONSTRAINT fk_lots_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS parking_slots (
  id              CHAR(36) PRIMARY KEY,
  parking_lot_id  CHAR(36) NOT NULL,
  slot_number     VARCHAR(20) NOT NULL,
  type            ENUM('regular','ev','handicap','premium','motorcycle') NOT NULL DEFAULT 'regular',
  status          ENUM('available','occupied','reserved','maintenance') NOT NULL DEFAULT 'available',
  price_multiplier DECIMAL(3,2) NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_slot_lot_number (parking_lot_id, slot_number),
  CONSTRAINT fk_slots_lot FOREIGN KEY (parking_lot_id)
    REFERENCES parking_lots (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vehicles (
  id             CHAR(36) PRIMARY KEY,
  user_id        CHAR(36) NOT NULL,
  type           ENUM('car','bike','scooter','truck') NOT NULL,
  brand          VARCHAR(80) NULL,
  model          VARCHAR(80) NULL,
  color          VARCHAR(50) NULL,
  license_plate  VARCHAR(20) NOT NULL,
  is_default     TINYINT(1) NOT NULL DEFAULT 0,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_vehicles_user (user_id),
  CONSTRAINT fk_vehicles_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
  id              CHAR(36) PRIMARY KEY,
  user_id         CHAR(36) NOT NULL,
  parking_lot_id  CHAR(36) NOT NULL,
  parking_slot_id CHAR(36) NULL,
  vehicle_id      CHAR(36) NULL,
  start_time      DATETIME NOT NULL,
  end_time        DATETIME NOT NULL,
  total_amount    DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  discount_amount DECIMAL(10,2) NULL,
  status          ENUM('pending','confirmed','checked_in','checked_out','cancelled','no_show') NOT NULL DEFAULT 'pending',
  qr_code         VARCHAR(255) NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_bookings_user (user_id),
  INDEX idx_bookings_status (status),
  CONSTRAINT fk_bookings_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_bookings_lot FOREIGN KEY (parking_lot_id) REFERENCES parking_lots (id),
  CONSTRAINT fk_bookings_slot FOREIGN KEY (parking_slot_id) REFERENCES parking_slots (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id               CHAR(36) PRIMARY KEY,
  booking_id       CHAR(36) NULL,
  user_id          CHAR(36) NOT NULL,
  amount           DECIMAL(10,2) NOT NULL,
  method           ENUM('credit_card','debit_card','upi','wallet','net_banking','cash') NOT NULL,
  status           ENUM('pending','completed','failed','refunded') NOT NULL DEFAULT 'pending',
  transaction_id   VARCHAR(255) NULL,
  paid_at          DATETIME NULL,
  gateway_response JSON NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_payments_user (user_id),
  CONSTRAINT fk_payments_booking FOREIGN KEY (booking_id) REFERENCES bookings (id),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS offers (
  id              CHAR(36) PRIMARY KEY,
  code            VARCHAR(40) NOT NULL UNIQUE,
  title           VARCHAR(150) NOT NULL,
  description     TEXT NULL,
  discount_type   ENUM('percentage','fixed') NOT NULL DEFAULT 'percentage',
  discount_value  DECIMAL(10,2) NOT NULL,
  min_amount      DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  max_discount    DECIMAL(10,2) NULL,
  parking_lot_id  CHAR(36) NULL,
  usage_limit     INT NULL,
  used_count      INT NOT NULL DEFAULT 0,
  valid_from      DATETIME NULL,
  valid_until     DATETIME NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_offers_active (is_active, valid_until),
  CONSTRAINT fk_offers_lot FOREIGN KEY (parking_lot_id)
    REFERENCES parking_lots (id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id         CHAR(36) PRIMARY KEY,
  user_id    CHAR(36) NOT NULL,
  type       ENUM('booking','payment','reminder','promotion','alert','system') NOT NULL DEFAULT 'system',
  title      VARCHAR(200) NOT NULL,
  body       TEXT NULL,
  is_read    TINYINT(1) NOT NULL DEFAULT 0,
  data       JSON NULL,
  campaign_id CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_user (user_id),
  INDEX idx_notifications_campaign (campaign_id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS otps (
  id         CHAR(36) PRIMARY KEY,
  email      VARCHAR(190) NOT NULL,
  purpose    ENUM('register','password_reset') NOT NULL DEFAULT 'register',
  code       VARCHAR(6) NOT NULL,
  expires_at DATETIME NOT NULL,
  used       TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otps_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS revoked_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id    CHAR(36) NULL,
  revoked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NULL,
  INDEX idx_revoked_tokens_user (user_id)
) ENGINE=InnoDB;

-- Refresh tokens are stored hashed and rotated on every use.
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          CHAR(36) PRIMARY KEY,
  user_id     CHAR(36) NOT NULL,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  revoked     TINYINT(1) NOT NULL DEFAULT 0,
  expires_at  DATETIME NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_refresh_tokens_user (user_id),
  CONSTRAINT fk_refresh_tokens_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Safe upgrade for databases created before email verification existed.
-- Existing users stay usable; newly registered users start unverified.
SET @has_email_verified = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'email_verified'
);
SET @add_column_sql = IF(
  @has_email_verified = 0,
  'ALTER TABLE users ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active',
  'SELECT 1'
);
PREPARE add_email_verified FROM @add_column_sql;
EXECUTE add_email_verified;
DEALLOCATE PREPARE add_email_verified;

SET @backfill_sql = IF(
  @has_email_verified = 0,
  'UPDATE users SET email_verified = 1',
  'SELECT 1'
);
PREPARE backfill_email_verified FROM @backfill_sql;
EXECUTE backfill_email_verified;
DEALLOCATE PREPARE backfill_email_verified;

-- Safe upgrade for databases created before operating hours existed.
-- NULL means the lot is open 24/7.
SET @has_open_time = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'parking_lots'
    AND COLUMN_NAME = 'open_time'
);
SET @add_open_time_sql = IF(
  @has_open_time = 0,
  'ALTER TABLE parking_lots ADD COLUMN open_time TIME NULL AFTER status',
  'SELECT 1'
);
PREPARE add_open_time FROM @add_open_time_sql;
EXECUTE add_open_time;
DEALLOCATE PREPARE add_open_time;

SET @has_close_time = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'parking_lots'
    AND COLUMN_NAME = 'close_time'
);
SET @add_close_time_sql = IF(
  @has_close_time = 0,
  'ALTER TABLE parking_lots ADD COLUMN close_time TIME NULL AFTER open_time',
  'SELECT 1'
);
PREPARE add_close_time FROM @add_close_time_sql;
EXECUTE add_close_time;
DEALLOCATE PREPARE add_close_time;

-- Safe upgrade for databases created before broadcast campaigns existed.
-- A NULL campaign_id means a personal notification (booking, payment, reminder).
SET @has_campaign_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'notifications'
    AND COLUMN_NAME = 'campaign_id'
);
SET @add_campaign_id_sql = IF(
  @has_campaign_id = 0,
  'ALTER TABLE notifications ADD COLUMN campaign_id CHAR(36) NULL AFTER data, ADD INDEX idx_notifications_campaign (campaign_id)',
  'SELECT 1'
);
PREPARE add_campaign_id FROM @add_campaign_id_sql;
EXECUTE add_campaign_id;
DEALLOCATE PREPARE add_campaign_id;

-- Safe upgrade for per-lot ownership. New lots record the admin who created
-- them; existing lots are attributed to the oldest active admin so they do
-- not appear unowned after the upgrade.
SET @has_owner_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'parking_lots'
    AND COLUMN_NAME = 'owner_id'
);
SET @add_owner_sql = IF(
  @has_owner_id = 0,
  'ALTER TABLE parking_lots ADD COLUMN owner_id CHAR(36) NULL AFTER is_active, ADD INDEX idx_lots_owner (owner_id), ADD CONSTRAINT fk_parking_lots_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL',
  'SELECT 1'
);
PREPARE add_owner FROM @add_owner_sql;
EXECUTE add_owner;
DEALLOCATE PREPARE add_owner;

SET @backfill_owner_sql = IF(
  @has_owner_id = 0,
  'UPDATE parking_lots SET owner_id = (SELECT id FROM users WHERE role = ''admin'' AND is_active = 1 ORDER BY created_at ASC LIMIT 1) WHERE owner_id IS NULL',
  'SELECT 1'
);
PREPARE backfill_owner FROM @backfill_owner_sql;
EXECUTE backfill_owner;
DEALLOCATE PREPARE backfill_owner;