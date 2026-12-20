/** Hero background photo: a tall crop on phones, a wide one from md up. */
export function HeroPhoto({ alt = "", priority = false }: { alt?: string; priority?: boolean }) {
  return (
    <picture>
      <source
        media="(min-width: 768px)"
        srcSet="/images/hero-player-wide.jpg"
        width={1672}
        height={941}
      />
      <img
        src="/images/hero-player-tall.jpg"
        alt={alt}
        width={941}
        height={1672}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        className="absolute inset-0 -z-10 size-full object-cover object-bottom opacity-50 md:object-[75%_center]"
      />
    </picture>
  );
}
