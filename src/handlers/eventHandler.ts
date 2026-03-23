import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BotClient, Event } from "../types/index.js";
import * as logger from "../utils/logger.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function loadEvents(client: BotClient): Promise<void> {
	const distEventsPath = path.resolve(__dirname, "../../dist/events");
	const srcEventsPath = path.resolve(__dirname, "../events");

	// Prefer compiled files in production, but fall back to TS source for tsx dev mode.
	const eventDir = fs.existsSync(distEventsPath)
		? distEventsPath
		: srcEventsPath;
	const extension = fs.existsSync(distEventsPath) ? ".js" : ".ts";

	if (!fs.existsSync(eventDir)) {
		logger.warn(`Event directory not found: ${eventDir}`);
		return;
	}

	const eventFiles = fs
		.readdirSync(eventDir)
		.filter((file) => file.endsWith(extension));

	for (const file of eventFiles) {
		const filePath = path.join(eventDir, file);
		const moduleUrl = pathToFileURL(filePath).href;
		const eventModule = (await import(moduleUrl)) as Partial<Event>;

		if (
			eventModule.name === undefined ||
			eventModule.once === undefined ||
			typeof eventModule.execute !== "function"
		) {
			logger.warn(`Skipped event file with invalid exports: ${file}`);
			continue;
		}

		const execute = (...args: unknown[]): void => {
			void Promise.resolve(eventModule.execute?.(...args)).catch(
				(err: unknown) => {
					const message = err instanceof Error ? err.message : String(err);
					logger.error(`Event ${eventModule.name} failed: ${message}`);
				},
			);
		};

		if (eventModule.once) {
			client.once(eventModule.name, execute);
		} else {
			client.on(eventModule.name, execute);
		}

		logger.success(`Loaded event: ${eventModule.name}`);
	}
}
