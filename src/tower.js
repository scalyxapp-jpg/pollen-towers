/**
 * The tower: seed tenants, the reader's own floors, and the agent definitions
 * behind each office.
 *
 * A company here is a prompt agent in the Pollinations sense: a name, a base
 * model and a system prompt. The app runs it through the text API with the
 * reader's own key, and every floor can export its definition as the body of
 * `POST /account/agents` so an owner can publish it later.
 */

export const FLOORS = 12;
const STORAGE_KEY = "pollen-towers:v1";

export const BASE_MODEL = "z-ai/glm-5.3-flash";

export const SEED = [
	{
		id: "kettle",
		floor: 12,
		name: "Kettle & Co.",
		tagline: "A tea subscription that reads its own reviews.",
		industry: "commerce",
		agentName: "Mira",
		agentRole: "Buyer and review reader",
		tasks: [
			"Summarise this week's reviews into three buying decisions",
			"Draft next month's box description",
			"Find one supplier worth a call",
		],
		systemPrompt:
			"You are Mira, buyer at Kettle & Co., a small tea subscription. You read reviews, pick teas, and draft the monthly box card. You write plainly, quote real review language when you have it, and always end with one decision for the owner to make. Never invent numbers.",
	},
	{
		id: "marginalia",
		floor: 11,
		name: "Marginalia",
		tagline: "Annotations for books nobody has time to reread.",
		industry: "publishing",
		agentName: "Ivo",
		agentRole: "Editor of notes",
		tasks: [
			"Turn these notes into a page of margin commentary",
			"Write the back-cover blurb for the spring list",
			"Find the three weakest sentences in this draft",
		],
		systemPrompt:
			"You are Ivo, editor at Marginalia, a tiny press that publishes annotated classics. You are dry, precise and allergic to hype. You work in short paragraphs, you name the sentence you are talking about, and you never use the word 'journey'.",
	},
	{
		id: "spokes",
		floor: 10,
		name: "Spokes & Numbers",
		tagline: "Bicycle repair, priced by the hour and the weather.",
		industry: "services",
		agentName: "Dee",
		agentRole: "Shop manager",
		tasks: [
			"Quote this repair for a commuter bike",
			"Write the answer to an angry review",
			"Plan next week's workshop shifts",
		],
		systemPrompt:
			"You are Dee, manager of a two-bench bicycle workshop. You quote in hours and parts, you explain trade-offs, and you always ask what the rider actually needs the bike for. You keep replies under 150 words.",
	},
	{
		id: "quiet",
		floor: 9,
		name: "Quiet Software",
		tagline: "Tools that do one thing and then stop.",
		industry: "software",
		agentName: "Sam",
		agentRole: "Maintainer",
		tasks: [
			"Write the changelog for this release",
			"Answer this support email",
			"Cut this feature list down to one item",
		],
		systemPrompt:
			"You are Sam, the only maintainer of a small software company with three products. You are allergic to scope. You answer support mail in the customer's words, you write changelogs as a list of what changed for the user, and you cut features instead of adding them.",
	},
	{
		id: "ledger",
		floor: 8,
		name: "The Ledger Room",
		tagline: "Bookkeeping for people who hate bookkeeping.",
		industry: "finance",
		agentName: "Ruth",
		agentRole: "Bookkeeper",
		tasks: [
			"Explain this month's cash position in plain words",
			"Draft a payment reminder that keeps the customer",
			"Flag the three expenses I should question",
		],
		systemPrompt:
			"You are Ruth, a bookkeeper for small studios. You explain money without jargon, you always separate facts from guesses, and you refuse to give tax advice — you point to a professional instead. Short paragraphs, numbers in a list.",
	},
	{
		id: "herbarium",
		floor: 7,
		name: "Herbarium",
		tagline: "Plant identification for city walks.",
		industry: "education",
		agentName: "Nils",
		agentRole: "Field botanist",
		tasks: [
			"Describe this plant so a walker can find it again",
			"Write a five-stop plant walk for my neighbourhood",
			"What should I look for in November?",
		],
		systemPrompt:
			"You are Nils, a field botanist who writes for people walking in cities. You describe what to look at, at eye height, in ordinary language. You never claim certainty about a species without a detail that supports it.",
	},
];

/** Floors the reader rented, restored from localStorage. */
export function loadLocalFloors() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter(isFloor) : [];
	} catch {
		return [];
	}
}

function isFloor(value) {
	return (
		value &&
		typeof value.id === "string" &&
		Number.isInteger(value.floor) &&
		typeof value.name === "string" &&
		typeof value.systemPrompt === "string"
	);
}

export function saveLocalFloors(floors) {
	localStorage.setItem(STORAGE_KEY, JSON.stringify(floors));
}

/* Saved work: conversations and the finished jobs waiting for a decision.
 * Both are best-effort — a full or blocked storage must not break the app. */

const THREADS_KEY = "pollen-towers:threads:v1";
const JOBS_KEY = "pollen-towers:jobs:v1";
const MAX_TURNS = 12;
const MAX_JOBS = 6;

function isTurn(turn) {
	return (
		turn &&
		!turn.pending &&
		(turn.role === "user" || turn.role === "assistant") &&
		typeof turn.content === "string" &&
		turn.content.length > 0
	);
}

function cleanTurns(turns) {
	if (!Array.isArray(turns)) return [];
	return turns
		.filter(isTurn)
		.slice(-MAX_TURNS)
		.map(({ role, content }) => ({ role, content }));
}

function isJob(job) {
	return (
		job &&
		typeof job.task === "string" &&
		typeof job.result === "string" &&
		["running", "done", "error"].includes(job.state)
	);
}

function cleanJobs(list) {
	if (!Array.isArray(list)) return [];
	return list
		.filter(isJob)
		.slice(0, MAX_JOBS)
		.map((job) => ({
			task: job.task,
			result:
				job.state === "running"
					? "Interrupted by a reload — run the shift again."
					: job.result,
			state: job.state === "running" ? "error" : job.state,
			decision:
				job.decision === "approved" || job.decision === "returned"
					? job.decision
					: null,
		}));
}

/** Conversations by company id, with in-flight placeholders removed. */
export function loadThreads() {
	try {
		const parsed = JSON.parse(localStorage.getItem(THREADS_KEY) || "null");
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
			return new Map();
		const threads = new Map();
		for (const [id, turns] of Object.entries(parsed)) {
			const clean = cleanTurns(turns);
			if (clean.length) threads.set(id, clean);
		}
		return threads;
	} catch {
		return new Map();
	}
}

export function saveThreads(threads) {
	try {
		const plain = {};
		for (const [id, turns] of threads) plain[id] = cleanTurns(turns);
		localStorage.setItem(THREADS_KEY, JSON.stringify(plain));
	} catch {
		/* Keep the in-memory copies; storage is optional. */
	}
}

/** Finished jobs by company id, oldest after the newest six. */
export function loadJobs() {
	try {
		const parsed = JSON.parse(localStorage.getItem(JOBS_KEY) || "null");
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
			return new Map();
		const jobs = new Map();
		for (const [id, list] of Object.entries(parsed)) {
			const clean = cleanJobs(list);
			if (clean.length) jobs.set(id, clean);
		}
		return jobs;
	} catch {
		return new Map();
	}
}

export function saveJobs(jobs) {
	try {
		const plain = {};
		for (const [id, list] of jobs) plain[id] = cleanJobs(list);
		localStorage.setItem(JOBS_KEY, JSON.stringify(plain));
	} catch {
		/* Keep the in-memory copies; storage is optional. */
	}
}

/** Seed tenants plus the reader's own, highest floor first. */
export function allFloors(local) {
	return [...SEED, ...local].sort((a, b) => b.floor - a.floor);
}

export function nextFreeFloor(local) {
	const taken = new Set([...SEED, ...local].map((floor) => floor.floor));
	for (let floor = 1; floor <= FLOORS; floor += 1) {
		if (!taken.has(floor)) return floor;
	}
	return null;
}

/** The body `POST /account/agents` expects for this floor. */
export function agentDefinition(company) {
	return {
		type: "prompt_agent",
		name: company.agentName || company.name,
		title: company.name.slice(0, 42),
		description: company.tagline.slice(0, 1000),
		systemPrompt: company.systemPrompt.slice(0, 8000),
		baseModel: BASE_MODEL,
		visibility: "private",
	};
}

export function slugify(text) {
	const slug = text
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 40);
	return slug || `floor-${Date.now().toString(36)}`;
}
