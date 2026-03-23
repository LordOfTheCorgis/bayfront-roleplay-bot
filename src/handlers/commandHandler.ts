import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BotClient, Command } from "../types/index.js";
import * as logger from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function loadCommands(client: BotClient): Promise<void> {
	const distCommandsPath = path.resolve(__dirname, "../../dist/commands");
	const srcCommandsPath = path.resolve(__dirname, "../commands");

	// Prefer compiled files in production, but fall back to TS source for tsx dev mode.
	const commandDir = fs.existsSync(distCommandsPath)
		? distCommandsPath
		: srcCommandsPath;
	const extension = fs.existsSync(distCommandsPath) ? ".js" : ".ts";

	if (!fs.existsSync(commandDir)) {
		logger.warn(`Command directory not found: ${commandDir}`);
		return;
	}

	const commandFiles = fs
		.readdirSync(commandDir)
		.filter((file) => file.endsWith(extension));

	for (const file of commandFiles) {
		const filePath = path.join(commandDir, file);
		const moduleUrl = pathToFileURL(filePath).href;
		const commandModule = (await import(moduleUrl)) as Partial<Command>;

		if (
			commandModule.data !== undefined &&
			commandModule.execute !== undefined
		) {
			client.commands.set(commandModule.data.name, commandModule as Command);
			logger.success(`Loaded command: ${commandModule.data.name}`);
			continue;
		}

		logger.warn(`Skipped command file without data/execute: ${file}`);
	}
}
