import React, { useMemo } from 'react';

/**
 * H-version day/night focus hero illustrations:
 * - Light / day mode: bright blue sky, rising sun & rays, fluffy white clouds,
 *   sunlit layered hills, distant birds, soft left readability veil.
 * - Dark / night mode: purple twilight sky, stars, soft moon glow,
 *   layered mountain ridges, pine forest silhouettes, left readability veil.
 */
export const DayHeroArtwork: React.FC<{ className?: string }> = ({ className = 'h-hero-scene' }) => (
  <svg className={className} viewBox="0 0 720 260" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="hDaySky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#1a62c9" />
        <stop offset="48%" stopColor="#439bf2" />
        <stop offset="82%" stopColor="#9ad8ff" />
        <stop offset="100%" stopColor="#dff4ff" />
      </linearGradient>
      <radialGradient id="hDaySunGlow" cx="85%" cy="34%" r="40%">
        <stop offset="0%" stopColor="#fff8c8" stopOpacity=".95" />
        <stop offset="24%" stopColor="#ffe78f" stopOpacity=".56" />
        <stop offset="56%" stopColor="#ffd570" stopOpacity=".16" />
        <stop offset="100%" stopColor="#ffd570" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="hDaySun" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fffbe0" />
        <stop offset="100%" stopColor="#ffd35b" />
      </linearGradient>
      <linearGradient id="hDayVeil" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#1352ad" stopOpacity=".78" />
        <stop offset="50%" stopColor="#1a67cc" stopOpacity=".52" />
        <stop offset="78%" stopColor="#2a80e0" stopOpacity=".08" />
        <stop offset="100%" stopColor="#2a80e0" stopOpacity="0" />
      </linearGradient>
    </defs>
    <rect width="720" height="260" fill="url(#hDaySky)" />
    <rect width="720" height="260" fill="url(#hDaySunGlow)" />
    <g opacity=".22" fill="#fff6cc">
      <polygon points="612,92 508,0 558,0" />
      <polygon points="612,92 670,0 720,0" />
      <polygon points="612,92 720,48 720,90" />
    </g>
    <circle cx="612" cy="92" r="52" fill="#fff5cc" opacity=".28" />
    <circle cx="612" cy="92" r="36" fill="url(#hDaySun)" />
    <g fill="#ffffff" opacity=".88">
      <ellipse cx="478" cy="64" rx="42" ry="13" />
      <circle cx="458" cy="58" r="17" />
      <circle cx="482" cy="50" r="21" />
      <circle cx="505" cy="60" r="14" />
    </g>
    <g fill="#ffffff" opacity=".95">
      <ellipse cx="648" cy="148" rx="58" ry="18" />
      <circle cx="617" cy="141" r="22" />
      <circle cx="651" cy="130" r="28" />
      <circle cx="683" cy="142" r="20" />
    </g>
    <g fill="#f4fbff" opacity=".76">
      <ellipse cx="515" cy="154" rx="44" ry="13" />
      <circle cx="496" cy="149" r="16" />
      <circle cx="520" cy="143" r="19" />
      <circle cx="542" cy="150" r="14" />
    </g>
    <path fill="#7ec4ee" opacity=".72" d="M0 184 Q140 144 280 176 T560 166 T720 152 V260 H0Z" />
    <path fill="#4f9fe0" opacity=".78" d="M0 202 Q155 170 330 200 T610 182 T720 190 V260 H0Z" />
    <path fill="#2d7dca" opacity=".68" d="M0 220 Q180 194 375 222 T720 204 V260 H0Z" />
    <path d="M510 86 q6 -6 12 0 q6 -6 12 0" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity=".75" />
    <path d="M538 72 q4 -4 8 0 q4 -4 8 0" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />
    <rect width="720" height="260" fill="url(#hDayVeil)" />
  </svg>
);

export const NightHeroArtwork: React.FC<{ className?: string }> = ({ className = 'h-hero-scene' }) => {
  const { trees, stars } = useMemo(() => {
    const t: Array<{ key: number; d: string }> = [];
    const s: Array<{ key: number; cx: number; cy: number; r: number }> = [];
    for (let i = 0; i < 48; i += 1) {
      const x = 330 + i * 9;
      const h = 10 + Math.abs(Math.sin(i * 18.3)) * 40;
      const y = 254 - (x - 330) * 0.19 + 8 * Math.sin(i * 0.3);
      t.push({
        key: i,
        d: `M${x} ${y}l-8 0 5 ${-h * 0.4} -3 0 6 ${-h * 0.6} 6 ${h * 0.6} -3 0 5 ${h * 0.4}Z`,
      });
      s.push({
        key: i,
        cx: 240 + ((i * 123) % 484),
        cy: 5 + ((i * 37) % 105),
        r: (i % 3) * 0.38 + 0.34,
      });
    }
    return { trees: t, stars: s };
  }, []);

  return (
    <svg className={className} viewBox="0 0 720 250" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="hNightSky" x2="0" y2="1">
          <stop stopColor="#535996" />
          <stop offset=".55" stopColor="#ac97d5" />
          <stop offset=".82" stopColor="#ffa889" />
        </linearGradient>
        <linearGradient id="hNightVeil">
          <stop stopColor="#202443" />
          <stop offset=".38" stopColor="#202443" stopOpacity=".93" />
          <stop offset="1" stopColor="#202443" stopOpacity=".02" />
        </linearGradient>
      </defs>
      <path fill="url(#hNightSky)" d="M0 0H720V250H0Z" />
      {stars.map((star) => (
        <circle key={star.key} cx={star.cx} cy={star.cy} r={star.r} fill="#fff" opacity=".58" />
      ))}
      <circle cx="590" cy="102" r="51" fill="#fff0ce" opacity=".14" />
      <circle cx="590" cy="102" r="36" fill="#ffe1be" />
      <path fill="#887db6" d="M0 150L400 88 466 131 512 110 577 150 640 108 668 117 720 75V250H0Z" />
      <path fill="#575685" d="M0 169L357 119 453 157 488 152 590 192 671 138 720 125V250H0Z" />
      <path fill="#34395e" d="M0 160L380 145 550 210 672 171 720 140V250H0Z" />
      <path fill="#171e3a" d="M0 188L390 200 522 233 720 166V250H0Z" />
      {trees.map((tree) => (
        <path key={tree.key} fill="#171e3a" d={tree.d} />
      ))}
      <path fill="url(#hNightVeil)" d="M0 0H720V250H0Z" />
    </svg>
  );
};
