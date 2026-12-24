"use client";

import { useState } from "react";
import type { ShowcaseItem } from "@/lib/examples";

export function ShowcaseImage({ item, hero = false }: { item: ShowcaseItem; hero?: boolean }) {
	const [failed, setFailed] = useState<string>();
	const source = failed === item.image.src ? item.fallback : item.image;
	return (
		<img
			key={item.image.src}
			className={hero ? "backdrop" : undefined}
			src={source.src}
			alt={item.alt}
			loading={hero ? "eager" : "lazy"}
			fetchPriority={hero ? "high" : "auto"}
			onError={() => setFailed(item.image.src)}
			ref={image => {
				if (image?.complete && !image.naturalWidth && source === item.image) {
					setFailed(item.image.src);
				}
			}}
		/>
	);
}
