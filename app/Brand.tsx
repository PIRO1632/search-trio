export function Mark() {
  return (
    <svg width="36" height="36" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M5 24 14 8" stroke="#20c3cd" strokeWidth="9" strokeLinecap="round" />
      <path d="M13 32 27 7" stroke="#5964fa" strokeWidth="9" strokeLinecap="round" />
      <path d="M26 32 35 16" stroke="#8654f6" strokeWidth="9" strokeLinecap="round" />
    </svg>
  )
}

// Small editorial illustration. All gradients and paths live inside the offline app.
export function Paper() {
  return (
    <svg viewBox="0 0 180 150" className="paper" aria-hidden="true">
      <defs>
        <linearGradient id="cover" x1="0%" y1="0%" x2="90%" y2="100%">
          <stop stopColor="#b9caff" />
          <stop offset="1" stopColor="#716afa" />
        </linearGradient>
        <linearGradient id="sheet" x1="20%" y1="0%" x2="70%" y2="100%">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#e3eaff" />
        </linearGradient>
        <linearGradient id="nib" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#6442f9" />
          <stop offset=".38" stopColor="#9c90ff" />
          <stop offset=".63" stopColor="#6851ed" />
          <stop offset="1" stopColor="#4533cb" />
        </linearGradient>
        <filter id="shade" x="-60%" width="220%" y="-60%" height="240%">
          <feDropShadow dx="1" dy="7" stdDeviation="6" floodColor="#494bbf" floodOpacity=".24" />
        </filter>
        <path id="star" d="M0 -13 Q1 -1 12 0 Q1 1 0 13 Q-1 1 -12 0 Q-1 -1 0 -13" />
      </defs>
      <g filter="url(#shade)">
        <rect
          x="43"
          y="19"
          width="77"
          height="101"
          rx="12"
          fill="url(#cover)"
          transform="rotate(-3 80 70)"
        />
        <g transform="rotate(12 91 70)">
          <rect x="53" y="17" width="77" height="103" rx="11" fill="#b1b7ff" />
          <rect
            x="53"
            y="14"
            width="77"
            height="103"
            rx="11"
            fill="url(#sheet)"
            stroke="white"
            strokeWidth="2"
          />
          <rect x="66" y="29" width="29" height="8" rx="4" fill="#7063fc" />
          {[48, 60, 72, 84, 96].map((y, i) => (
            <rect
              key={y}
              x="66"
              y={y}
              width={[50, 44, 50, 27, 18][i]}
              height="5"
              rx="2.5"
              fill="#bac4f9"
            />
          ))}
        </g>
      </g>
      <g transform="rotate(39 126 82)" filter="url(#shade)">
        <rect x="116" y="33" width="20" height="80" rx="6" fill="url(#nib)" />
        <path d="M116 109h20l-8.8 18q-1.2 3-2.6 0Z" fill="#ffdbb8" />
        <path d="M122 121h8l-3 7q-1 2-2 0Z" fill="#39328d" />
        <path d="M116 46h20v6h-20Z" fill="#d7dcff" />
      </g>
      <use href="#star" x="24" y="48" fill="#8b7afb" />
      <use href="#star" transform="translate(150 22) scale(.7)" fill="#7563f9" />
      <use href="#star" transform="translate(52 126) scale(.68)" fill="#26c6ce" />
      <circle cx="12" cy="79" r="3" fill="#b1bafa" />
      <circle cx="161" cy="104" r="4" fill="#beb3ff" />
    </svg>
  )
}
