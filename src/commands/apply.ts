import {
	ActionRowBuilder,
	ChatInputCommandInteraction,
	ModalBuilder,
	SlashCommandBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";
import { COOLDOWN_DURATION, cooldowns } from "../utils/constants.js";

export const data = new SlashCommandBuilder()
	.setName("apply")
	.setDescription("Submit a whitelist application for Bay Front Roleplay");

export async function execute(
	interaction: ChatInputCommandInteraction,
): Promise<void> {
	const userId = interaction.user.id;
	const lastAppliedAt = cooldowns.get(userId);

	if (
		lastAppliedAt !== undefined &&
		Date.now() - lastAppliedAt < COOLDOWN_DURATION
	) {
		const nextApplyUnix = Math.floor(
			(lastAppliedAt + COOLDOWN_DURATION) / 1000,
		);
		await interaction.reply({
			content: `You have already applied. You can apply again <t:${nextApplyUnix}:R>.`,
			ephemeral: true,
		});
		return;
	}

	const modal = new ModalBuilder()
		.setCustomId("bfr_apply_1")
		.setTitle("Bay Front Roleplay - Part 1 of 2");

	const discordNameAndId = new TextInputBuilder()
		.setCustomId("discord_name_id")
		.setLabel("Discord Name & ID")
		.setStyle(TextInputStyle.Short)
		.setRequired(true);

	const steamHex = new TextInputBuilder()
		.setCustomId("steam_hex")
		.setLabel("Steam Hex")
		.setStyle(TextInputStyle.Short)
		.setRequired(true);

	const rpName = new TextInputBuilder()
		.setCustomId("rp_name")
		.setLabel("Bay Front Roleplay Name")
		.setStyle(TextInputStyle.Short)
		.setRequired(true);

	const dateOfBirth = new TextInputBuilder()
		.setCustomId("date_of_birth")
		.setLabel("Date of Birth (MM/DD/YYYY)")
		.setStyle(TextInputStyle.Short)
		.setRequired(true);

	const timezone = new TextInputBuilder()
		.setCustomId("timezone")
		.setLabel("Timezone (e.g., EST, PST, UTC)")
		.setStyle(TextInputStyle.Short)
		.setRequired(true);

	modal.addComponents(
		new ActionRowBuilder<TextInputBuilder>().addComponents(discordNameAndId),
		new ActionRowBuilder<TextInputBuilder>().addComponents(steamHex),
		new ActionRowBuilder<TextInputBuilder>().addComponents(rpName),
		new ActionRowBuilder<TextInputBuilder>().addComponents(dateOfBirth),
		new ActionRowBuilder<TextInputBuilder>().addComponents(timezone),
	);

	await interaction.showModal(modal);
}
