import { ArrowRight, ImageIcon, Video, Sparkles, Clapperboard, Wallet, Layers, SlidersHorizontal } from "lucide-react";
import { ExampleGallery } from "./example-gallery";
import { Frame } from "./frame";
import { SiteHeader, SiteFooter, FaqSection, serviceCategories } from "./site-content";
import { ContactForm, TokenEstimator } from "./public-controls";
import { COMPANY } from "@/lib/company";

const benefits = [
	[Clapperboard, "One studio", "Move from a script to a still or a video without switching tools."],
	[SlidersHorizontal, "Creative control", "Set the aspect ratio and guide the result with a reference image."],
	[Layers, "Saved projects", "Return to past prompts and download your finished work."],
	[Wallet, "Pay per creation", "See the token cost before you generate. No subscription."],
] as const;

export default function Home() {
	return <div className="v-site">
		<SiteHeader/>
		<main>
			<section className="v-hero">
				<Frame/>
				<div className="hero-copy">
					<div className="v-eyebrow"><Sparkles size={15}/> AI creative studio</div>
					<h1>Create images.<br/><em>Direct motion.</em></h1>
					<p>Turn a few words into a photograph or a cinematic clip.</p>
					<form className="prompt-panel" action="/studio" method="get">
						<div className="mode-row">
							<label><input type="radio" name="mode" value="image" defaultChecked/><ImageIcon size={16}/> Image</label>
							<label><input type="radio" name="mode" value="video"/><Video size={17}/> Video</label>
						</div>
						<div className="prompt-row">
							<label className="sr-only" htmlFor="hero-prompt">Type your imagination</label>
							<input id="hero-prompt" name="prompt" placeholder="Describe a scene…" required maxLength={8000}/>
							<button className="v-button">Generate <ArrowRight size={17}/></button>
						</div>
					</form>
				</div>
			</section>
			<ExampleGallery compact/>
			<section className="v-section" id="why">
				<span className="v-eyebrow">Inside BRENQ</span>
				<h2>From first draft to final frame</h2>
				<div className="v-grid">{benefits.map(([Icon,title,body]) =>
					<article className="v-card" key={title}><Icon color="#b9a1ff"/><h3>{title}</h3><p>{body}</p></article>)}</div>
			</section>
			<section className="v-section" id="features">
				<span className="v-eyebrow">How it works</span>
				<div className="v-feature-list">{[
					["Describe the shot", "Start with a subject, a setting and the quality of light."],
					["Choose a format", "Pick a still or a video, then frame it for your screen."],
					["Make it yours", "Generate, review in your workspace and download the result."],
				].map(([title,body],index) => <article key={title}><span>0{index+1}</span><h3>{title}</h3><p>{body}</p></article>)}</div>
			</section>
			<section className="v-section" id="services">
				<h2>Creative tools</h2>
				<div className="v-grid v-service-grid">{serviceCategories.slice(0,3).map(([title,body],index) =>
					<a className="v-card" key={title} href={`/studio?mode=${["video","image","text"][index]}`}><ArrowRight/><h3>{title}</h3><p>{body}</p></a>)}</div>
			</section>
			<TokenEstimator/>
			<ContactForm/>
			<section className="v-section v-feedback"><a className="v-outline" href={`mailto:${COMPANY.email}?subject=BRENQ%20AI%20feedback`}>Share feedback <ArrowRight size={16}/></a></section>
			<FaqSection/>
		</main>
		<SiteFooter/>
	</div>;
}
