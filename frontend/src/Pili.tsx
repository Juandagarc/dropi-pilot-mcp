import React from 'react';

// Pili: la caja de DropiPilot. Respira, parpadea y suelta "vapor" (líneas de velocidad) como Tazón en resto.
export type PiliMood = 'feliz' | 'guino' | 'sorprendido' | 'pensando' | 'orgulloso';

export default function Pili({ size = 64, mood = 'feliz', still = false }: { size?: number; mood?: PiliMood; still?: boolean }) {
  const eyeY = 74;
  const eye = (cx: number, wink = false) => wink
    ? <path d={`M${cx - 7} ${eyeY} q7 6 14 0`} fill="none" stroke="#2A1608" strokeWidth="5" strokeLinecap="round" />
    : (
      <g style={still ? undefined : { animation: 'dp-blink 4.2s infinite', transformOrigin: `${cx}px ${eyeY}px` }}>
        <ellipse cx={cx} cy={eyeY} rx={mood === 'sorprendido' ? 7.5 : 6.5} ry={mood === 'sorprendido' ? 9 : 8} fill="#2A1608" />
        <circle cx={cx + 2.2} cy={eyeY - 3} r="2.2" fill="#FFF3E4" />
      </g>
    );
  const mouth = {
    feliz: <path d="M88 90 q12 11 24 0" fill="#7A2E0B" stroke="#2A1608" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />,
    guino: <path d="M90 91 q12 7 22 -3" fill="none" stroke="#2A1608" strokeWidth="4.5" strokeLinecap="round" />,
    sorprendido: <ellipse cx="100" cy="94" rx="6" ry="7.5" fill="#7A2E0B" stroke="#2A1608" strokeWidth="3.5" />,
    pensando: <path d="M90 94 q5 -4 10 0 t10 0" fill="none" stroke="#2A1608" strokeWidth="4" strokeLinecap="round" />,
    orgulloso: <path d="M86 89 q14 14 28 0" fill="#7A2E0B" stroke="#2A1608" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />,
  }[mood];

  return (
    <svg width={size} height={size} viewBox="20 0 160 160" aria-hidden="true" style={{ overflow: 'visible', display: 'block' }}>
      {/* vapor / líneas de velocidad */}
      {!still && (
        <g stroke="#FFA552" strokeWidth="6" strokeLinecap="round" fill="none">
          {[72, 100, 128].map((x, i) => (
            <path key={x} d={`M${x} 34 q${i % 2 ? 7 : -7} -9 0 -18`} style={{ animation: `dp-wisp 2.2s ease-in-out ${i * 0.45}s infinite` }} />
          ))}
        </g>
      )}
      <g style={still ? undefined : { animation: 'dp-breathe 3.2s ease-in-out infinite', transformOrigin: '100px 150px' }}>
        <ellipse cx="100" cy="150" rx="46" ry="6" fill="rgba(0,0,0,0.35)" />
        {/* caja */}
        <rect x="46" y="46" width="108" height="98" rx="22" fill="#FF7A1A" />
        <rect x="46" y="46" width="108" height="98" rx="22" fill="url(#piliShade)" />
        {/* tapa */}
        <path d="M46 68 q0 -22 22 -22 h64 q22 0 22 22 z" fill="#FFA552" />
        {/* cinta */}
        <rect x="92" y="46" width="16" height="30" rx="3" fill="#FFE2C4" opacity="0.9" />
        {/* cachetes */}
        <ellipse cx="66" cy="92" rx="9" ry="5.5" fill="#FF4F2B" opacity={mood === 'orgulloso' || mood === 'guino' ? 0.75 : 0.5} />
        <ellipse cx="134" cy="92" rx="9" ry="5.5" fill="#FF4F2B" opacity={mood === 'orgulloso' || mood === 'guino' ? 0.75 : 0.5} />
        {eye(80)}
        {eye(120, mood === 'guino')}
        {mouth}
        {mood === 'pensando' && <circle cx="146" cy="40" r="5" fill="#FFF3E4" style={{ animation: 'dp-bob 1.4s ease-in-out infinite' }} />}
      </g>
      {(mood === 'orgulloso' || mood === 'guino') && !still && (
        <path d="M158 44 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4 l9 -4 z" fill="#F2B84B" style={{ animation: 'dp-twinkle 1.6s ease-in-out infinite', transformOrigin: '158px 57px' }} />
      )}
      <defs>
        <linearGradient id="piliShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="rgba(0,0,0,0)" />
          <stop offset="1" stopColor="rgba(122,46,11,0.35)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// Envoltorio para íconos de lucide: los hace "vivos" con una animación.
export function Live({ children, kind = 'bob' }: { children: React.ReactNode; kind?: 'bob' | 'breathe' | 'drive' | 'twinkle' | 'spin' | 'none' }) {
  return <span className={`dp-icon ${kind === 'none' ? '' : `dp-${kind}`}`}>{children}</span>;
}
