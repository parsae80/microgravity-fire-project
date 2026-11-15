/** CSS-only flame for reduced motion or no WebGL. b >= 0.5 draws the Earth shape. */
export function FlameFallback({ b }: { b: number }) {
  const earth = b >= 0.5
  return (
    <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
      {earth ? (
        <div
          style={{
            height: '55%',
            aspectRatio: '1 / 2.2',
            borderRadius: '50% 50% 50% 50% / 65% 65% 35% 35%',
            background:
              'radial-gradient(ellipse at 50% 72%, #fff1b8 0%, #ffb347 22%, #ff5a1f 45%, rgba(255,90,31,0.25) 65%, transparent 75%)',
            filter: 'blur(2px)',
          }}
        />
      ) : (
        <div
          style={{
            height: '42%',
            aspectRatio: '1 / 1',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(96,165,250,0.10) 0%, rgba(96,165,250,0.12) 52%, rgba(165,200,255,0.85) 60%, rgba(29,78,216,0.35) 66%, transparent 72%)',
            boxShadow: '0 0 90px 10px rgba(59,130,246,0.25)',
          }}
        />
      )}
    </div>
  )
}
