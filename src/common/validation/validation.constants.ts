import { Transform } from 'class-transformer';

/**
 * Shared validation regex patterns and length limits across Kudicart-backend DTOs.
 */
export const VALIDATION_PATTERNS = {
  /** Indian 10-digit mobile number with optional +91 / 91 / 0 prefix */
  INDIAN_PHONE: /^(\+?91[\-\s]?|0)?[6-9]\d{9}$/,
  /** General phone (10-15 digits, optional + and separators) for international/legacy contacts */
  GENERAL_PHONE: /^\+?[0-9][0-9\s\-]{7,18}[0-9]$/,
  /** 6-digit Indian PIN code (cannot start with 0) */
  INDIAN_PINCODE: /^[1-9][0-9]{5}$/,
  /** 4 to 6 digit numeric OTP */
  OTP_4_TO_6: /^\d{4,6}$/,
  /** 6 digit numeric OTP */
  OTP_6: /^\d{6}$/,
  /** 15-character Indian GSTIN */
  GSTIN: /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  /** 11-character Indian IFSC code */
  IFSC: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  /** UPI ID (handle@bank) */
  UPI_ID: /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/,
  /** Bank account number (9-18 digits) */
  BANK_ACCOUNT: /^\d{9,18}$/,
  /** Hex color (#RRGGBB or #RGB) */
  HEX_COLOR: /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/,
  /** URL slug (lowercase alphanumeric + hyphens) */
  SLUG: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  /** Coupon / promo code */
  COUPON_CODE: /^[A-Z0-9_-]{3,50}$/i,
  /** PAN card number */
  PAN: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  /** Aadhaar 12-digit number (with optional spaces) */
  AADHAAR: /^(\d{4}\s?\d{4}\s?\d{4})$/,
  /** DD/MM/YYYY date format */
  DOB_DDMMYYYY: /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/,
  /** YYYY-MM-DD date key */
  DATE_YYYYMMDD: /^\d{4}-\d{2}-\d{2}$/,
  /** HH:MM 24h time */
  TIME_HHMM: /^([01]\d|2[0-3]):[0-5]\d$/,
} as const;

export const VALIDATION_LIMITS = {
  ID_MAX: 128,
  SHORT_TEXT_MAX: 100,
  NAME_MAX: 120,
  EMAIL_MAX: 255,
  PHONE_MAX: 20,
  ADDRESS_MAX: 255,
  DESCRIPTION_MAX: 2000,
  NOTE_MAX: 500,
  URL_MAX: 2048,
  SEARCH_MAX: 100,
  TOKEN_MAX: 4096,
} as const;

/**
 * Trims string values during class-transformer DTO transformation.
 */
export function Trim(): PropertyDecorator {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}
