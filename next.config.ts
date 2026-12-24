import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
	devIndicators: false,
	serverExternalPackages: ['pg'],
	outputFileTracingIncludes: { '/api/**': ['./assets/invoices/**/*'] },
	distDir: process.env.BRENQ_DIST_DIR || '.next',
};
export default nextConfig;
