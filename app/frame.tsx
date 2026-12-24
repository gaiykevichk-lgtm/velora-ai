"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, WandSparkles } from "lucide-react";
import { examples } from "@/lib/examples";
import { ShowcaseImage } from "./showcase-image";

const frames = [examples[2], examples[7], examples[4], examples[6]];

export function Frame() {
	const [index, setIndex] = useState(0);
	const frame = frames[index];
	function step(direction: number) {
		setIndex(current => (current + direction + frames.length) % frames.length);
	}
	function inspire() {
		const input = document.querySelector<HTMLInputElement>("#hero-prompt");
		if (!input) return;
		input.value = frame.alt;
		input.focus();
	}
	return <>
		<ShowcaseImage item={frame} hero/>
		<div className="frame-control">
			<button onClick={inspire} aria-label="Use this scene as a prompt" title="Use scene as prompt"><WandSparkles size={17}/></button>
			<span aria-live="polite"><small>0{index+1} / 04</small>{frame.title}</span>
			<button onClick={() => step(-1)} aria-label="Previous scene"><ArrowLeft size={18}/></button>
			<button onClick={() => step(1)} aria-label="Next scene"><ArrowRight size={18}/></button>
		</div>
	</>;
}
