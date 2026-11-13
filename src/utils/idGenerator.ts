import crypto from 'crypto';
import { getPartnerModel } from '../models/Partner';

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
    if (!isNaN(numericPart)) {
      nextNumber = numericPart + 1;
    }
  }

  // Double check uniqueness loop
  let candidateId = `P${nextNumber}`;
  let exists = await PartnerModel.exists({ partnerId: candidateId });

  while (exists) {
    nextNumber++;
    candidateId = `P${nextNumber}`;
    exists = await PartnerModel.exists({ partnerId: candidateId });
  }

  return candidateId;
}

export function generateRandomPassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let password = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomInt(0, chars.length);
    password += chars[randomIndex];
  }
  return password;
}

export function generateNumericOtp(length = 6): string {
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += crypto.randomInt(0, 10).toString();
  }
  return otp;
}
