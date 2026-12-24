// Background tracker for video jobs: runs inside the server process so jobs
// are finished and tokens settled whether or not anybody has the site open.
import { sweepVideos } from "./lib/video-jobs";

export function startVideoSweep() {
	if (
		!process.env.DATABASE_URL &&
		process.env.BRENQ_TEST_DB !== "memory" &&
		process.env.VELORA_TEST_DB !== "memory"
	)
		return;
	const g = globalThis as { __brenqSweep?: NodeJS.Timeout };
	if (g.__brenqSweep) return;
	g.__brenqSweep = setInterval(() => {
		sweepVideos().catch((e) =>
			console.error("[video] sweep failed", (e as Error).message),
		);
	}, 20000);
	g.__brenqSweep.unref?.();
}
