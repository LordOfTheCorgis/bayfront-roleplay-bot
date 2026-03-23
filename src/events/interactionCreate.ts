import { Interaction } from "discord.js";
import { BotClient } from "../types/index.js";
import { handleModal } from "../handlers/modalHandler.js";
import { handleButton } from "../interactions/buttons.js";
import * as logger from "../utils/logger.js";

export const name = "interactionCreate";
export const once = false;

export async function execute(interaction: Interaction): Promise<void> {
	if (interaction.isChatInputCommand()) {
		try {
			const client = interaction.client as BotClient;
			const command = client.commands.get(interaction.commandName);

			if (command === undefined) {
				logger.warn(`Command not found: ${interaction.commandName}`);
				return;
			}

			await command.execute(interaction);
		} catch (err: unknown) {
			const message =
				err instanceof Error ? err.message : "Unknown command error";
			logger.error(`Command interaction failed: ${message}`);

			if (interaction.replied || interaction.deferred) {
				await interaction.followUp({
					content:
						"Something went wrong while running that command. Please try again.",
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					content:
						"Something went wrong while running that command. Please try again.",
					ephemeral: true,
				});
			}
		}
		return;
	}

	if (interaction.isModalSubmit()) {
		try {
			await handleModal(interaction);
		} catch (err: unknown) {
			const message =
				err instanceof Error ? err.message : "Unknown modal error";
			logger.error(`Modal interaction failed: ${message}`);

			if (interaction.replied || interaction.deferred) {
				await interaction.followUp({
					content:
						"Your application could not be processed. Please run /apply again.",
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					content:
						"Your application could not be processed. Please run /apply again.",
					ephemeral: true,
				});
			}
		}
		return;
	}

	if (interaction.isButton()) {
		try {
			await handleButton(interaction);
		} catch (err: unknown) {
			const message =
				err instanceof Error ? err.message : "Unknown button error";
			logger.error(`Button interaction failed: ${message}`);

			if (interaction.replied || interaction.deferred) {
				await interaction.followUp({
					content: "That action could not be completed. Please try again.",
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					content: "That action could not be completed. Please try again.",
					ephemeral: true,
				});
			}
		}
	}
}
