export function BrenqLogo({ size = 32 }: { size?: number }) {
	return (
		<div className="flex items-center gap-2.5 font-extrabold tracking-tight select-none">
			<svg
				width={size}
				height={size}
				viewBox="0 0 40 40"
				fill="none"
				xmlns="http://www.w3.org/2000/svg"
				className="shrink-0"
			>
				<defs>
					<radialGradient
						id="brenq_g1"
						cx="0.35"
						cy="0.25"
						r="0.85"
						gradientUnits="userSpaceOnUse"
					>
						<stop stopColor="#f0e6ff" />
						<stop offset="0.55" stopColor="#a78bfa" />
						<stop offset="1" stopColor="#7c3aed" />
					</radialGradient>
				</defs>
				<rect width="40" height="40" rx="12" fill="#1a1236" stroke="#3d2e6b" />
				<path
					d="M13 10.5H22.5C26.6 10.5 29.2 13 29.2 16.6C29.2 19.2 27.7 21.1 25.2 22C28.3 22.7 30.3 25.1 30.3 28.2C30.3 32.2 27.3 34.8 22.7 34.8H13V10.5ZM18 15V19.8H22.1C23.9 19.8 24.9 18.9 24.9 17.4C24.9 15.9 23.9 15 22.1 15H18ZM18 24.2V30.2H22.6C24.6 30.2 25.6 29.3 25.6 27.7C25.6 26.1 24.6 25.2 22.6 25.2H18Z"
					fill="url(#brenq_g1)"
				/>
				<circle cx="30.5" cy="9.5" r="2.2" fill="url(#brenq_g1)" />
			</svg>
			<span className="text-xl tracking-tight text-white font-black">
				BRENQ <span className="text-[#a78bfa]">AI</span>
			</span>
		</div>
	);
}
