import "dotenv/config";
import { Client, Collection, GatewayIntentBits } from "discord.js";
import { loadCommands } from "./handlers/commandHandler.js";
import { loadEvents } from "./handlers/eventHandler.js";
import { BotClient } from "./types/index.js";
import * as logger from "./utils/logger.js";

const REQUIRED_ENV_VARS = [
	"DISCORD_TOKEN",
	"CLIENT_ID",
	"GUILD_ID",
	"GEMINI_KEY",
	"STAFF_CHANNEL_ID",
	"WHITELIST_ROLE_ID",
] as const;

function validateEnvironment(): void {
	const missing = REQUIRED_ENV_VARS.filter((key) => {
		const value = process.env[key];
		return value === undefined || value.trim().length === 0;
	});

	if (missing.length > 0) {
		logger.error(
			`Missing required environment variables: ${missing.join(", ")}`,
		);
		process.exit(1);
	}
}

async function bootstrap(): Promise<void> {
	validateEnvironment();

	const client = new Client({
		intents: [
			GatewayIntentBits.Guilds,
			GatewayIntentBits.GuildMembers,
			GatewayIntentBits.GuildMessages,
		],
	}) as BotClient;

	client.commands = new Collection();

	await loadCommands(client);
	await loadEvents(client);

	const token = process.env.DISCORD_TOKEN;
	if (token === undefined) {
		throw new Error("DISCORD_TOKEN is missing after environment validation.");
	}

	await client.login(token);
}

bootstrap().catch((err: unknown) => {
	const message = err instanceof Error ? err.message : String(err);
	logger.error(`Failed to start bot: ${message}`);
	process.exit(1);
});
