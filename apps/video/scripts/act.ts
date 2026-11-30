/**
 * Record the narration with a narrator who takes direction, on this computer.
 *
 * voice/lines.json holds the script one line at a time, each with how to say
 * it (`act`), and who says it: the Qwen3-TTS speaker, the pitch its readings
 * are kept near, a description put in front of every direction (`base`), and
 * the pace in words a second (too slow, wanted).
 *
 * 1. scripts/act.py reads every line a few times and ranks the readings by
 *    pitch, ending and pace.
 * 2. Here each reading, best first, is trimmed, its pauses cut to a third of
 *    a second, sped up by a fifth at most if still slow, and heard back by
 *    whisper. The first in which whisper hears the words (one may differ)
 *    and no long sound that is not a word is kept as voice/clips/NN.mp3.
 * 3. voice/takes.txt says what was kept. Every reading stays in
 *    out/voice/raw/ for listening.
 *
 * The method, and how to write a direction, come from omrilotan/videos
 * (.claude/skills/voice-acting). Needs an Apple Silicon Mac, a Python with
 * mlx-audio, librosa and soundfile (VoiceStudio brings one; ACT_PYTHON names
 * another), ffmpeg and whisper-cli.
 *
 * Usage: npm run act [-- 07 12]   (only those lines again; TAKES=8 for more)
 * Then:  npm run voice
 */
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

type Line = { text: string; say?: string; act?: string; after?: number };
type Cast = {
	speaker: string;
	pitch: number;
	base: string;
	pace: [number, number];
	lines: Line[];
};
type Reading = {
	take: number;
	pitch: number;
	rise: number;
	pace: number;
	score: number;
};

const root = new URL("..", import.meta.url).pathname;
const cast: Cast = JSON.parse(
	readFileSync(join(root, "voice", "lines.json"), "utf8"),
);
const takes = process.env.TAKES ?? "4";
const only = process.argv.slice(2);
const key = (i: number) => String(i + 1).padStart(2, "0");

const python =
	process.env.ACT_PYTHON ??
	join(
		homedir(),
		"Library/Application Support/VoiceStudio/runtime/project/.venv/bin/python3",
	);
if (!existsSync(python))
	throw new Error(
		`No Python for the narrator at ${python}. Install VoiceStudio, or set ACT_PYTHON to a Python with mlx-audio, librosa and soundfile.`,
	);
const model =
	process.env.WHISPER_MODEL ??
	join(root, "models", "ggml-large-v3-turbo-q5_0.bin");
if (!existsSync(model))
	throw new Error(`No whisper model at ${model}: run npm run voice once`);

const run = (command: string, args: string[]) =>
	execFileSync(command, args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	});
const seconds = (file: string) =>
	Number(
		run("ffprobe", [
			"-v",
			"error",
			"-show_entries",
			"format=duration",
			"-of",
			"csv=p=0",
			file,
		]).trim(),
	);
const norm = (word: string) =>
	word
		.toLowerCase()
		.replace(/[’']/g, "")
		.replace(/[^a-z0-9]/g, "")
		// Whisper spells the American way: "neighbor", "color".
		.replace(/our/g, "or");
const tokens = (text: string) =>
	text
		.split(/[\s\-–/.]+/)
		.map(norm)
		.filter(Boolean);

const work = join(root, "out", "voice");
const clips = join(root, "voice", "clips");
if (!only.length) rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "raw"), { recursive: true });
mkdirSync(clips, { recursive: true });

const lines = cast.lines
	.map((line, i) => ({
		key: key(i),
		text: line.say ?? line.text,
		plain: line.text.replace(/ dot com\b/g, ".com"),
		act: `${cast.base} ${line.act ?? ""}`.trim(),
	}))
	.filter((line) => !only.length || only.includes(line.key));
const batch = join(work, "lines.json");
writeFileSync(batch, JSON.stringify(lines));
execFileSync(
	python,
	[
		join(root, "scripts", "act.py"),
		batch,
		join(work, "raw"),
		cast.speaker,
		takes,
		String(cast.pitch),
		String(cast.pace[0]),
	],
	{ stdio: ["ignore", "inherit", "inherit"] },
);
const ranking: Record<string, Reading[]> = JSON.parse(
	readFileSync(join(work, "raw", "ranking.json"), "utf8"),
);

/** The words whisper hears in a clip, with how long each lasts. */
function hear(file: string) {
	const wav = `${file}.16k.wav`;
	run("ffmpeg", [
		"-v",
		"error",
		"-y",
		"-i",
		file,
		"-ar",
		"16000",
		"-ac",
		"1",
		wav,
	]);
	run("whisper-cli", [
		"-m",
		model,
		"-f",
		wav,
		"-l",
		"en",
		"-ml",
		"1",
		"-sow",
		"-ojf",
		"-np",
		"-of",
		file,
	]);
	const { transcription } = JSON.parse(
		readFileSync(`${file}.json`, "utf8"),
	) as {
		transcription: { text: string; offsets: { from: number; to: number } }[];
	};
	return transcription
		.filter(({ text }) => norm(text))
		.map(({ text, offsets }) => ({
			w: text.trim(),
			long: (offsets.to - offsets.from) / 1000,
		}));
}

/** How many of the wanted words were heard, in order (longest common run). */
function matched(want: string[], heard: string[]) {
	const row = new Array<number>(heard.length + 1).fill(0);
	for (const w of want) {
		let diagonal = 0;
		for (let j = 1; j <= heard.length; j++) {
			const above = row[j]!;
			row[j] =
				w === heard[j - 1] ? diagonal + 1 : Math.max(row[j]!, row[j - 1]!);
			diagonal = above;
		}
	}
	return row[heard.length]!;
}

const trim =
	"silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.04";
// Pauses inside a line are cut down to a third of a second.
const brisk =
	"silenceremove=stop_periods=-1:stop_duration=0.34:stop_silence=0.34:stop_threshold=-42dB";
const record = join(root, "voice", "takes.txt");
const rows = new Map<string, string>(
	only.length && existsSync(record)
		? readFileSync(record, "utf8")
				.split("\n")
				.filter(Boolean)
				.map((row) => [row.split("\t")[0]!, row])
		: [],
);
for (const line of lines) {
	const want = tokens(line.plain);
	type Try = {
		reading: Reading;
		file: string;
		heard: number;
		stray: number;
		tempo: number;
		said: string;
	};
	let best: Try | null = null;
	for (const reading of ranking[line.key]!) {
		const raw = join(work, "raw", `${line.key}.take${reading.take}.wav`);
		const plain = join(work, `${line.key}.take${reading.take}.plain.wav`);
		const file = join(work, `${line.key}.take${reading.take}.wav`);
		run("ffmpeg", [
			"-v",
			"error",
			"-y",
			"-i",
			raw,
			"-af",
			`${trim},areverse,${trim},areverse,${brisk}`,
			plain,
		]);
		// Still slower than wanted: speed it up, by a fifth at most.
		const pace = want.length / seconds(plain);
		const tempo =
			want.length > 3 ? Math.min(1.2, Math.max(1, cast.pace[1] / pace)) : 1;
		run("ffmpeg", [
			"-v",
			"error",
			"-y",
			"-i",
			plain,
			"-af",
			`atempo=${tempo.toFixed(3)},afade=t=in:d=0.01,areverse,afade=t=in:d=0.03,areverse`,
			"-ar",
			"24000",
			file,
		]);
		const words = hear(file);
		const heard = matched(
			want,
			words.map(({ w }) => norm(w)),
		);
		// Laughter and other noises are heard as part of the word beside them.
		// A long word may take long: the address is heard as one.
		const stray = Math.max(
			0,
			...words.map(({ w, long }) => long / Math.max(1, norm(w).length / 6)),
		);
		const good =
			heard >= want.length - (want.length > 3 ? 1 : 0) && stray < 1.8;
		const said = words.map(({ w }) => w).join(" ");
		if (
			!best ||
			good ||
			(best.stray >= 1.8 && stray < 1.8) ||
			(heard > best.heard && stray < 1.8 === best.stray < 1.8)
		)
			best = { reading, file, heard, stray, tempo, said };
		if (good) break;
	}
	const { reading, file, heard, stray, tempo, said } = best!;
	run("ffmpeg", [
		"-v",
		"error",
		"-y",
		"-i",
		file,
		"-ac",
		"1",
		"-b:a",
		"160k",
		join(clips, `${line.key}.mp3`),
	]);
	const dur = seconds(file);
	const row = [
		line.key,
		`take ${reading.take} of ${ranking[line.key]!.length}`,
		`${reading.pitch} Hz`,
		`end ${reading.rise > 0 ? "+" : ""}${reading.rise} st`,
		`${(want.length / dur).toFixed(2)} words/s (x${tempo.toFixed(2)})`,
		`${heard}/${want.length} words`,
		...(stray >= 1.8 ? [`LONG SOUND ${stray.toFixed(1)}s`] : []),
		...(heard < want.length ? [`heard: ${said}`] : []),
	].join("\t");
	rows.set(line.key, row);
	console.log(row);
}
writeFileSync(
	record,
	[...rows.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([, row]) => row)
		.join("\n") + "\n",
);
