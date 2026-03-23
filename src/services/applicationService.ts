import {
	ButtonInteraction,
	TextChannel,
} from "discord.js";
import { ApplicationAnswers, GeminiReview } from "../types/index.js";
import * as logger from "../utils/logger.js";

export async function postToStaffChannel(
	interaction: ButtonInteraction,
	answers: ApplicationAnswers,
	review: GeminiReview,
): Promise<void> {
	const staffChannelId = process.env.STAFF_CHANNEL_ID;
	if (staffChannelId === undefined || staffChannelId.length === 0) {
		throw new Error("STAFF_CHANNEL_ID is missing.");
	}

	const channel = await interaction.client.channels.fetch(staffChannelId);

	if (!(channel instanceof TextChannel)) {
		throw new Error("STAFF_CHANNEL_ID does not resolve to a text channel.");
	}

	// Determine verdict color and indicator
	let verdictColor = 0x2f3136; // Dark gray default
	let verdictEmoji = "⚠️";
	if (review.verdict === "ACCEPT") {
		verdictColor = 0x57f287; // Green
		verdictEmoji = "✅";
	} else if (review.verdict === "DENY") {
		verdictColor = 0xed4245; // Red
		verdictEmoji = "❌";
	} else if (review.verdict === "BORDERLINE") {
		verdictColor = 0xfaa61a; // Yellow
		verdictEmoji = "⚠️";
	}

	// Build the user ping
	const userMention = `<@${interaction.user.id}>`;

	// Build role ping string if PING_ROLE_ID is provided
	const pingRoleId = process.env.PING_ROLE_ID;
	const rolePing = pingRoleId ? `<@&${pingRoleId}>` : "";

	// Application info container with codeblocks for copyability
	const applicationInfoContent = `**Applicant:** ${userMention}

**RP Name:** ${answers.rpName}
**Discord:** \`${answers.discordNameAndId}\`
**Steam Hex:** \`${answers.steamHex}\`
**Date of Birth:** \`\`\`${answers.dateOfBirth}
**Timezone:** ${answers.timezone}`;

	const applicationContainer = {
		type: 17, // CONTAINER
		accent_color: 0x5865f2, // Blurple
		components: [
			{
				type: 10, // TEXT_DISPLAY
				content: `# New Application Submitted`,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: applicationInfoContent,
			},
			{
				type: 14, // SEPARATOR
				divider: true,
				spacing: 2,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: `## Application Responses\n\n**Why Join?**\n${answers.whyJoin}\n\n**What is Roleplay to you?**\n${answers.rpMeaning}\n\n**Creative RP Scene**\n${answers.creativeScene}\n\n**Your Goals**\n${answers.goals}\n\n**Around Content Creators**\n${answers.contentCreators}`,
			},
		],
	};

	// AI Review container
	const aiReviewContainer = {
		type: 17, // CONTAINER
		accent_color: verdictColor,
		components: [
			{
				type: 10, // TEXT_DISPLAY
				content: `# ${verdictEmoji} AI Review Assessment`,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: `**Verdict:** ${review.verdict} | **Score:** ${review.score}/100`,
			},
			{
				type: 14, // SEPARATOR
				divider: true,
				spacing: 1,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: `**Summary**\n${review.summary}`,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: `**Strengths**\n${
					review.strengths.length > 0
						? review.strengths.map((s) => `✓ ${s}`).join("\n")
						: "None noted"
				}`,
			},
			{
				type: 10, // TEXT_DISPLAY
				content: `**Red Flags**\n${
					review.red_flags.length > 0
						? review.red_flags.map((f) => `⚠️ ${f}`).join("\n")
						: "None detected"
				}`,
			},
		],
	};

	// Action buttons
	const actionRow = {
		type: 1, // ACTION_ROW
		components: [
			{
				type: 2, // BUTTON
				custom_id: `accept_${interaction.user.id}`,
				label: "Accept",
				style: 3, // Success (green)
			},
			{
				type: 2, // BUTTON
				custom_id: `deny_${interaction.user.id}`,
				label: "Deny",
				style: 4, // Danger (red)
			},
		],
	};

	// Build ping content
	let pingContent = "";
	if (rolePing) {
		pingContent = `${rolePing} New application from ${userMention}!`;
	}

	const payload = {
		content: pingContent,
		flags: 32768, // IS_COMPONENTS_V2
		components: [applicationContainer, aiReviewContainer, actionRow],
	};

	try {
		await channel.send(payload as any);
		logger.success(
			`Application posted to staff channel for user ${interaction.user.id}`,
		);
	} catch (err) {
		const errMsg = err instanceof Error ? err.message : String(err);
		logger.error(`Failed to post application to staff channel: ${errMsg}`);
		throw err;
	}
}
