import test from "node:test";
import assert from "node:assert/strict";
import { loadJobs, loadThreads, saveJobs, saveThreads } from "../src/tower.js";

const store = new Map();
globalThis.localStorage = {
	getItem: (key) => store.get(key) ?? null,
	setItem: (key, value) => store.set(key, String(value)),
};

test("threads survive a reload without in-flight placeholders", () => {
	store.clear();
	const threads = new Map([
		[
			"kettle",
			[
				{ role: "user", content: "hello" },
				{ role: "assistant", content: "…", pending: true },
				{ role: "assistant", content: "done" },
			],
		],
	]);
	saveThreads(threads);
	assert.deepEqual(loadThreads().get("kettle"), [
		{ role: "user", content: "hello" },
		{ role: "assistant", content: "done" },
	]);
});

test("threads keep only the last twelve turns", () => {
	store.clear();
	const turns = Array.from({ length: 20 }, (_, index) => ({
		role: index % 2 ? "assistant" : "user",
		content: `turn ${index}`,
	}));
	saveThreads(new Map([["quiet", turns]]));
	const restored = loadThreads().get("quiet");
	assert.equal(restored.length, 12);
	assert.equal(restored[0].content, "turn 8");
	assert.equal(restored.at(-1).content, "turn 19");
});

test("finished jobs keep their decisions; interrupted runs are marked", () => {
	store.clear();
	const jobs = new Map([
		[
			"kettle",
			[
				{
					task: "summarise reviews",
					result: "Three buying decisions",
					state: "done",
					decision: "approved",
				},
				{ task: "draft box", result: "", state: "running", decision: null },
			],
		],
	]);
	saveJobs(jobs);
	const restored = loadJobs().get("kettle");
	assert.equal(restored[0].decision, "approved");
	assert.equal(restored[1].state, "error");
	assert.match(restored[1].result, /Interrupted by a reload/);
});

test("corrupt or blocked storage is ignored, not thrown", () => {
	store.clear();
	store.set("pollen-towers:threads:v1", "{broken");
	store.set("pollen-towers:jobs:v1", "[]");
	assert.equal(loadThreads().size, 0);
	assert.equal(loadJobs().size, 0);

	const working = globalThis.localStorage;
	globalThis.localStorage = {
		getItem() {
			throw new Error("blocked");
		},
		setItem() {
			throw new Error("full");
		},
	};
	try {
		assert.equal(loadThreads().size, 0);
		assert.doesNotThrow(() => saveThreads(new Map()));
		assert.doesNotThrow(() => saveJobs(new Map()));
	} finally {
		globalThis.localStorage = working;
	}
});
