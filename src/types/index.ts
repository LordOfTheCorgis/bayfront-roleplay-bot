import {
	ChatInputCommandInteraction,
	Client,
	Collection,
	SlashCommandBuilder,
} from "discord.js";

export interface ApplicationAnswers {
	// Modal 1
	discordNameAndId: string;
	steamHex: string;
	rpName: string;
	dateOfBirth: string;
	timezone: string;
	// Modal 2
	whyJoin: string;
	rpMeaning: string;
	creativeScene: string;
	goals: string;
	contentCreators: string;
	// Acknowledgement
	acknowledged: boolean;
}

export type Verdict = "ACCEPT" | "DENY" | "BORDERLINE";

export interface GeminiReview {
	score: number;
	verdict: Verdict;
	summary: string;
	red_flags: string[];
	strengths: string[];
}

export interface PendingApplication {
	answers: Partial<ApplicationAnswers>;
	expiryTimeout: ReturnType<typeof setTimeout>;
}

export interface Command {
	data: SlashCommandBuilder;
	execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

export interface Event {
	name: string;
	once: boolean;
	execute: (...args: unknown[]) => Promise<void> | void;
}

export interface BotClient extends Client {
	commands: Collection<string, Command>;
}
