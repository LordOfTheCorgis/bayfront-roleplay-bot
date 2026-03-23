import { Client } from "discord.js";
import * as logger from "../utils/logger.js";

export const name = "ready";
export const once = true;

export function execute(client: Client<true>): void {
	logger.success(
		`Bot online as ${client.user.tag} in ${client.guilds.cache.size} guild(s).`,
	);
}
