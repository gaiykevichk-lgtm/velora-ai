import Link from "next/link";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import { examples } from "@/lib/examples";
import { ShowcaseImage } from "./showcase-image";

export function ExampleGallery({compact=false}:{compact?:boolean}) {
	const collection = compact ? [examples[0],examples[4],examples[6],examples[3]] : examples;
	return <section className="collection" aria-labelledby="gallery-title">
		<header>
			<h2 id="gallery-title">{compact ? "Featured creations" : "Image gallery"}</h2>
			<Link href={compact ? "/examples" : "/studio?mode=image"}>{compact ? "View all" : "Open studio"} <ArrowRight size={16}/></Link>
		</header>
		<div className="filmstrip">{collection.map(item =>
			<Link key={item.title} href={{pathname:"/studio",query:{mode:"image",prompt:item.alt}}} aria-label={`Try a prompt for ${item.title}`}>
				<ShowcaseImage item={item}/>
				<span>{item.category}</span>
				<strong>{item.title}<ArrowUpRight size={20}/></strong>
			</Link>)}</div>
		<p>AI GENERATED · Select a frame to try a similar prompt in the studio.</p>
	</section>;
}
