const RESET = "\u001b[0m";
const CYAN = "\u001b[36m";
const YELLOW = "\u001b[33m";
const RED = "\u001b[31m";
const GREEN = "\u001b[32m";

function timestamp(): string {
	return new Date().toLocaleTimeString("en-US", {
		hour12: false,
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
}

function log(level: string, color: string, message: string): void {
	// Structured logs make production support and incident tracing easier.
	console.log(`[${timestamp()}] ${color}[${level}]${RESET} ${message}`);
}

export function info(message: string): void {
	log("INFO", CYAN, message);
}

export function warn(message: string): void {
	log("WARN", YELLOW, message);
}

export function error(message: string): void {
	log("ERROR", RED, message);
}

export function success(message: string): void {
	log("SUCCESS", GREEN, message);
}
