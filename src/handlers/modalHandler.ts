import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ModalSubmitInteraction,
} from "discord.js";
import {
	ACK_EXPIRY,
	PENDING_EXPIRY,
	pendingApplications,
} from "../utils/constants.js";
import { ApplicationAnswers } from "../types/index.js";

export async function handleModal(
	interaction: ModalSubmitInteraction,
): Promise<void> {
	if (interaction.customId === "bfr_apply_1") {
		const answers: Partial<ApplicationAnswers> = {
			discordNameAndId: interaction.fields
				.getTextInputValue("discord_name_id")
				.trim(),
			steamHex: interaction.fields.getTextInputValue("steam_hex").trim(),
			rpName: interaction.fields.getTextInputValue("rp_name").trim(),
			dateOfBirth: interaction.fields
				.getTextInputValue("date_of_birth")
				.trim(),
			timezone: interaction.fields.getTextInputValue("timezone").trim(),
		};

		const expiryTimeout = setTimeout(() => {
			pendingApplications.delete(interaction.user.id);
		}, PENDING_EXPIRY);

		pendingApplications.set(interaction.user.id, { answers, expiryTimeout });

		const continueRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`bfr_open_2_${interaction.user.id}`)
				.setLabel("Continue to Part 2")
				.setStyle(ButtonStyle.Primary),
		);

		// Discord does not allow opening a second modal directly from a modal submit,
		// so we hand off to a button that can safely trigger the next modal.
		const part1Message = {
			flags: 32768, // IS_COMPONENTS_V2
			components: [
				{
					type: 17, // CONTAINER
					accent_color: 0x57f287, // Green for progress
					components: [
						{
							type: 10, // TEXT_DISPLAY
							content: `# ✅ Part 1 Complete\n\n**Great job!** Your information has been saved.`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `Now click the button below to answer the remaining questions about your roleplay experience and goals.`,
						},
						{
							type: 14, // SEPARATOR
							divider: false,
							spacing: 2,
						},
					],
				},
				continueRow as any,
			],
		};

		await interaction.reply(part1Message as any);
		return;
	}

	if (interaction.customId === "bfr_apply_2") {
		const pending = pendingApplications.get(interaction.user.id);

		if (pending === undefined) {
			await interaction.reply({
				content: "Your session expired. Please run /apply again.",
				ephemeral: true,
			});
			return;
		}

		clearTimeout(pending.expiryTimeout);

		const mergedAnswers: Partial<ApplicationAnswers> = {
			...pending.answers,
			whyJoin: interaction.fields.getTextInputValue("why_join").trim(),
			rpMeaning: interaction.fields.getTextInputValue("rp_meaning").trim(),
			creativeScene: interaction.fields
				.getTextInputValue("creative_scene")
				.trim(),
			goals: interaction.fields.getTextInputValue("goals").trim(),
			contentCreators: interaction.fields
				.getTextInputValue("content_creators")
				.trim(),
		};

		pendingApplications.delete(interaction.user.id);

		const acknowledgeRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`bfr_ack_yes_${interaction.user.id}`)
				.setLabel("Yes, I understand")
				.setStyle(ButtonStyle.Success),
			new ButtonBuilder()
				.setCustomId(`bfr_ack_no_${interaction.user.id}`)
				.setLabel("No, cancel")
				.setStyle(ButtonStyle.Danger),
		);

		const acknowledgeMessage = {
			flags: 32768, // IS_COMPONENTS_V2
			components: [
				{
					type: 17, // CONTAINER
					accent_color: 0xfaa61a, // Orange/Yellow for attention
					components: [
						{
							type: 10, // TEXT_DISPLAY
							content: `# 📋 Final Step - Important Information\n\n**Before you can finalize your application, we need your confirmation:**`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `## Interview Requirement\n\nIf your application is **accepted**, you will be required to participate in an **interview process** before receiving full whitelist access. This ensures we have the best community fit.\n\n**Do you understand and agree to this requirement?**`,
						},
						{
							type: 14, // SEPARATOR
							divider: true,
							spacing: 1,
						},
					],
				},
				acknowledgeRow as any,
			],
		};

		await interaction.reply(acknowledgeMessage as any);

		const expiryTimeout = setTimeout(() => {
			pendingApplications.delete(interaction.user.id);
		}, ACK_EXPIRY);

		pendingApplications.set(interaction.user.id, {
			answers: mergedAnswers,
			expiryTimeout,
		});
	}
}
