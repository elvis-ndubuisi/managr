import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

type IconPath = {
	d: string;
	fillRule?: 'evenodd' | 'nonzero';
	clipRule?: 'evenodd' | 'nonzero';
	opacity?: number;
};

const ICONS_DIR = 'src/lib/assets/icons';
const OUT_DIR = 'src/lib/components/icons';
const PRECISION = 3;
const CHECK_MODE = process.argv.includes('--check');

function toPascalCase(kebab: string): string {
	return kebab
		.split('-')
		.filter(Boolean)
		.map((part) => part[0].toUpperCase() + part.slice(1))
		.join('');
}

function formatNumber(value: number): string {
	if (Math.abs(value) < 10 ** -PRECISION / 2) return '0';
	const fixed = Number(value.toFixed(PRECISION));
	if (Object.is(fixed, -0) || fixed === 0) return '0';
	return String(fixed);
}

/**
 * Normalizes and rounds SVG path numbers while preserving arc command flag tokens.
 */
function optimizePathData(raw: string): string {
	const out: string[] = [];
	let index = 0;
	let command = '';
	let argIndex = 0;

	const skipSeparators = () => {
		while (index < raw.length && /[\s,]/.test(raw[index])) index++;
	};

	const readFlag = (): string => {
		skipSeparators();
		const ch = raw[index];
		if (ch !== '0' && ch !== '1') {
			throw new Error(`Invalid SVG arc flag "${ch}" in path: ${raw.slice(Math.max(0, index - 10), index + 10)}`);
		}
		index++;
		return ch;
	};

	const readNumber = (): string => {
		skipSeparators();
		const match = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(raw.slice(index));
		if (!match) {
			throw new Error(`Expected number at index ${index} in path: ${raw.slice(Math.max(0, index - 10), index + 10)}`);
		}
		index += match[0].length;
		return formatNumber(Number(match[0]));
	};

	const pushToken = (token: string, forceSpace = false) => {
		if (out.length === 0) {
			out.push(token);
			return;
		}
		const prev = out[out.length - 1];
		const prevIsCmd = /^[A-Za-z]$/.test(prev);
		const needsSpace =
			forceSpace ||
			(!prevIsCmd &&
				!token.startsWith('-') &&
				!(token.startsWith('.') && prev.includes('.')));
		if (needsSpace) out.push(' ');
		out.push(token);
	};

	while (index < raw.length) {
		skipSeparators();
		if (index >= raw.length) break;

		const ch = raw[index];
		if (/[A-Za-z]/.test(ch)) {
			command = ch;
			argIndex = 0;
			index++;
			out.push(command);
			continue;
		}

		if (!command) throw new Error(`Path data missing leading command: ${raw}`);
		const upper = command.toUpperCase();
		if (upper === 'Z') {
			throw new Error(`Unexpected arguments after Z command in path: ${raw}`);
		}

		if (upper === 'A') {
			const pos = argIndex % 7;
			if (pos === 3 || pos === 4) {
				pushToken(readFlag(), pos === 4 || out[out.length - 1].length > 0);
			} else {
				pushToken(readNumber(), pos === 5);
			}
			argIndex++;
		} else {
			pushToken(readNumber());
			argIndex++;
		}
	}

	return out.join('');
}

function getAttr(attrs: string, name: string): string | undefined {
	const match = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i').exec(attrs);
	return match?.[1];
}

function parseAndOptimizeSvg(filename: string, raw: string): { paths: IconPath[]; optimizedSvg: string } {
	const svgMatch = /<svg\b([^>]*)>([\s\S]*?)<\/svg>/i.exec(raw);
	if (!svgMatch) throw new Error(`${filename}: missing <svg> root element`);

	const viewBox = getAttr(svgMatch[1], 'viewBox');
	if (viewBox !== '0 0 16 16') {
		throw new Error(`${filename}: expected viewBox="0 0 16 16", got "${viewBox}"`);
	}

	let inner = svgMatch[2].trim();
	// Strip Figma's redundant 16x16 clipPath defs and wrapper <g clip-path="...">
	inner = inner.replace(
		/<defs>\s*<clipPath\b[^>]*>\s*<rect\b[^>]*width="16"[^>]*height="16"[^>]*\/>\s*<\/clipPath>\s*<\/defs>/gi,
		''
	);
	inner = inner.replace(/<g\b[^>]*clip-path="url\(#[^"]+\)"[^>]*>([\s\S]*?)<\/g>/gi, '$1');
	inner = inner.trim();

	if (/<(?!path\b|\/path>)[a-zA-Z0-9:-]+/i.test(inner)) {
		throw new Error(`${filename}: unsupported element remaining after cleanup:\n${inner}`);
	}

	const paths: IconPath[] = [];
	const pathRegex = /<path\b([^>]*?)\s*\/?>/gi;
	for (const match of inner.matchAll(pathRegex)) {
		const attrs = match[1];
		const rawD = getAttr(attrs, 'd');
		if (!rawD) throw new Error(`${filename}: <path> missing d attribute`);

		const fill = getAttr(attrs, 'fill');
		if (fill && fill !== 'black' && fill !== 'currentColor') {
			throw new Error(`${filename}: unexpected path fill "${fill}"`);
		}

		const fillRule = getAttr(attrs, 'fill-rule');
		const clipRule = getAttr(attrs, 'clip-rule');
		const opacityStr = getAttr(attrs, 'opacity');
		const d = optimizePathData(rawD);

		const entry: IconPath = { d };
		if (fillRule === 'evenodd' || fillRule === 'nonzero') entry.fillRule = fillRule;
		if (clipRule === 'evenodd' || clipRule === 'nonzero') entry.clipRule = clipRule;
		if (opacityStr !== undefined) {
			const opacity = Number(opacityStr);
			if (!Number.isFinite(opacity)) throw new Error(`${filename}: invalid opacity "${opacityStr}"`);
			entry.opacity = opacity;
		}
		paths.push(entry);
	}

	if (paths.length === 0) throw new Error(`${filename}: no <path> elements found`);

	const svgPaths = paths
		.map((path) => {
			const parts = [`d="${path.d}"`];
			if (path.fillRule) parts.push(`fill-rule="${path.fillRule}"`);
			if (path.clipRule) parts.push(`clip-rule="${path.clipRule}"`);
			if (path.opacity !== undefined) parts.push(`opacity="${path.opacity}"`);
			return `<path ${parts.join(' ')}/>`;
		})
		.join('\n');

	const optimizedSvg = `<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg">\n${svgPaths}\n</svg>\n`;
	return { paths, optimizedSvg };
}

function renderIconComponent(paths: IconPath[]): string {
	const serialized = JSON.stringify(paths, null, '\t')
		.split('\n')
		.map((line, index) => (index === 0 ? line : `\t${line}`))
		.join('\n');

	return `<!-- Generated by scripts/build-icons.ts — do not edit manually. -->
<script lang="ts">
\timport Icon from './Icon.svelte';
\timport type { IconPath, IconProps } from './types';

\tconst paths: readonly IconPath[] = ${serialized};

\tlet props: IconProps = $props();
</script>

<Icon {paths} {...props} />
`;
}

function renderTypesFile(names: string[]): string {
	const list = names.map((name) => `\t'${name}'`).join(',\n');
	return `// Generated by scripts/build-icons.ts — do not edit manually.
import type { SVGAttributes } from 'svelte/elements';

export type IconPath = {
	d: string;
	fillRule?: 'evenodd' | 'nonzero';
	clipRule?: 'evenodd' | 'nonzero';
	opacity?: number;
};

export type IconProps = Omit<SVGAttributes<SVGSVGElement>, 'viewBox' | 'width' | 'height' | 'fill' | 'class'> & {
	size?: number | string;
	label?: string;
	class?: string;
};

export const iconNames = [
${list}
] as const;

export type IconName = (typeof iconNames)[number];
`;
}

function renderIndexFile(entries: { name: string; component: string }[]): string {
	const exports = entries
		.map(({ component }) => `export { default as ${component} } from './${component}.svelte';`)
		.join('\n');
	return `// Generated by scripts/build-icons.ts — do not edit manually.
export { default as Icon } from './Icon.svelte';
export { iconNames, type IconName, type IconPath, type IconProps } from './types';
${exports}
`;
}

function syncFile(filePath: string, nextContent: string, drifts: string[]): void {
	let current = '';
	try {
		current = readFileSync(filePath, 'utf8');
	} catch {
		current = '';
	}
	if (current === nextContent) return;
	if (CHECK_MODE) {
		drifts.push(filePath);
	} else {
		writeFileSync(filePath, nextContent, 'utf8');
	}
}

function main(): void {
	const files = readdirSync(ICONS_DIR)
		.filter((file) => file.endsWith('.svg'))
		.sort();

	if (files.length === 0) {
		throw new Error(`No SVG files found in ${ICONS_DIR}`);
	}

	const entries: { name: string; component: string; paths: IconPath[] }[] = [];
	const seenComponents = new Set<string>();
	const drifts: string[] = [];
	let rawBytes = 0;
	let optimizedBytes = 0;

	for (const file of files) {
		const filePath = join(ICONS_DIR, file);
		const raw = readFileSync(filePath, 'utf8');
		rawBytes += Buffer.byteLength(raw, 'utf8');

		const { paths, optimizedSvg } = parseAndOptimizeSvg(file, raw);
		optimizedBytes += Buffer.byteLength(optimizedSvg, 'utf8');
		syncFile(filePath, optimizedSvg, drifts);

		const name = basename(file, '.svg');
		const component = toPascalCase(name);
		if (seenComponents.has(component)) {
			throw new Error(`Duplicate PascalCase component name "${component}" from "${file}"`);
		}
		seenComponents.add(component);
		entries.push({ name, component, paths });
	}

	syncFile(join(OUT_DIR, 'types.ts'), renderTypesFile(entries.map((entry) => entry.name)), drifts);
	for (const entry of entries) {
		syncFile(join(OUT_DIR, `${entry.component}.svelte`), renderIconComponent(entry.paths), drifts);
	}
	syncFile(join(OUT_DIR, 'index.ts'), renderIndexFile(entries), drifts);

	const expectedFiles = new Set([
		'Icon.svelte',
		'types.ts',
		'index.ts',
		...entries.map((entry) => `${entry.component}.svelte`)
	]);
	for (const existing of readdirSync(OUT_DIR)) {
		if (existing.endsWith('.spec.ts')) continue;
		if (!expectedFiles.has(existing)) {
			const stalePath = join(OUT_DIR, existing);
			if (CHECK_MODE) drifts.push(stalePath);
			else rmSync(stalePath);
		}
	}

	if (CHECK_MODE) {
		if (drifts.length > 0) {
			console.error(`Icon artifacts out of sync (${drifts.length} file(s)):\n${drifts.join('\n')}`);
			process.exit(1);
		}
		console.log(`Verified ${entries.length} icons are optimized and in sync.`);
		return;
	}

	const saved = rawBytes - optimizedBytes;
	const pct = rawBytes > 0 ? ((saved / rawBytes) * 100).toFixed(1) : '0.0';
	console.log(
		`Built ${entries.length} icons (${rawBytes}B -> ${optimizedBytes}B, saved ${saved}B / ${pct}%).`
	);
}

main();
