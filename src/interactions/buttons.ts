import {
	ActionRowBuilder,
	ButtonInteraction,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";
import { postToStaffChannel } from "../services/applicationService.js";
import {
	GeminiRateLimitError,
	reviewApplication,
} from "../services/geminiService.js";
import { ApplicationAnswers } from "../types/index.js";
import {
	ACK_EXPIRY,
	cooldowns,
	pendingApplications,
} from "../utils/constants.js";
import * as logger from "../utils/logger.js";

function createComponentMessage(title: string, content: string, accentColor: number) {
	return {
		flags: 32768, // IS_COMPONENTS_V2
		components: [
			{
				type: 17, // CONTAINER
				accent_color: accentColor,
				components: [
					{
						type: 10, // TEXT_DISPLAY
						content: `# ${title}\n${content}`,
					},
				],
			},
		],
	};
}

function ensureApplicationAnswers(
	answers: Partial<ApplicationAnswers>,
): ApplicationAnswers {
	const requiredKeys: Array<keyof ApplicationAnswers> = [
		"discordNameAndId",
		"steamHex",
		"rpName",
		"dateOfBirth",
		"timezone",
		"whyJoin",
		"rpMeaning",
		"creativeScene",
		"goals",
		"contentCreators",
		"acknowledged",
	];

	for (const key of requiredKeys) {
		if (answers[key] === undefined) {
			throw new Error(`Missing required application field: ${String(key)}`);
		}
	}

	return answers as ApplicationAnswers;
}

export async function handleButton(
	interaction: ButtonInteraction,
): Promise<void> {
	const parts = interaction.customId.split("_");

	if (parts[0] === "bfr" && parts[1] === "open" && parts[2] === "2") {
		const userId = parts.slice(3).join("_");

		if (interaction.user.id !== userId) {
			await interaction.reply({
				content: "Only the original applicant can continue this application.",
				ephemeral: true,
			});
			return;
		}

		const pending = pendingApplications.get(userId);
		if (pending === undefined) {
			await interaction.reply({
				content: "Session expired. Please run /apply again.",
				ephemeral: true,
			});
			return;
		}

		const modal2 = new ModalBuilder()
			.setCustomId("bfr_apply_2")
			.setTitle("Bay Front Roleplay - Part 2 of 2");

		const whyJoin = new TextInputBuilder()
			.setCustomId("why_join")
			.setLabel("Why do you want to join Bay Front Roleplay?")
			.setStyle(TextInputStyle.Paragraph)
			.setRequired(true);

		const rpMeaning = new TextInputBuilder()
			.setCustomId("rp_meaning")
			.setLabel("What does 'Roleplay' mean to you?")
			.setStyle(TextInputStyle.Paragraph)
			.setRequired(true);

		const creativeScene = new TextInputBuilder()
			.setCustomId("creative_scene")
			.setLabel("Describe your most creative RP scene")
			.setStyle(TextInputStyle.Paragraph)
			.setRequired(true);

		const goals = new TextInputBuilder()
			.setCustomId("goals")
			.setLabel("What are your goals in Bay Front Roleplay?")
			.setStyle(TextInputStyle.Paragraph)
			.setRequired(true);

		const contentCreators = new TextInputBuilder()
			.setCustomId("content_creators")
			.setLabel("How would you act around Content Creators?")
			.setStyle(TextInputStyle.Short)
			.setRequired(true);

		modal2.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(whyJoin),
			new ActionRowBuilder<TextInputBuilder>().addComponents(rpMeaning),
			new ActionRowBuilder<TextInputBuilder>().addComponents(creativeScene),
			new ActionRowBuilder<TextInputBuilder>().addComponents(goals),
			new ActionRowBuilder<TextInputBuilder>().addComponents(contentCreators),
		);

		await interaction.showModal(modal2);
		return;
	}

	if (parts[0] === "bfr" && parts[1] === "ack") {
		const ackAction = parts[2];
		const userId = parts.slice(3).join("_");

		if (interaction.user.id !== userId) {
			await interaction.reply({
				content: "Only the original applicant can use these buttons.",
				ephemeral: true,
			});
			return;
		}

		if (ackAction === "yes") {
			const pending = pendingApplications.get(userId);

			if (pending === undefined) {
				await interaction.reply({
					content: "Session expired. Please run /apply again.",
					ephemeral: true,
				});
				return;
			}

			clearTimeout(pending.expiryTimeout);

			const completeAnswers = ensureApplicationAnswers({
				...pending.answers,
				acknowledged: true,
			});

			await interaction.deferReply({ ephemeral: true });

			try {
				const review = await reviewApplication(completeAnswers);
				logger.info(`Review successful for user ${userId}: ${review.verdict} (${review.score}/100)`);
				await postToStaffChannel(interaction, completeAnswers, review);

				pendingApplications.delete(userId);
				cooldowns.set(userId, Date.now());

			const successMessage = {
				flags: 32768, // IS_COMPONENTS_V2
				components: [
					{
						type: 17, // CONTAINER
						accent_color: 0x57f287, // Green
						components: [
							{
								type: 10, // TEXT_DISPLAY
								content: `# ✅ Application Submitted!`,
							},
							{
								type: 10, // TEXT_DISPLAY
								content: `Your application has been **successfully submitted** and is now under review by our team.`,
							},
							{
								type: 14, // SEPARATOR
								divider: true,
								spacing: 1,
							},
							{
								type: 10, // TEXT_DISPLAY
								content: `## What Happens Next?\n\n📧 **You will receive a DM** with the results of your application review\n⏱️ **Review time:** Usually within 24 hours\n🎯 **Accepted?** Interview scheduling will be sent to you\n\nStay tuned! 👀`,
							},
						],
					},
				],
			};

			await interaction.editReply(successMessage as any);
			} catch (err: unknown) {
				const expiryTimeout = setTimeout(() => {
					pendingApplications.delete(userId);
				}, ACK_EXPIRY);

				pendingApplications.set(userId, {
					answers: { ...pending.answers },
					expiryTimeout,
				});

				if (err instanceof GeminiRateLimitError) {
					logger.warn(`Gemini rate limit for user ${userId}: ${err.message}`);
					const retryHint =
						err.retryAfterSeconds !== undefined
							? ` Please wait about ${err.retryAfterSeconds} seconds and try again.`
							: " Please wait a short moment and try again.";

					await interaction.editReply(
						`⚠️ Our review service is currently busy.${retryHint}`,
					);
					return;
				}

				const errMsg = err instanceof Error ? err.message : String(err);
				logger.error(`Review failed for user ${userId}: ${errMsg}`);
				throw err;
			}
			return;
		}

		if (ackAction === "no") {
			const pending = pendingApplications.get(userId);
			if (pending !== undefined) {
				clearTimeout(pending.expiryTimeout);
				pendingApplications.delete(userId);
			}

			const cancelMessage = {
				flags: 32768, // IS_COMPONENTS_V2
				components: [
					{
						type: 17, // CONTAINER
						accent_color: 0x2f3136, // Dark gray - neutral
						components: [
							{
								type: 10, // TEXT_DISPLAY
								content: `# ⏹️ Application Cancelled`,
							},
							{
								type: 10, // TEXT_DISPLAY
								content: `Your application has been **cancelled**. No worries! You can start a new application anytime by running the \`/apply\` command again.`,
							},
							{
								type: 14, // SEPARATOR
								divider: true,
								spacing: 1,
							},
							{
								type: 10, // TEXT_DISPLAY
								content: `If you have any questions or need help, feel free to reach out to our staff team. We're here to help! 😊`,
							},
						],
					},
				],
			};

			await interaction.update(cancelMessage as Parameters<typeof interaction.update>[0]);
		}

		return;
	}

	const action = parts[0];
	const userId = parts.slice(1).join("_");

	if (action !== "accept" && action !== "deny") {
		return;
	}

	await interaction.deferReply({ ephemeral: true });

	const targetUser = await interaction.client.users.fetch(userId);

	if (action === "accept") {
		const acceptDM = {
			flags: 32768, // IS_COMPONENTS_V2
			components: [
				{
					type: 17, // CONTAINER
					accent_color: 0x57f287, // Green
					components: [
						{
							type: 10, // TEXT_DISPLAY
							content: `# 🎉 Application Accepted!`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `**Congratulations!** Your Bay Front Roleplay application has been **approved**! Welcome to the next step of your journey.`,
						},
						{
							type: 14, // SEPARATOR
							divider: true,
							spacing: 1,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `## What's Next?\n\nOur team will reach out to you shortly with **interview details and scheduling information**. This is your opportunity to showcase your roleplay style and connect with our community leadership.\n\n**What to expect:**\n✓ Interview scheduling in your DMs\n✓ One-on-one or small group conversation\n✓ Whitelist access upon completion`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `We're excited to have you! See you in Bay Front Roleplay! 🚀`,
						},
					],
				},
			],
		};

		try {
			await targetUser.send(acceptDM as Parameters<typeof targetUser.send>[0]);
		} catch {
			logger.warn(
				`Could not DM accepted user ${userId}. They may have DMs disabled.`,
			);
		}

		if (interaction.guild !== null) {
			const whitelistRoleId = process.env.WHITELIST_ROLE_ID;
			if (whitelistRoleId !== undefined) {
				try {
					const member = await interaction.guild.members.fetch(userId);
					await member.roles.add(whitelistRoleId);
				} catch {
					logger.warn(
						`Accepted user ${userId} could not receive whitelist role (missing permissions or member left).`,
					);
				}
			}
		}
	}

	if (action === "deny") {
		const denyDM = {
			flags: 32768, // IS_COMPONENTS_V2
			components: [
				{
					type: 17, // CONTAINER
					accent_color: 0x9c27b0, // Purple - not harsh red, but distinguished
					components: [
						{
							type: 10, // TEXT_DISPLAY
							content: `# ⏸️ Application Review Complete`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `Thank you for taking the time to apply to **Bay Front Roleplay**! We appreciate your interest in our community.`,
						},
						{
							type: 14, // SEPARATOR
							divider: true,
							spacing: 1,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `**We're not quite there yet.** Your application didn't meet our current whitelist criteria, but this doesn't mean you can't join us in the future.\n\nWe encourage you to **reapply in 24 hours** after reflecting on your goals and what makes Bay Front Roleplay special to you.`,
						},
						{
							type: 10, // TEXT_DISPLAY
							content: `## Tips for Next Time\n\n• Share more about your **roleplay experience**\n• Show your **passion** for this server's community\n• Be specific about **your goals** in RP\n• Demonstrate respect for **roleplay culture**\n\nWe believe in second chances! 🎮`,
						},
						{
							type: 14, // SEPARATOR
							divider: false,
							spacing: 1,
						},
					],
				},
			],
		};

		try {
			await targetUser.send(denyDM as Parameters<typeof targetUser.send>[0]);
		} catch {
			logger.warn(
				`Could not DM denied user ${userId}. They may have DMs disabled.`,
			);
		}
	}

	// Disable buttons on the staff message
	const disabledActionRow = {
		type: 1, // ACTION_ROW
		components: [
			{
				type: 2, // BUTTON
				custom_id: `accept_${userId}`,
				label: "Accept",
				style: 3, // Success
				disabled: true,
			},
			{
				type: 2, // BUTTON
				custom_id: `deny_${userId}`,
				label: "Deny",
				style: 4, // Danger
				disabled: true,
			},
		],
	};

	// The message was sent with Components V2, so we just need to disable the action row
	// Since Components V2 format handles things differently, we'll reconstruct with disabled buttons
	await interaction.message.edit({
		components: [disabledActionRow] as any,
	});

	await interaction.editReply(
		`✅ Done - ${action} applied and user has been notified.`,
	);
}
