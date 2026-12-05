import Image from "next/image";

type LogoProps = {
  /** Figma "Tipo": full (Completo) for the sidebar and login, symbol (Símbolo) for small spaces. */
  type?: "full" | "symbol";
  /** Height in px; the Figma component is 96 and the sidebar uses 48. */
  height?: number;
  className?: string;
};

// Proportions of the Figma component (Logo, 96 px high).
const BASE_HEIGHT = 96;
const STRIPE_WIDTH = 320 / 9;

/** Kioskitos logo B: yellow awning with green letters. */
export function Logo({ type = "full", height = BASE_HEIGHT, className = "" }: LogoProps) {
  const scale = height / BASE_HEIGHT;
  const full = type === "full";
  const stripes = full ? 9 : 3;
  const stripeWidth = (full ? STRIPE_WIDTH : 32) * scale;

  return (
    <div
      role="img"
      aria-label="Kioskitos"
      className={`relative shrink-0 ${className}`}
      style={{ width: stripeWidth * stripes, height }}
    >
      {/* Awning: each stripe ends in a half circle. */}
      <div className="absolute inset-0 flex" aria-hidden="true">
        {Array.from({ length: stripes }, (_, i) => (
          <div
            key={i}
            className="h-full bg-yellow"
            style={{
              width: stripeWidth,
              borderBottomLeftRadius: stripeWidth / 2,
              borderBottomRightRadius: stripeWidth / 2,
            }}
          />
        ))}
      </div>
      {/* The logo always sits above the fold (login, sidebar), so it must not lazy load: it is the login's LCP. */}
      {full ? (
        <Image
          src="/brand/kioskitos-wordmark.svg"
          alt=""
          loading="eager"
          width={268.8 * scale}
          height={48.823 * scale}
          className="absolute"
          style={{ left: 25.6 * scale, top: 16.7 * scale }}
        />
      ) : (
        <Image
          src="/brand/kioskitos-k.svg"
          alt=""
          loading="eager"
          width={34.56 * scale}
          height={61.844 * scale}
          className="absolute"
          style={{ left: 30.72 * scale, top: 11 * scale }}
        />
      )}
    </div>
  );
}
