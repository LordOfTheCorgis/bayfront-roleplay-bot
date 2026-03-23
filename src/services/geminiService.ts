import { ApplicationAnswers, GeminiReview, Verdict } from "../types/index.js";
import * as logger from "../utils/logger.js";

export class GeminiRateLimitError extends Error {
	public readonly retryAfterSeconds?: number;

	public constructor(message: string, retryAfterSeconds?: number) {
		super(message);
		this.name = "GeminiRateLimitError";
		this.retryAfterSeconds = retryAfterSeconds;
	}
}

export class GeminiUnavailableError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = "GeminiUnavailableError";
	}
}

const MAX_RETRIES = 5;
// Increased backoff for free tier: 10s base allows rate-limit window to reset.
// Flash-Lite has 1000 RPD limit (vs 250 for Flash), much better for free users.
const BASE_BACKOFF_MS = 10_000;
const DEFAULT_MODELS = ["gemini-2.5-flash-lite"] as const;

interface GeminiGenerateContentResponse {
	candidates?: Array<{
		content?: {
			parts?: Array<{
				text?: string;
			}>;
		};
	}>;
}

function stripMarkdownFences(value: string): string {
	return value
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();
}

function isVerdict(value: string): value is Verdict {
	return value === "ACCEPT" || value === "DENY" || value === "BORDERLINE";
}

function parseReview(payload: unknown): GeminiReview {
	if (typeof payload !== "object" || payload === null) {
		throw new Error("Gemini response is not a JSON object.");
	}

	const raw = payload as Record<string, unknown>;
	const { score, verdict, summary, red_flags: redFlags, strengths } = raw;

	if (
		typeof score !== "number" ||
		Number.isNaN(score) ||
		score < 0 ||
		score > 100
	) {
		throw new Error(
			'Gemini response field "score" must be a number between 0 and 100.',
		);
	}

	if (typeof verdict !== "string" || !isVerdict(verdict)) {
		throw new Error(
			'Gemini response field "verdict" must be ACCEPT, DENY, or BORDERLINE.',
		);
	}

	if (typeof summary !== "string" || summary.trim().length === 0) {
		throw new Error(
			'Gemini response field "summary" must be a non-empty string.',
		);
	}

	if (
		!Array.isArray(redFlags) ||
		!redFlags.every((item) => typeof item === "string")
	) {
		throw new Error(
			'Gemini response field "red_flags" must be a string array.',
		);
	}

	if (
		!Array.isArray(strengths) ||
		!strengths.every((item) => typeof item === "string")
	) {
		throw new Error(
			'Gemini response field "strengths" must be a string array.',
		);
	}

	return {
		score,
		verdict,
		summary,
		red_flags: redFlags,
		strengths,
	};
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

function parseRetryAfterSeconds(value: string | null): number | undefined {
	if (value === null) {
		return undefined;
	}

	const parsed = Number.parseInt(value, 10);
	if (Number.isNaN(parsed) || parsed < 0) {
		return undefined;
	}

	return parsed;
}

function calculateBackoffWithJitter(attemptNumber: number, retryAfterSeconds?: number): number {
	// If server provides Retry-After, respect it and add small jitter.
	if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
		const jitter = Math.random() * 1_000;
		return retryAfterSeconds * 1_000 + jitter;
	}

	// Exponential backoff: 10s, 20s, 40s, 80s, 160s
	const exponential = BASE_BACKOFF_MS * Math.pow(2, attemptNumber);
	// Add ±20% jitter to prevent thundering herd.
	const jitterFactor = 0.8 + Math.random() * 0.4;
	return exponential * jitterFactor;
}

function resolveModels(): string[] {
	const configured = process.env.GEMINI_MODELS;
	if (configured === undefined || configured.trim().length === 0) {
		return [...DEFAULT_MODELS];
	}

	const models = configured
		.split(",")
		.map((model) => model.trim())
		.filter((model) => model.length > 0);

	if (models.length === 0) {
		return [...DEFAULT_MODELS];
	}

	return models;
}

function buildLocalFallbackReview(answers: ApplicationAnswers): GeminiReview {
	const longAnswers = [
		answers.whyJoin,
		answers.rpMeaning,
		answers.creativeScene,
		answers.goals,
		answers.contentCreators,
	];

	const totalChars = longAnswers.reduce((sum, answer) => sum + answer.length, 0);
	const averageChars = totalChars / longAnswers.length;

	let score = 55;
	if (averageChars >= 320) {
		score += 30;
	} else if (averageChars >= 220) {
		score += 20;
	} else if (averageChars >= 140) {
		score += 10;
	} else if (averageChars < 80) {
		score -= 20;
	}

	const shortAnswerCount = longAnswers.filter((answer) => answer.trim().length < 60).length;
	if (shortAnswerCount >= 2) {
		score -= 20;
	}

	const clampedScore = Math.max(0, Math.min(100, score));
	const verdict: GeminiReview["verdict"] = clampedScore >= 75
		? "ACCEPT"
		: clampedScore <= 45
			? "DENY"
			: "BORDERLINE";

	const redFlags: string[] = [];
	const strengths: string[] = [];

	if (shortAnswerCount >= 1) {
		redFlags.push("One or more answers were very short and may lack depth.");
	}

	if (averageChars >= 220) {
		strengths.push("Applicant provided detailed answers across core RP questions.");
	}

	if (answers.rpMeaning.toLowerCase().includes("character")) {
		strengths.push("Demonstrates some understanding of staying in-character.");
	}

	return {
		score: clampedScore,
		verdict,
		summary:
			"Automated fallback review was used because Gemini was temporarily unavailable in this environment. Please treat this result as a preliminary signal and perform manual staff review.",
		red_flags: redFlags,
		strengths,
	};
}

async function requestReviewFromModel(
	model: string,
	geminiKey: string,
	prompt: string,
): Promise<GeminiReview> {
	for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
		try {
			const response = await fetch(
				`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						contents: [
							{
								role: "user",
								parts: [{ text: prompt }],
							},
						],
						generationConfig: {
							responseMimeType: "application/json",
							temperature: 0.2,
						},
					}),
				},
			);

			if (response.status === 429) {
				const retryAfterSeconds = parseRetryAfterSeconds(
					response.headers.get("retry-after"),
				);

				logger.warn(
					`Gemini ${model} rate-limited (attempt ${attempt + 1}/${MAX_RETRIES + 1})`,
				);

				if (attempt < MAX_RETRIES) {
					const backoffMs = calculateBackoffWithJitter(attempt, retryAfterSeconds);
					logger.info(`Backing off ${backoffMs}ms before retry...`);
					await new Promise((resolve) => setTimeout(resolve, backoffMs));
					continue;
				}
				throw new GeminiRateLimitError(
					`Gemini rate limit after ${MAX_RETRIES + 1} attempts for model ${model}.`,
				);
			}

			if (!response.ok) {
				const errorText = await response.text();
				logger.error(
					`Gemini ${model} error: status ${response.status}, body: ${errorText}`,
				);
				throw new GeminiUnavailableError(
					`Gemini API request failed for ${model} with status ${response.status}.`,
				);
			}

			const data = (await response.json()) as GeminiGenerateContentResponse;
			const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text;

			if (responseText === undefined || responseText.trim().length === 0) {
				logger.warn(`Gemini ${model} returned empty response; full API response: ${JSON.stringify(data)}`);
				throw new GeminiUnavailableError(
					`Gemini API returned an empty review response for ${model}.`,
				);
			}

			logger.info(`Gemini ${model} raw response: ${responseText}`);

			const cleanJson = stripMarkdownFences(responseText);
			logger.info(`Gemini ${model} cleaned JSON: ${cleanJson}`);

			let parsed: unknown;
			try {
				parsed = JSON.parse(cleanJson);
			} catch (parseErr: unknown) {
				const errMsg = parseErr instanceof Error ? parseErr.message : String(parseErr);
				logger.error(`JSON parse failed: ${errMsg}, input was: ${cleanJson}`);
				throw new GeminiUnavailableError(
					`Gemini response was not valid JSON for ${model}.`,
				);
			}

			logger.info(`Gemini ${model} parsed object: ${JSON.stringify(parsed)}`);

			const review = parseReview(parsed);
			logger.success(`Gemini ${model} review successful: ${review.verdict} (${review.score}/100)`);
			return review;
		} catch (err: unknown) {
			if (err instanceof GeminiRateLimitError || err instanceof GeminiUnavailableError) {
				throw err;
			}

			const errMsg = err instanceof Error ? err.message : String(err);
			logger.error(`Unexpected error from Gemini ${model}: ${errMsg}`);
			throw err;
		}
	}

	throw new GeminiUnavailableError(
		`Gemini review failed after retries for model ${model}.`,
	);
}

export async function reviewApplication(
	answers: ApplicationAnswers,
): Promise<GeminiReview> {
	const geminiKey = process.env.GEMINI_KEY;
	if (geminiKey === undefined || geminiKey.length === 0) {
		throw new Error("GEMINI_KEY is missing.");
	}

	const prompt = [
		"You are a strict but fair whitelist reviewer for Bay Front Roleplay, a serious FiveM roleplay server. Your job is to evaluate applications and determine if the applicant is a good fit for a serious RP environment. Look for red flags such as: very short answers, lack of RP knowledge, unprofessional attitude, or failure to understand server rules. Reward detailed, thoughtful, and passionate answers. Be thorough.",
		"",
		"Respond in pure JSON only. No markdown, no backticks, no explanation, no preamble.",
		"Expected schema:",
		'{"score":0-100,"verdict":"ACCEPT|DENY|BORDERLINE","summary":"2-3 sentence summary","red_flags":["..."],"strengths":["..."]}',
		"",
		"Application payload:",
		JSON.stringify(answers),
	].join("\n");

	const models = resolveModels();
	let lastError: Error | undefined;

	for (const model of models) {
		try {
			return await requestReviewFromModel(model, geminiKey, prompt);
		} catch (err: unknown) {
			if (err instanceof Error) {
				lastError = err;
				continue;
			}

			lastError = new Error(String(err));
		}
	}

	const allowFallback = process.env.GEMINI_ALLOW_FALLBACK === "true";

	if (allowFallback) {
		logger.warn(
			"All Gemini models exhausted; using local fallback review. This should only happen in dev/test.",
		);
		return buildLocalFallbackReview(answers);
	}

	if (lastError !== undefined) {
		throw lastError;
	}

	throw new GeminiUnavailableError("Gemini review failed for all configured models.");
}
