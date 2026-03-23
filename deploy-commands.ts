import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REST, Routes } from "discord.js";
import { Command } from "./src/types/index.js";
import * as logger from "./src/utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function deployCommands(): Promise<void> {
	const token = process.env.DISCORD_TOKEN;
	const clientId = process.env.CLIENT_ID;
	const guildId = process.env.GUILD_ID;

	if (token === undefined || clientId === undefined || guildId === undefined) {
		throw new Error(
			"DISCORD_TOKEN, CLIENT_ID, and GUILD_ID are required to deploy commands.",
		);
	}

	const commandsPath = path.resolve(__dirname, "src/commands");
	const commandFiles = fs
		.readdirSync(commandsPath)
		.filter((file) => file.endsWith(".ts"));

	const body: object[] = [];

	for (const file of commandFiles) {
		const moduleUrl = pathToFileURL(path.join(commandsPath, file)).href;
		const command = (await import(moduleUrl)) as Partial<Command>;

		if (command.data === undefined) {
			logger.warn(`Skipping ${file} because it does not export data.`);
			continue;
		}

		body.push(command.data.toJSON());
	}

	const rest = new REST({ version: "10" }).setToken(token);
	await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });

	logger.success(`Successfully registered ${body.length} command(s).`);
}

deployCommands().catch((err: unknown) => {
	const message = err instanceof Error ? err.message : String(err);
	logger.error(`Failed to deploy commands: ${message}`);
	process.exit(1);
});
