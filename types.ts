export enum UserTier {
  FREE = 'FREE',
  PRO = 'PRO',
  ADMIN = 'ADMIN'
}

export interface UserProfile {
  email: string;
  name: string;
  photoURL?: string;
  tier: UserTier;
  licenseKey?: string;
  proExpiresAt?: string; // ISO String, when the PRO status expires (for shared codes)
}

export interface TranscriptLine {
  id: string;
  timestamp: string; // MM:SS
  seconds: number;
  speaker: string;
  content: string;
}

export interface License {
  key: string;
  hash: string;
  boundEmail: string | null;
  expiryDate: string; // ISO String
  type: '1_MONTH' | '3_MONTH' | 'LIFETIME' | 'MONTHLY_SHARED';
  isShared?: boolean; // If true, multiple people can use it
  createdAt: string;
}

export interface AppConfig {
  enableTimestamps: boolean;
  enableDiarization: boolean;
  knownSpeakers: string; // Comma separated
}

export interface UploadedFile {
  file: File;
  previewUrl: string;
  duration: number;
  type: 'audio' | 'video';
}