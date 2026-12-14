import { z } from 'zod';
import { IsoDateTime, Version } from './common.js';

export const PaymentAccountInput = z.object({
  bankBin: z.string().regex(/^\d{6}$/, 'bankBin gồm 6 chữ số'),
  accountNumber: z.string().regex(/^[0-9A-Za-z]{4,30}$/, 'Số tài khoản không hợp lệ'),
  accountName: z.string().trim().min(1).max(100),
});
export type PaymentAccountInput = z.infer<typeof PaymentAccountInput>;

export const PaymentAccount = z.object({
  bankBin: z.string(),
  bankShortName: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
  updatedAt: IsoDateTime,
});
export type PaymentAccount = z.infer<typeof PaymentAccount>;

export const UserStatus = z.enum(['ACTIVE', 'DELETED']);

export const Me = z.object({
  uid: z.string(),
  fullName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  avatarPath: z.string().nullable(),
  paymentAccount: PaymentAccount.nullable(),
  status: UserStatus,
  version: Version,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Me = z.infer<typeof Me>;

export const BootstrapMeRequest = z.object({
  fullName: z.string().trim().min(1).max(100).optional(),
});
export type BootstrapMeRequest = z.infer<typeof BootstrapMeRequest>;

export const UpdateMeRequest = z
  .object({
    fullName: z.string().trim().min(1).max(100).optional(),
    phone: z
      .string()
      .regex(/^0\d{9,10}$/, 'Số điện thoại không hợp lệ')
      .nullable()
      .optional(),
    avatarPath: z.string().max(300).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Cần ít nhất một trường' });
export type UpdateMeRequest = z.infer<typeof UpdateMeRequest>;

export const Bank = z.object({
  bin: z.string(),
  shortName: z.string(),
  name: z.string(),
  logo: z.string().nullable(),
  transferSupported: z.boolean(),
});
export type Bank = z.infer<typeof Bank>;

export const BankList = z.object({ items: z.array(Bank), refreshedAt: IsoDateTime });
export type BankList = z.infer<typeof BankList>;

export const AvatarUploadUrlResponse = z.object({
  uploadUrl: z.string(),
  avatarPath: z.string(),
  expiresAt: IsoDateTime,
});
export type AvatarUploadUrlResponse = z.infer<typeof AvatarUploadUrlResponse>;
