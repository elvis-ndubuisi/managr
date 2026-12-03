<script lang="ts">
	import type { IconPath, IconProps } from './types';

	let {
		paths,
		size = 16,
		label,
		class: className = '',
		'aria-hidden': ariaHidden,
		'aria-label': ariaLabel,
		...attributes
	}: IconProps & { paths: readonly IconPath[] } = $props();

	let resolvedLabel = $derived(ariaLabel ?? label);
	let resolvedHidden = $derived(ariaHidden ?? (resolvedLabel ? undefined : true));
</script>

<svg
	class={className ? `icon ${className}` : 'icon'}
	width={size}
	height={size}
	viewBox="0 0 16 16"
	fill="currentColor"
	role={resolvedLabel ? 'img' : undefined}
	aria-label={resolvedLabel}
	aria-hidden={resolvedHidden}
	{...attributes}
>
	{#each paths as path, index (index)}
		<path
			d={path.d}
			fill-rule={path.fillRule}
			clip-rule={path.clipRule}
			opacity={path.opacity}
		/>
	{/each}
</svg>
