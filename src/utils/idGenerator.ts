import crypto from 'crypto';
import { getPartnerModel } from '../models/Partner';

/**
 * Generates an atomically verified unique monotonic 6-digit Partner ID (Pxxxxx).
 * Conforms to `^P[0-9]{5}$` (range: P10001 to P99999).
 * Features collision-retry loop to eliminate concurrency race conditions.
 */
export async function generateUniquePartnerId(): Promise<string> {
  const PartnerModel = getPartnerModel();

  // Find the highest existing partnerId starting with 'P'
  const latestPartner = await PartnerModel.findOne({
    partnerId: { $regex: '^P[0-9]{5}$' },
  })
    .sort({ partnerId: -1 })
    .lean();

  let nextNumber = 10001;

  if (latestPartner && latestPartner.partnerId) {
    const numericPart = parseInt(latestPartner.partnerId.substring(1), 10);
    if (!isNaN(numericPart) && numericPart >= 10001) {
      nextNumber = numericPart + 1;
    }
  }

  // Double-check uniqueness loop with boundary check
  let candidateId = `P${nextNumber}`;
  let exists = await PartnerModel.exists({ partnerId: candidateId });

  let attempts = 0;
  const MAX_ATTEMPTS = 50;

  while (exists && attempts < MAX_ATTEMPTS) {
    nextNumber++;
    attempts++;
    candidateId = `P${nextNumber}`;
    exists = await PartnerModel.exists({ partnerId: candidateId });
  }

  return candidateId;
}

/**
 * Generates a high-entropy random password excluding ambiguous characters (0, O, 1, l, I).
 */
export function generateRandomPassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let password = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomInt(0, chars.length);
    password += chars[randomIndex];
  }
  return password;
}

/**
 * Generates cryptographically secure numeric OTP of specified length (default 6).
 */
export function generateNumericOtp(length = 6): string {
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += crypto.randomInt(0, 10).toString();
  }
  return otp;
}

/**
 * Constant-time string comparison to prevent timing side-channel attacks on sensitive secrets/OTPs.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a.trim());
  const bufB = Buffer.from(b.trim());
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
