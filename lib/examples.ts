import portrait from "@/public/showcase/0.webp";
import perfume from "@/public/showcase/1.webp";
import lake from "@/public/showcase/2.webp";
import villa from "@/public/showcase/3.webp";
import coupe from "@/public/showcase/4.webp";
import summer from "@/public/showcase/5.webp";
import flower from "@/public/showcase/6.webp";
import rain from "@/public/showcase/7.webp";
import portraitJpg from "@/assets/showcase/0.jpg";
import perfumeJpg from "@/assets/showcase/1.jpg";
import lakeJpg from "@/assets/showcase/2.jpg";
import villaJpg from "@/assets/showcase/3.jpg";
import coupeJpg from "@/assets/showcase/4.jpg";
import summerJpg from "@/assets/showcase/5.jpg";
import flowerJpg from "@/assets/showcase/6.jpg";
import rainJpg from "@/assets/showcase/7.jpg";

export const examples = [
	{ title: "Editorial portrait", category: "Portrait", image: portrait, fallback: portraitJpg, alt: "Freckled woman in a burgundy jacket in cinematic sunlight" },
	{ title: "Amber & light", category: "Product", image: perfume, fallback: perfumeJpg, alt: "Amber perfume bottle on travertine with warm botanical shadows" },
	{ title: "Alpine stillness", category: "Landscape", image: lake, fallback: lakeJpg, alt: "Mountain cabin by a turquoise alpine lake at dawn" },
	{ title: "Coastal sanctuary", category: "Architecture", image: villa, fallback: villaJpg, alt: "Mediterranean villa interior with a sculptural arch and sea view" },
	{ title: "After the sunset", category: "Automotive", image: coupe, fallback: coupeJpg, alt: "Silver sports coupe on a coastal road at blue hour" },
	{ title: "Taste of summer", category: "Food", image: summer, fallback: summerJpg, alt: "Burrata with heirloom tomatoes and fresh basil on ceramic" },
	{ title: "Petal poetry", category: "Macro", image: flower, fallback: flowerJpg, alt: "Coral dahlia flower with dew drops against deep green" },
	{ title: "Neon rain", category: "Street", image: rain, fallback: rainJpg, alt: "Umbrella pedestrian in a rain-soaked cinematic night street" },
];

export type ShowcaseItem = (typeof examples)[number];
