import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_WEBHOOK_MAX_SKEW_SECONDS = 300;
const MAX_SIGNATURE_ENTRIES = 16;
const INTEGER_TIMESTAMP_RE = /^\d+$/;
const V1_SIGNATURE_RE = /^v1=([0-9a-f]{64})$/;

export type WebhookSignatureFailureReason =
	| 'missing_raw_body'
	| 'missing_signing_secret'
	| 'missing_timestamp'
	| 'invalid_timestamp'
	| 'timestamp_out_of_window'
	| 'missing_signature'
	| 'invalid_signature_format'
	| 'signature_mismatch';

export type WebhookSignatureVerificationResult =
	| { ok: true; timestamp: number }
	| { ok: false; reason: WebhookSignatureFailureReason; error: string };

export interface VerifyLusorWebhookSignatureInput {
	rawBody: string | Uint8Array | Buffer | null | undefined;
	timestampHeader: string | string[] | null | undefined;
	signatureHeader: string | string[] | null | undefined;
	signingSecret: string | null | undefined;
	nowSeconds?: number;
	maxSkewSeconds?: number;
}

function toRawBodyBuffer(rawBody: VerifyLusorWebhookSignatureInput['rawBody']): Buffer | null {
	if (Buffer.isBuffer(rawBody)) {
		return rawBody;
	}
	if (rawBody instanceof Uint8Array) {
		return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
	}
	if (typeof rawBody === 'string') {
		return Buffer.from(rawBody, 'utf8');
	}
	return null;
}

function normalizeSingleHeader(value: string | string[] | null | undefined): string | null {
	if (typeof value === 'string') {
		return value;
	}
	if (Array.isArray(value)) {
		return value.length === 1 && typeof value[0] === 'string' ? value[0] : null;
	}
	return null;
}

function normalizeSignatureHeader(value: string | string[] | null | undefined): string | null {
	if (typeof value === 'string') {
		return value;
	}
	if (Array.isArray(value)) {
		const parts = value.filter((entry): entry is string => typeof entry === 'string');
		return parts.length > 0 ? parts.join(',') : null;
	}
	return null;
}

export function verifyLusorWebhookSignature(
	input: VerifyLusorWebhookSignatureInput,
): WebhookSignatureVerificationResult {
	const { signingSecret } = input;
	if (typeof signingSecret !== 'string' || signingSecret.trim().length === 0) {
		return {
			ok: false,
			reason: 'missing_signing_secret',
			error: 'Webhook signing secret is not configured.',
		};
	}

	const rawBodyBuffer = toRawBodyBuffer(input.rawBody);
	if (rawBodyBuffer === null || rawBodyBuffer.length === 0) {
		return {
			ok: false,
			reason: 'missing_raw_body',
			error: 'Raw request body is required for webhook signature verification.',
		};
	}

	const rawTimestamp = normalizeSingleHeader(input.timestampHeader);
	if (rawTimestamp === null || rawTimestamp.trim().length === 0) {
		return {
			ok: false,
			reason: 'missing_timestamp',
			error: 'Missing lusor-timestamp header.',
		};
	}
	const timestampStr = rawTimestamp.trim();
	if (!INTEGER_TIMESTAMP_RE.test(timestampStr)) {
		return {
			ok: false,
			reason: 'invalid_timestamp',
			error: 'Invalid lusor-timestamp header.',
		};
	}
	const timestamp = Number(timestampStr);
	if (!Number.isSafeInteger(timestamp)) {
		return {
			ok: false,
			reason: 'invalid_timestamp',
			error: 'Invalid lusor-timestamp header.',
		};
	}

	const maxSkewSeconds = input.maxSkewSeconds ?? DEFAULT_WEBHOOK_MAX_SKEW_SECONDS;
	const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
	if (
		!Number.isFinite(maxSkewSeconds) ||
		maxSkewSeconds < 0 ||
		!Number.isFinite(nowSeconds) ||
		Math.abs(nowSeconds - timestamp) > maxSkewSeconds
	) {
		return {
			ok: false,
			reason: 'timestamp_out_of_window',
			error: 'Webhook timestamp is outside the allowed replay window.',
		};
	}

	const rawSignature = normalizeSignatureHeader(input.signatureHeader);
	if (rawSignature === null || rawSignature.trim().length === 0) {
		return {
			ok: false,
			reason: 'missing_signature',
			error: 'Missing lusor-signature header.',
		};
	}

	const entries = rawSignature
		.split(',')
		.map((part) => part.trim())
		.filter((part) => part.length > 0);
	if (entries.length === 0 || entries.length > MAX_SIGNATURE_ENTRIES) {
		return {
			ok: false,
			reason: 'invalid_signature_format',
			error: 'Invalid lusor-signature header.',
		};
	}

	const v1Candidates: string[] = [];
	for (const entry of entries) {
		const match = V1_SIGNATURE_RE.exec(entry);
		if (match) {
			v1Candidates.push(match[1]);
		}
	}
	if (v1Candidates.length === 0) {
		return {
			ok: false,
			reason: 'invalid_signature_format',
			error: 'No valid v1 webhook signature found.',
		};
	}

	const expectedDigest = createHmac('sha256', signingSecret)
		.update(`${timestampStr}.`, 'utf8')
		.update(rawBodyBuffer)
		.digest();

	let matched = false;
	for (const candidateHex of v1Candidates) {
		const candidateDigest = Buffer.from(candidateHex, 'hex');
		if (
			candidateDigest.length === expectedDigest.length &&
			timingSafeEqual(candidateDigest, expectedDigest)
		) {
			matched = true;
		}
	}

	if (!matched) {
		return {
			ok: false,
			reason: 'signature_mismatch',
			error: 'Invalid webhook signature.',
		};
	}

	return { ok: true, timestamp };
}
