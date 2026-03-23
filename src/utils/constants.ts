import { PendingApplication } from "../types/index.js";

export const COLORS = {
	ACCEPT: 0x57f287,
	DENY: 0xed4245,
	BORDERLINE: 0xfee75c,
	DEFAULT: 0x5865f2,
} as const;

export const COOLDOWN_DURATION = 86_400_000;
export const PENDING_EXPIRY = 600_000;
export const ACK_EXPIRY = 300_000;

// Tracks userId -> timestamp of last application submission.
export const cooldowns = new Map<string, number>();

// Temporary storage for modal answers between application steps.
export const pendingApplications = new Map<string, PendingApplication>();
