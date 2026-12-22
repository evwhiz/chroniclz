import React from 'react';

export interface FantasyIconProps {
  size?: number | string;
  color?: string;
  fill?: string;
  opacity?: number | string;
  className?: string;
  style?: React.CSSProperties;
  strokeWidth?: number;
}

const DEFAULT_INK = '#0b0d14';

function useGid(prefix: string): string {
  const id = React.useId().replace(/:/g, '');
  return `${prefix}-${id}`;
}

interface FrameProps extends FantasyIconProps {
  viewBox?: string;
  children: React.ReactNode;
}

const IconSvg: React.FC<FrameProps> = ({
  size = 16,
  opacity,
  className,
  style,
  viewBox = '0 0 24 24',
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox={viewBox}
    fill="none"
    opacity={opacity}
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
    style={{
      display: 'inline-block',
      flexShrink: 0,
      verticalAlign: 'middle',
      filter: 'drop-shadow(0 1px 1.2px rgba(0, 0, 0, 0.55))',
      ...style,
    }}
  >
    {children}
  </svg>
);

const GoldDefs: React.FC<{ id: string; color?: string }> = ({ id, color }) =>
  color && color !== 'currentColor' ? (
    <linearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#fff8d6" stopOpacity="0.92" />
      <stop offset="45%" stopColor={color} />
      <stop offset="100%" stopColor={color} stopOpacity="0.72" />
    </linearGradient>
  ) : (
    <linearGradient id={id} x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stopColor="#fff5c2" />
      <stop offset="48%" stopColor="#e5be52" />
      <stop offset="100%" stopColor="#8c6316" />
    </linearGradient>
  );

// -----------------------------------------------------------------------------
// Combat, Martial & Heraldic Icons
// -----------------------------------------------------------------------------

export const IconSword: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sw');
  const b = useGid('bl');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
        <linearGradient id={b} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="55%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>
      <path d="M19.5 3.5l1 1-9.6 9.6-1.8-.4-.4-1.8L18.3 2.3l1.2 1.2z" fill={`url(#${b})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M12.2 12.6L19 5.8" stroke="#ffffff" strokeWidth="0.8" strokeOpacity="0.6" strokeLinecap="round" />
      <path d="M6.3 10.7l7 7-1.6 1.6-1.9-1.9-3.6 3.6-2-2 3.6-3.6-1.9-1.9 1.4-2.8z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="4.6" cy="19.4" r="1.7" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
    </IconSvg>
  );
};

export const IconCrossedSwords: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('xs');
  const b = useGid('xb');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
        <linearGradient id={b} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="55%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
      </defs>
      <path d="M20.5 3.5l-1.3-.2-8.4 8.4 1.5 1.5 8.4-8.4-.2-1.3z" fill={`url(#${b})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M3.5 3.5l1.3-.2 10.6 10.6-1.5 1.5L3.3 4.8l.2-1.3z" fill={`url(#${b})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M12.5 12l3.8 3.8-1.4 1.4-3.8-3.8" fill={`url(#${b})`} stroke={DEFAULT_INK} strokeWidth="1" />
      <path d="M4.2 14.2l5.6 5.6-1.4 1.4-1.5-1.5-2.6 2.6-1.7-1.7 2.6-2.6-1.5-1.5.5-2.3z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M19.8 14.2l-5.6 5.6 1.4 1.4 1.5-1.5 2.6 2.6 1.7-1.7-2.6-2.6 1.5-1.5-.5-2.3z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="1.4" fill="#fae396" stroke={DEFAULT_INK} strokeWidth="0.9" />
    </IconSvg>
  );
};

export const IconShield: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sh');
  const f = useGid('sf');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
        <linearGradient id={f} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#2b3d6e" />
          <stop offset="55%" stopColor="#17203a" />
          <stop offset="100%" stopColor="#0d1222" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2l8.2 3v6.2c0 5.3-3.4 9.2-8.2 10.6C7.2 20.6 3.8 16.7 3.8 11.4V5.2L12 2.2z"
        fill={`url(#${f})`}
        stroke={`url(#${g})`}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 4.6v14.8" stroke={`url(#${g})`} strokeWidth="1.1" strokeOpacity="0.65" />
      <path d="M12 7.2l3 4.3-3 4.3-3-4.3 3-4.3z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="0.9" />
    </IconSvg>
  );
};

export const IconCrown: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('cr');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M3.2 17.6L2.2 8.2l5 3.8L12 5.4l4.8 6.6 5-3.8-1 9.4H3.2z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <rect x="3.2" y="17.4" width="17.6" height="2.8" rx="1" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" />
      <circle cx="12" cy="14" r="1.5" fill="#dc2626" stroke={DEFAULT_INK} strokeWidth="0.8" />
      <circle cx="7.2" cy="14.8" r="1.1" fill="#38bdf8" stroke={DEFAULT_INK} strokeWidth="0.7" />
      <circle cx="16.8" cy="14.8" r="1.1" fill="#4ade80" stroke={DEFAULT_INK} strokeWidth="0.7" />
      <circle cx="12" cy="4.8" r="1.1" fill="#fff5c2" stroke={DEFAULT_INK} strokeWidth="0.7" />
    </IconSvg>
  );
};

export const IconPlayCrest: React.FC<FantasyIconProps> = (props) => {
  const isCurrent = props.color === 'currentColor' || props.fill === 'currentColor';
  const g = useGid('pl');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M6.2 3.8l13.4 8.2-13.4 8.2V3.8z"
        fill={isCurrent ? 'currentColor' : `url(#${g})`}
        stroke={isCurrent ? 'rgba(0,0,0,0.45)' : DEFAULT_INK}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M8.5 7.4l7.4 4.6-7.4 4.6V7.4z" fill="#ffffff" fillOpacity={isCurrent ? 0.25 : 0.22} />
    </IconSvg>
  );
};

export const IconSkull: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sk');
  return (
    <IconSvg {...props}>
      <defs>
        <linearGradient id={g} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#f5f0e1" />
          <stop offset="65%" stopColor="#cbbda0" />
          <stop offset="100%" stopColor="#7f735d" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.5C7.3 2.5 4 5.9 4 10.2c0 2.8 1.2 5 3.2 6.2v2.9c0 .7.5 1.2 1.2 1.2h7.2c.7 0 1.2-.5 1.2-1.2v-2.9c2-1.2 3.2-3.4 3.2-6.2 0-4.3-3.3-7.7-8-7.7z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <ellipse cx="8.8" cy="10.8" rx="2" ry="2.2" fill="#0b1116" />
      <ellipse cx="15.2" cy="10.8" rx="2" ry="2.2" fill="#0b1116" />
      <circle cx="8.8" cy="10.8" r="0.9" fill={props.color ?? '#34d399'} />
      <circle cx="15.2" cy="10.8" r="0.9" fill={props.color ?? '#34d399'} />
      <path d="M12 12.6l-1.1 2h2.2l-1.1-2z" fill="#0b1116" />
      <path d="M9.6 17.6v2.7M12 17.6v2.7M14.4 17.6v2.7" stroke="#0b1116" strokeWidth="1.1" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconCastleTower: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ct');
  const r = useGid('cr');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
        <linearGradient id={r} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>
      <path
        d="M4 21V9h2.2v2H8.4V9h2.2v2h2.8V9h2.2v2h2.2V9H20v12H4z"
        fill={`url(#${r})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M9 11V4.5l3-2 3 2V11H9z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M10 21v-4.2c0-1.1.9-2 2-2s2 .9 2 2V21h-4z" fill="#0b0d14" stroke={`url(#${g})`} strokeWidth="1" />
      <path d="M6.2 14h1.4v2H6.2zM16.4 14h1.4v2h-1.4z" fill="#fae396" />
    </IconSvg>
  );
};

export const IconFlagRetreat: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('fl');
  const b = useGid('fb');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} />
        <linearGradient id={b} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={props.color ?? '#f87171'} />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
      </defs>
      <path d="M5.5 3v18.5" stroke={`url(#${g})`} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="5.5" cy="3" r="1.5" fill="#fff5c2" stroke={DEFAULT_INK} strokeWidth="1" />
      <path
        d="M6.2 4.6c3.2-1.5 6.8 1.5 11.8-.3v9.2c-5 1.8-8.6-1.2-11.8.3V4.6z"
        fill={`url(#${b})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M9.5 9.2h5.2" stroke="#fae396" strokeWidth="1.2" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconAutoBattle: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ab');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="6" y="6" width="12" height="12" rx="2.2" fill="#172036" stroke={`url(#${g})`} strokeWidth="1.7" />
      <path d="M9.5 2.5v3M14.5 2.5v3M9.5 18.5v3M14.5 18.5v3M2.5 9.5h3M2.5 14.5h3M18.5 9.5h3M18.5 14.5h3" stroke={`url(#${g})`} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 8.2l3 3.8-3 3.8-3-3.8 3-3.8z" fill="#38bdf8" stroke="#bae6fd" strokeWidth="0.9" />
    </IconSvg>
  );
};

export const IconCrosshair: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ch');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="12" cy="12" r="7.5" stroke={`url(#${g})`} strokeWidth="1.8" fill="rgba(56,189,248,0.12)" />
      <path d="M12 2.2v4.3M12 17.5v4.3M2.2 12h4.3M17.5 12h4.3" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2.2" fill={props.color ?? '#38bdf8'} stroke={DEFAULT_INK} strokeWidth="0.9" />
    </IconSvg>
  );
};

// -----------------------------------------------------------------------------
// Magic, Skills & Exploration Icons
// -----------------------------------------------------------------------------

export const IconSpellbook: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sb');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M2.5 5.2c2.8-1 6.2-.9 9.5 1.1 3.3-2 6.7-2.1 9.5-1.1v13.2c-3-.9-6.2-.7-9.5 1.3-3.3-2-6.5-2.2-9.5-1.3V5.2z"
        fill="#24304f"
        stroke={`url(#${g})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M4.3 6.8c2.4-.5 4.9-.2 7.2 1.2v9.6c-2.3-1.2-4.8-1.4-7.2-.9V6.8z" fill="#efe4c6" />
      <path d="M19.7 6.8c-2.4-.5-4.9-.2-7.2 1.2v9.6c2.3-1.2 4.8-1.4 7.2-.9V6.8z" fill="#e5d6b0" />
      <path d="M12 6.4v13.1" stroke={`url(#${g})`} strokeWidth="1.3" />
      <path d="M16 9.2l.8 1.6 1.6.8-1.6.8-.8 1.6-.8-1.6-1.6-.8 1.6-.8.8-1.6z" fill="#2563eb" />
    </IconSvg>
  );
};

export const IconChronicleBook: React.FC<FantasyIconProps> = (props) => <IconSpellbook {...props} />;

export const IconWandArcane: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('wa');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4 20L15.2 8.8l1.6 1.6L5.6 21.6 4 20z" fill="#6b4423" stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M14 7.5l2.5 2.5 1.8-1.8-2.5-2.5L14 7.5z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1" />
      <path d="M17.5 2.2l1.2 2.9 2.9 1.2-2.9 1.2-1.2 2.9-1.2-2.9-2.9-1.2 2.9-1.2 1.2-2.9z" fill="#38bdf8" stroke="#fff5c2" strokeWidth="0.9" strokeLinejoin="round" />
      <circle cx="8" cy="6.2" r="1" fill="#fae396" />
      <circle cx="19.5" cy="14" r="0.9" fill="#93c5fd" />
    </IconSvg>
  );
};

export const IconSparkleStar: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sp');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M12 2.2l2.3 6.9 6.9 2.3-6.9 2.3L12 20.6l-2.3-6.9-6.9-2.3 6.9-2.3L12 2.2z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="18.8" cy="5.2" r="1.4" fill="#fff8d6" />
      <circle cx="5.2" cy="18.2" r="1.1" fill="#bae6fd" />
    </IconSvg>
  );
};

export const IconStar: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('st');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M12 2.4l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.5l-5.9 3.3 1.2-6.7-4.9-4.7 6.7-.9L12 2.4z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </IconSvg>
  );
};

export const IconFlamePower: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('fm');
  return (
    <IconSvg {...props}>
      <defs>
        <linearGradient id={g} x1="50%" y1="100%" x2="50%" y2="0%">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="55%" stopColor={props.color ?? '#f97316'} />
          <stop offset="100%" stopColor="#fde047" />
        </linearGradient>
      </defs>
      <path
        d="M12.4 2.4c1.8 3.2 6.6 5.6 6.6 11.1A7 7 0 1 1 5 13.5c0-2.6 1.5-5.1 3.1-6.5-.1 1.8.6 2.8 1.5 3.1-.4-3.3 1-6.1 2.8-7.7z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M12 11.2c1.4 1.6 2.8 3.1 2.8 5a2.8 2.8 0 0 1-5.6 0c0-1.9 1.4-3.4 2.8-5z" fill="#fff3b0" />
    </IconSvg>
  );
};

export const IconZap: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('zp');
  return (
    <IconSvg {...props}>
      <defs>
        <linearGradient id={g} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff8cc" />
          <stop offset="50%" stopColor={props.color ?? '#38bdf8'} />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <path
        d="M13.6 2L4.5 13.4h6.3L9.4 22l10.1-11.8h-6.4L13.6 2z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </IconSvg>
  );
};

export const IconCloverLuck: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('cl');
  return (
    <IconSvg {...props}>
      <defs>
        <linearGradient id={g} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#bbf7d0" />
          <stop offset="55%" stopColor={props.color ?? '#22c55e'} />
          <stop offset="100%" stopColor="#14532d" />
        </linearGradient>
      </defs>
      <path d="M12 13v8.2" stroke="#166534" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="12" cy="6.8" r="3.4" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <circle cx="6.8" cy="11.8" r="3.4" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <circle cx="17.2" cy="11.8" r="3.4" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <circle cx="12" cy="11.8" r="1.5" fill="#fef08a" />
    </IconSvg>
  );
};

export const IconCompassRose: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('co');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="12" cy="12" r="9" fill="#13192c" stroke={`url(#${g})`} strokeWidth="1.8" />
      <path d="M12 4.4l2.2 5.4L19.6 12l-5.4 2.2L12 19.6l-2.2-5.4L4.4 12l5.4-2.2L12 4.4z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1" strokeLinejoin="round" />
      <path d="M12 4.4l1.9 6.6-1.9 1-1.9-1L12 4.4z" fill="#ef4444" />
      <circle cx="12" cy="12" r="1.6" fill="#fff8d6" stroke={DEFAULT_INK} strokeWidth="0.8" />
    </IconSvg>
  );
};

export const IconHorseshoe: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('hs');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path
        d="M12 2.8l7.2 17.5-7.2-3.7-7.2 3.7L12 2.8z"
        fill={`url(#${g})`}
        stroke={DEFAULT_INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M12 5.5v10.5l4.4 2.2L12 5.5z" fill="#fff8d6" fillOpacity="0.32" />
    </IconSvg>
  );
};

export const IconMapScroll: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ms');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M3 6.2l6-2.4 6 2.4 6-2.4v14l-6 2.4-6-2.4-6 2.4V6.2z" fill="#dfd1ae" stroke={`url(#${g})`} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 3.8v14M15 6.2v14" stroke="#8f6c32" strokeWidth="1.2" />
      <path d="M5.6 12.2c2.2-1.8 4.4 1.6 6.8-.6 1.6-1.4 3.4-.6 5.2 1.2" stroke="#991b1b" strokeWidth="1.4" strokeDasharray="2 1.5" strokeLinecap="round" />
      <circle cx="17.5" cy="12.7" r="1.2" fill="#dc2626" />
    </IconSvg>
  );
};

export const IconScrollText: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sc');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M6.5 3.5h11a2.5 2.5 0 0 1 2.5 2.5v2H17v10.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z" fill="#e8dab8" stroke={`url(#${g})`} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8 8.4h6.5M8 11.8h6.5M8 15.2h4.2" stroke="#5c431d" strokeWidth="1.4" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconShovel: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sv');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M16.5 3.2l4.3 4.3-2.2 2.2-4.3-4.3 2.2-2.2z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M16.4 7.6L9.2 14.8" stroke="#92602b" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M9.6 12.6l2.8 2.8-5.2 5.2c-1.4 1.4-3.3 1-4.1.2s-1.2-2.7.2-4.1l6.3-4.1z" fill="#cbd5e1" stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconLayers: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ly');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M12 3l9 4.8-9 4.8-9-4.8L12 3z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M3 12.4l9 4.8 9-4.8" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 16.8l9 4.8 9-4.8" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconDicesRune: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('dc');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.2" fill="#1e2438" stroke={`url(#${g})`} strokeWidth="1.8" />
      <circle cx="8" cy="8" r="1.4" fill="#fae396" />
      <circle cx="16" cy="8" r="1.4" fill="#fae396" />
      <circle cx="12" cy="12" r="1.6" fill="#38bdf8" />
      <circle cx="8" cy="16" r="1.4" fill="#fae396" />
      <circle cx="16" cy="16" r="1.4" fill="#fae396" />
    </IconSvg>
  );
};

export const IconHourglass: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('hg');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M5.5 3h13v2.4h-13V3zM5.5 18.6h13V21h-13v-2.4z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <path d="M7.2 5.4h9.6c0 3.2-1.8 5.2-4.8 6.6 3 1.4 4.8 3.4 4.8 6.6H7.2c0-3.2 1.8-5.2 4.8-6.6-3-1.4-4.8-3.4-4.8-6.6z" fill="rgba(148,163,184,0.22)" stroke={`url(#${g})`} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M8.8 7.5h6.4c-.3 1.6-1.4 2.8-3.2 3.6-1.8-.8-2.9-2-3.2-3.6z" fill="#f5c542" />
      <path d="M12 13.8l3.4 4.1H8.6L12 13.8z" fill="#f5c542" />
    </IconSvg>
  );
};

export const IconCalendarSun: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('cs');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="3" y="4.8" width="18" height="16.2" rx="2.4" fill="#1b2136" stroke={`url(#${g})`} strokeWidth="1.6" />
      <path d="M3 9.5h18" stroke={`url(#${g})`} strokeWidth="1.4" />
      <path d="M7.5 2.5v4.2M16.5 2.5v4.2" stroke={`url(#${g})`} strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="15.2" r="2.8" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="0.9" />
    </IconSvg>
  );
};

// -----------------------------------------------------------------------------
// Economy, Inventory, Trophies & Rewards
// -----------------------------------------------------------------------------

export const IconTrophyChalice: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('tr');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M7 3.2h10v6.2a5 5 0 0 1-10 0V3.2z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M7 5H4.2a2.5 2.5 0 0 0 2.8 4.4M17 5h2.8A2.5 2.5 0 0 1 17 9.4" stroke={`url(#${g})`} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 14.4v3.4M8.5 17.8h7v2.6h-7v-2.6z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="12" cy="8.2" r="1.5" fill="#dc2626" />
    </IconSvg>
  );
};

export const IconAward: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('aw');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M8.5 13.5l-1.5 8 5-2.6 5 2.6-1.5-8" fill="#1d4ed8" stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="12" cy="9.2" r="6" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.3" />
      <path d="M12 5.8l1.1 2.2 2.4.3-1.7 1.7.4 2.4-2.2-1.2-2.2 1.2.4-2.4L8.5 8.3l2.4-.3L12 5.8z" fill="#fff8d6" />
    </IconSvg>
  );
};

export const IconCoins: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('cn');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <ellipse cx="9.5" cy="9.5" rx="6" ry="4.5" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" />
      <ellipse cx="14.2" cy="14.5" rx="6" ry="4.5" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" />
      <path d="M9.5 7.5v4M14.2 12.5v4" stroke="#78520b" strokeWidth="1.2" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconBackpack: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('bp');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M9 5.5V4a3 3 0 0 1 6 0v1.5" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" />
      <rect x="4.5" y="6" width="15" height="14.5" rx="3.2" fill="#6b4423" stroke={`url(#${g})`} strokeWidth="1.5" />
      <path d="M4.5 11.5h15" stroke={`url(#${g})`} strokeWidth="1.4" />
      <rect x="10.2" y="10" width="3.6" height="3.8" rx="0.8" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1" />
    </IconSvg>
  );
};

export const IconAnchor: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('an');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="12" cy="5.2" r="2.2" stroke={`url(#${g})`} strokeWidth="1.8" />
      <path d="M12 7.4v13M8.2 10.5h7.6M5 14a7 7 0 0 0 14 0" stroke={`url(#${g})`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconHammer: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('hm');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M13.2 10.2l-8.4 8.4 1.8 1.8 8.4-8.4" fill="#92602b" stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M11.8 5.2l3-2.2 5.4 5.4-2.2 3-1.8-.4-4-4-.4-1.8z" fill="#cbd5e1" stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M13.4 4.4l4.8 4.8" stroke={`url(#${g})`} strokeWidth="1.2" />
    </IconSvg>
  );
};

export const IconBuilding: React.FC<FantasyIconProps> = (props) => <IconCastleTower {...props} />;

export const IconHandshake: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('hk');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M3 12l4.2-4.2 3.2 2.4 2.8-2.4 3.6 2.8L21 12l-3.8 5.2-3.2 2.4-4-2.6-3-2.2L3 12z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M8.5 13l3 2.5M11.5 11.2l3 2.4" stroke="#6b4423" strokeWidth="1.3" strokeLinecap="round" />
    </IconSvg>
  );
};

// -----------------------------------------------------------------------------
// Audio, Controls & System Icons
// -----------------------------------------------------------------------------

export const IconSoundOn: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('so');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4v-5z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M16 9a4.5 4.5 0 0 1 0 6M18.6 6.4a8 8 0 0 1 0 11.2" stroke={`url(#${g})`} strokeWidth="1.7" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconSoundOff: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sx');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4v-5z" fill="#64748b" stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M16 9l5 6M21 9l-5 6" stroke="#f87171" strokeWidth="2" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconPauseMenu: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('pa');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="6" y="4.5" width="4.4" height="15" rx="1.2" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" />
      <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.2" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" />
    </IconSvg>
  );
};

export const IconGrid: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('gr');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" fill="rgba(212,175,55,0.08)" stroke={`url(#${g})`} strokeWidth="1.6" />
      <path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" stroke={`url(#${g})`} strokeWidth="1.2" strokeOpacity="0.85" />
    </IconSvg>
  );
};

export const IconSliders: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('sl');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4 6h16M4 12h16M4 18h16" stroke={`url(#${g})`} strokeWidth="1.7" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="8.5" cy="6" r="2.3" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <circle cx="15.5" cy="12" r="2.3" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <circle cx="10" cy="18" r="2.3" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
    </IconSvg>
  );
};

export const IconFolderOpen: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('fo');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v1H3V7z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M2.5 10h19l-2 9.2a1.6 1.6 0 0 1-1.6 1.3H6.1a1.6 1.6 0 0 1-1.6-1.3L2.5 10z" fill="#3a2f1d" stroke={`url(#${g})`} strokeWidth="1.4" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconSave: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('svs');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M5 3.5h11.5l4 4V19a1.8 1.8 0 0 1-1.8 1.8H5.3A1.8 1.8 0 0 1 3.5 19V5.3A1.8 1.8 0 0 1 5.3 3.5H5z" fill="#232b42" stroke={`url(#${g})`} strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="7.5" y="3.5" width="7.2" height="5" rx="0.8" fill={`url(#${g})`} />
      <rect x="7" y="13" width="10" height="7.6" rx="1" fill="#e5d6b0" stroke={DEFAULT_INK} strokeWidth="1" />
    </IconSvg>
  );
};

export const IconDownload: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('dl');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M12 3.5v10.5M7.5 10l4.5 4.8L16.5 10" stroke={`url(#${g})`} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 17v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconUpload: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ul');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M12 14.5V4M7.5 8.5L12 3.8l4.5 4.7" stroke={`url(#${g})`} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 17v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconKeyboard: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('kb');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <rect x="2.5" y="6" width="19" height="12" rx="2.2" fill="#1e2438" stroke={`url(#${g})`} strokeWidth="1.5" />
      <path d="M6 10h2M10 10h2M14 10h2M18 10h0.5M7 14h10" stroke="#fae396" strokeWidth="1.6" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconLogOut: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('lo');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M9.5 4H5.8A1.8 1.8 0 0 0 4 5.8v12.4A1.8 1.8 0 0 0 5.8 20h3.7" stroke={`url(#${g})`} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M10 12h10M16 8l4 4-4 4" stroke={props.color ?? '#f87171'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconTrash: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13" stroke={props.color ?? '#f87171'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="rgba(239,68,68,0.12)" />
    <path d="M10 11v5.5M14 11v5.5" stroke={props.color ?? '#f87171'} strokeWidth="1.5" strokeLinecap="round" />
  </IconSvg>
);

export const IconUsers: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('us');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="9.2" cy="8.2" r="3.4" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" />
      <path d="M3 19.5c0-3.3 2.8-5.5 6.2-5.5s6.2 2.2 6.2 5.5" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="16.4" cy="9.4" r="2.5" fill="#cbd5e1" stroke={DEFAULT_INK} strokeWidth="1" />
      <path d="M16 14.8c2.6.2 4.6 1.8 4.8 4.4" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconInfo: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('in');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="12" cy="12" r="9" fill="#17203a" stroke={`url(#${g})`} strokeWidth="1.7" />
      <circle cx="12" cy="7.6" r="1.2" fill="#fae396" />
      <path d="M12 11.2v5.4" stroke="#fae396" strokeWidth="2" strokeLinecap="round" />
    </IconSvg>
  );
};

export const IconAlert: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path
      d="M12 3L2.6 20h18.8L12 3z"
      fill="rgba(245,158,11,0.22)"
      stroke={props.color ?? '#fbbf24'}
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M12 9.4v4.8" stroke={props.color ?? '#fde68a'} strokeWidth="2.1" strokeLinecap="round" />
    <circle cx="12" cy="17" r="1.15" fill={props.color ?? '#fde68a'} />
  </IconSvg>
);

export const IconCheck: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path
      d="M4.5 12.6l5 5 10-10.4"
      stroke={props.color ?? '#4ade80'}
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </IconSvg>
);

export const IconLock: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('lk');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" stroke={`url(#${g})`} strokeWidth="2" strokeLinecap="round" />
      <rect x="5" y="10.8" width="14" height="10" rx="2" fill="#23283c" stroke={`url(#${g})`} strokeWidth="1.5" />
      <circle cx="12" cy="15.4" r="1.6" fill={`url(#${g})`} />
    </IconSvg>
  );
};

export const IconCloseRune: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path
      d="M6 6l12 12M18 6L6 18"
      stroke={props.color ?? '#f3e5b8'}
      strokeWidth="2.3"
      strokeLinecap="round"
    />
  </IconSvg>
);

export const IconExchangeArrows: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ex');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4 8.5h15M15.5 5l3.8 3.5-3.8 3.5M20 15.5H5M8.5 12L4.7 15.5 8.5 19" stroke={`url(#${g})`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconArrowLeft: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path d="M19 12H5.5M10.5 6.8L5 12l5.5 5.2" stroke={props.color ?? '#fae396'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </IconSvg>
);

export const IconArrowRight: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path d="M5 12h13.5M13.5 6.8L19 12l-5.5 5.2" stroke={props.color ?? '#fae396'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </IconSvg>
);

export const IconArrowUpCircle: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('au');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <circle cx="12" cy="12" r="9" fill="#17203a" stroke={`url(#${g})`} strokeWidth="1.6" />
      <path d="M12 16.5v-9M8 11.2l4-4 4 4" stroke={`url(#${g})`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconFastForward: React.FC<FantasyIconProps> = (props) => {
  const g = useGid('ff');
  return (
    <IconSvg {...props}>
      <defs>
        <GoldDefs id={g} color={props.color} />
      </defs>
      <path d="M4.5 6l7.5 6-7.5 6V6zM12.5 6L20 12l-7.5 6V6z" fill={`url(#${g})`} stroke={DEFAULT_INK} strokeWidth="1.1" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconRotateCcw: React.FC<FantasyIconProps> = (props) => (
  <IconSvg {...props}>
    <path d="M4.5 11.5a7.5 7.5 0 1 1 2.2 5.4" stroke={props.color ?? '#fb923c'} strokeWidth="2" strokeLinecap="round" />
    <path d="M4.5 5.5v6h6" stroke={props.color ?? '#fb923c'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </IconSvg>
);

export const IconChevron: React.FC<FantasyIconProps & { dir?: 'up' | 'down' | 'left' | 'right' }> = ({
  dir = 'down',
  color,
  ...rest
}) => {
  const path =
    dir === 'up'
      ? 'M6 15l6-6 6 6'
      : dir === 'left'
        ? 'M15 6l-6 6 6 6'
        : dir === 'right'
          ? 'M9 6l6 6-6 6'
          : 'M6 9l6 6 6-6';
  return (
    <IconSvg {...rest}>
      <path d={path} stroke={color ?? '#fae396'} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </IconSvg>
  );
};

export const IconChevronUp: React.FC<FantasyIconProps> = (p) => <IconChevron {...p} dir="up" />;
export const IconChevronDown: React.FC<FantasyIconProps> = (p) => <IconChevron {...p} dir="down" />;
export const IconChevronLeft: React.FC<FantasyIconProps> = (p) => <IconChevron {...p} dir="left" />;
export const IconChevronRight: React.FC<FantasyIconProps> = (p) => <IconChevron {...p} dir="right" />;
