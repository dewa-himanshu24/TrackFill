/**
 * The autofill profile (PROMPT.md §3.2): decrypts and encrypts sensitive fields (ADR 0014) and
 * keeps the résumé in private storage (ADR 0015). Decrypted values never leave this module except
 * in the owner's own responses.
 */
import {
  DECLINED_SELF_ID,
  emptyProfile,
  moneySchema,
  type Profile,
  type ProfileInput,
  PROFILE_LIMITS,
  type ResumeLink,
  selfIdSchema,
  type UserId,
} from '@trackfill/shared';
import type { z } from 'zod';

import type { Clock } from '../clock.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import { NotFoundError, UnauthenticatedError, ValidationError } from '../errors.ts';
import type {
  ProfileRow,
  ProfilesRepository,
  ProfileValues,
} from '../repositories/profiles-repository.ts';
import type { ObjectStorage } from '../storage/object-storage.ts';

export const RESUME_LINK_SECONDS = 5 * 60;
const PDF_MAGIC = Buffer.from('%PDF-', 'latin1');

export interface ProfileServiceDependencies {
  readonly repository: ProfilesRepository;
  readonly cipher: FieldCipher;
  readonly storage: ObjectStorage;
  readonly clock: Clock;
  readonly generateId: () => string;
}

/** Encrypted columns and the associated data each is bound to. */
type SecretField = 'currentCtc' | 'expectedCtc' | 'desiredSalary' | 'selfId';

function seal(
  deps: ProfileServiceDependencies,
  userId: UserId,
  field: SecretField,
  value: unknown,
) {
  return value === null ? null : deps.cipher.encrypt(JSON.stringify(value), `${userId}:${field}`);
}

function open<T>(
  deps: ProfileServiceDependencies,
  row: ProfileRow,
  field: SecretField,
  schema: z.ZodType<T>,
  ciphertext: string | null,
): T | null {
  if (ciphertext === null) return null;
  const plaintext = deps.cipher.decrypt(ciphertext, `${row.userId}:${field}`, row.keyVersion);
  return schema.parse(JSON.parse(plaintext));
}

function toProfile(
  deps: ProfileServiceDependencies,
  country: Profile['country'],
  row: ProfileRow | undefined,
): Profile {
  if (row === undefined) return emptyProfile(country);
  return {
    country,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    city: row.city,
    linkedinUrl: row.linkedinUrl,
    githubUrl: row.githubUrl,
    portfolioUrl: row.portfolioUrl,
    yearsOfExperience: row.yearsOfExperience,
    skills: row.skills,
    india: {
      currentCtc: open(deps, row, 'currentCtc', moneySchema, row.currentCtcEncrypted),
      expectedCtc: open(deps, row, 'expectedCtc', moneySchema, row.expectedCtcEncrypted),
      noticePeriodDays: row.noticePeriodDays,
      preferredCities: row.preferredCities,
    },
    us: {
      desiredSalary: open(deps, row, 'desiredSalary', moneySchema, row.desiredSalaryEncrypted),
      workAuthorization: row.workAuthorization,
      needsSponsorship: row.needsSponsorship,
      willingToRelocate: row.willingToRelocate,
      selfId: open(deps, row, 'selfId', selfIdSchema, row.selfIdEncrypted) ?? DECLINED_SELF_ID,
    },
    resume:
      row.resumeFileName === null || row.resumeUploadedAt === null
        ? null
        : {
            fileName: row.resumeFileName,
            sizeBytes: row.resumeSizeBytes ?? 0,
            uploadedAt: row.resumeUploadedAt.toISOString(),
          },
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toValues(
  deps: ProfileServiceDependencies,
  userId: UserId,
  input: ProfileInput,
): ProfileValues {
  return {
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    city: input.city,
    linkedinUrl: input.linkedinUrl,
    githubUrl: input.githubUrl,
    portfolioUrl: input.portfolioUrl,
    yearsOfExperience: input.yearsOfExperience,
    skills: input.skills,
    noticePeriodDays: input.india.noticePeriodDays,
    preferredCities: input.india.preferredCities,
    workAuthorization: input.us.workAuthorization,
    needsSponsorship: input.us.needsSponsorship,
    willingToRelocate: input.us.willingToRelocate,
    currentCtcEncrypted: seal(deps, userId, 'currentCtc', input.india.currentCtc),
    expectedCtcEncrypted: seal(deps, userId, 'expectedCtc', input.india.expectedCtc),
    desiredSalaryEncrypted: seal(deps, userId, 'desiredSalary', input.us.desiredSalary),
    selfIdEncrypted: seal(deps, userId, 'selfId', input.us.selfId),
    keyVersion: deps.cipher.currentVersion,
  };
}

async function load(deps: ProfileServiceDependencies, userId: UserId) {
  const stored = await deps.repository.find(userId);
  if (stored === undefined) throw new UnauthenticatedError('Sign in to continue');
  return stored;
}

/** A file name safe to store and send back: no path, no control characters, ends in .pdf. */
export function cleanFileName(raw: string | undefined): string {
  const base = (raw ?? '').split(/[/\\]/u).pop() ?? '';
  const printable = Array.from(base)
    .filter((char) => char >= ' ' && char !== '\u007f')
    .join('');
  const name = printable.trim().slice(0, PROFILE_LIMITS.resumeFileName - 4);
  if (name === '') return 'resume.pdf';
  return /\.pdf$/iu.test(name) ? name : `${name}.pdf`;
}

function checkPdf(bytes: Uint8Array): void {
  if (bytes.length === 0)
    throw new ValidationError([{ path: 'body', message: 'The file is empty' }]);
  if (bytes.length > PROFILE_LIMITS.resumeBytes) {
    throw new ValidationError([{ path: 'body', message: 'The résumé must be 5 MB or smaller' }]);
  }
  if (!Buffer.from(bytes.subarray(0, PDF_MAGIC.length)).equals(PDF_MAGIC)) {
    throw new ValidationError([{ path: 'body', message: 'The résumé must be a PDF file' }]);
  }
}

async function uploadResume(
  deps: ProfileServiceDependencies,
  userId: UserId,
  upload: { readonly fileName: string | undefined; readonly bytes: Uint8Array },
): Promise<Profile> {
  checkPdf(upload.bytes);
  await load(deps, userId);
  const key = `resumes/${userId}/${deps.generateId()}.pdf`;
  await deps.storage.put(key, upload.bytes, 'application/pdf');
  try {
    const { previousKey } = await deps.repository.setResume(
      userId,
      {
        key,
        fileName: cleanFileName(upload.fileName),
        sizeBytes: upload.bytes.length,
        uploadedAt: deps.clock.now(),
      },
      deps.cipher.currentVersion,
    );
    if (previousKey !== null) await deps.storage.delete(previousKey);
  } catch (error) {
    await deps.storage.delete(key);
    throw error;
  }
  return getProfile(deps, userId);
}

async function resumeRow(deps: ProfileServiceDependencies, userId: UserId) {
  const { row } = await load(deps, userId);
  if (row?.resumeKey === undefined || row.resumeKey === null || row.resumeFileName === null) {
    throw new NotFoundError('No résumé uploaded');
  }
  return { key: row.resumeKey, fileName: row.resumeFileName };
}

async function resumeLink(deps: ProfileServiceDependencies, userId: UserId): Promise<ResumeLink> {
  const resume = await resumeRow(deps, userId);
  const url = await deps.storage.signedUrl(resume.key, {
    expiresInSeconds: RESUME_LINK_SECONDS,
    fileName: resume.fileName,
  });
  const expiresAt = new Date(deps.clock.now().getTime() + RESUME_LINK_SECONDS * 1000);
  return { url, expiresAt: expiresAt.toISOString() };
}

async function resumeFile(deps: ProfileServiceDependencies, userId: UserId) {
  const resume = await resumeRow(deps, userId);
  const object = await deps.storage.get(resume.key);
  if (object === undefined) throw new NotFoundError('No résumé uploaded');
  return { fileName: resume.fileName, bytes: object.bytes };
}

async function removeResume(deps: ProfileServiceDependencies, userId: UserId): Promise<void> {
  await load(deps, userId);
  const { previousKey } = await deps.repository.setResume(userId, null, deps.cipher.currentVersion);
  if (previousKey !== null) await deps.storage.delete(previousKey);
}

async function getProfile(deps: ProfileServiceDependencies, userId: UserId): Promise<Profile> {
  const { country, row } = await load(deps, userId);
  return toProfile(deps, country, row);
}

async function saveProfile(
  deps: ProfileServiceDependencies,
  userId: UserId,
  input: ProfileInput,
): Promise<Profile> {
  await load(deps, userId);
  const row = await deps.repository.save(userId, input.country, toValues(deps, userId, input));
  return toProfile(deps, input.country, row);
}

export function createProfileService(deps: ProfileServiceDependencies) {
  return {
    get: (userId: UserId) => getProfile(deps, userId),
    save: (userId: UserId, input: ProfileInput) => saveProfile(deps, userId, input),
    uploadResume: (
      userId: UserId,
      upload: { readonly fileName: string | undefined; readonly bytes: Uint8Array },
    ) => uploadResume(deps, userId, upload),
    resumeLink: (userId: UserId) => resumeLink(deps, userId),
    resumeFile: (userId: UserId) => resumeFile(deps, userId),
    removeResume: (userId: UserId) => removeResume(deps, userId),
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
