import { Crown, Key, Package } from "@phosphor-icons/react";
import { useCurrentFrame } from "remotion";
import { mono, palette, radius } from "../theme.ts";
import { cue } from "../timing.ts";
import { Chip, Rise, Scene, useShape } from "../ui.tsx";

const INSTALL = "/plugin install community-library";
const ASK = "open a library";

/** How much of a line is typed by now: about one character a frame. */
const typedBy = (text: string, frame: number, from: number) =>
	text.slice(
		0,
		Math.min(text.length, Math.max(0, Math.floor((frame - from) * 0.9))),
	);

/**
 * "No programming needed. Add our plugin to Claude Code and say 'open a
 * library'…" The plugin installed, the request typed, and what it does,
 * from the open-a-library skill and docs/self-hosting.md.
 */
export function Code({ start, end }: { start: number; end: number }) {
	const frame = useCurrentFrame();
	const { portrait, width, gutter, stage, body } = useShape();
	const installing = cue("Add our plugin");
	const asking = cue("and say");
	const install = typedBy(INSTALL, frame, installing);
	const ask = typedBy(ASK, frame, asking);
	const blink = Math.floor(frame / 15) % 2 === 0;
	const inner = width - gutter * 2;

	const terminal = (
		<Rise at={installing}>
			<div
				style={{
					width: portrait ? inner : 900,
					background: palette.ink,
					color: "#e6ecea",
					borderRadius: radius.box,
					overflow: "hidden",
					fontFamily: mono,
				}}
			>
				<div
					style={{
						padding: "16px 26px",
						fontSize: 26,
						color: "#9ea9a5",
						borderBottom: "2px solid #2b3331",
					}}
				>
					Claude Code
				</div>
				<div
					style={{
						padding: "30px 30px 40px",
						display: "flex",
						flexDirection: "column",
						gap: 22,
					}}
				>
					<div style={{ fontSize: portrait ? 32 : 36, color: "#9ea9a5" }}>
						<span style={{ color: palette.brand }}>&gt; </span>
						{install}
						{frame < asking && (
							<span style={{ opacity: blink ? 1 : 0 }}>▍</span>
						)}
					</div>
					{frame >= asking && (
						<div style={{ fontSize: portrait ? 54 : 64 }}>
							<span style={{ color: palette.brand }}>&gt; </span>
							{ask}
							<span style={{ opacity: blink ? 1 : 0 }}>▍</span>
						</div>
					)}
				</div>
			</div>
		</Rise>
	);

	const steps = [
		{
			at: cue("one key"),
			icon: <Key weight="bold" />,
			label: "Checks your one key",
		},
		{
			at: cue("builds the library"),
			icon: <Package weight="bold" />,
			label: "Builds the library",
		},
		{
			at: cue("first admin"),
			icon: <Crown weight="bold" />,
			label: "Makes you its first admin",
		},
	].map((step) => (
		<Rise key={step.label} at={step.at}>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 24,
					fontSize: portrait ? 46 : 56,
					fontWeight: 600,
				}}
			>
				<Chip
					tone="solid"
					size={38}
					style={{ width: 80, justifyContent: "center" }}
				>
					{step.icon}
				</Chip>
				{step.label}
			</div>
		</Rise>
	));

	const heading = (
		<Rise at={start}>
			<div
				style={{
					fontSize: portrait ? 76 : 84,
					fontWeight: 600,
					letterSpacing: "-0.02em",
				}}
			>
				No programming needed
			</div>
			<div style={{ fontSize: body, color: palette.muted, marginTop: 10 }}>
				About twenty minutes, start to finish
			</div>
		</Rise>
	);

	if (portrait) {
		return (
			<Scene start={start} end={end}>
				<div
					style={{
						position: "absolute",
						left: gutter,
						right: gutter,
						top: stage.top,
						display: "flex",
						flexDirection: "column",
						gap: 54,
					}}
				>
					{heading}
					{terminal}
					<div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
						{steps}
					</div>
				</div>
			</Scene>
		);
	}

	return (
		<Scene start={start} end={end}>
			<div style={{ position: "absolute", left: gutter, top: 110 }}>
				{heading}
			</div>
			<div style={{ position: "absolute", left: gutter, top: 360 }}>
				{terminal}
			</div>
			<div
				style={{
					position: "absolute",
					left: 1080,
					top: 360,
					display: "flex",
					flexDirection: "column",
					gap: 44,
				}}
			>
				{steps}
			</div>
		</Scene>
	);
}
