// Illustrations for the "How to Save Electricity" page, drawn as inline SVG so
// there is nothing to download. One flat style: pale blue room, white and blue
// objects, yellow for energy or light. All decorative, so hidden from readers.

const C = {
  wall: '#dce9ff', floor: '#c3d7fb', line: '#8fb1ee', white: '#ffffff', ice: '#eff5ff',
  blue: '#246bfd', deep: '#103bb8', navy: '#0b1939', yellow: '#ffd84d', gold: '#f2b705', green: '#2f9e63'
};

function Room({ children }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect width="320" height="180" fill={C.wall}/>
      <rect y="146" width="320" height="34" fill={C.floor}/>
      {children}
    </svg>
  );
}

const Plant = ({ x, y = 146 }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0-14C-16-22-18-38-14-46-2-40 2-28 0-14ZM0-14C0-32 8-44 18-48 20-34 14-20 0-14Z" fill={C.green}/>
    <path d="M-10-16h20l-3 16h-14z" fill={C.white}/>
  </g>
);

function AirConditioner() {
  return (
    <Room>
      <rect x="28" y="44" width="62" height="72" rx="4" fill={C.white}/>
      <path d="M33 49h24v62H33zM61 49h24v62H61z" fill="#a9caff"/>
      <path d="M33 92l24-26v45H33zM61 84l24-20v47H61z" fill="#c5dcff"/>
      <rect x="126" y="30" width="136" height="44" rx="9" fill={C.white}/>
      <rect x="138" y="60" width="112" height="6" rx="3" fill={C.deep}/>
      <rect x="208" y="38" width="42" height="17" rx="4" fill={C.navy}/>
      <text x="229" y="51" textAnchor="middle" fontSize="12" fontWeight="700" fill={C.yellow} fontFamily="Inter,sans-serif">25°C</text>
      <g fill="none" stroke={C.blue} strokeWidth="4" strokeLinecap="round" opacity=".55">
        <path d="M152 84c-7 10 7 16 0 27"/><path d="M180 84c-7 12 7 20 0 33"/>
        <path d="M208 84c-7 12 7 20 0 33"/><path d="M236 84c-7 10 7 16 0 27"/>
      </g>
      <path d="M134 146v-13a9 9 0 0 1 9-9h104a9 9 0 0 1 9 9v13z" fill={C.deep}/>
      <rect x="124" y="136" width="142" height="18" rx="8" fill={C.blue}/>
      <rect x="150" y="117" width="26" height="20" rx="5" fill={C.yellow}/>
      <Plant x={291} y={154}/>
    </Room>
  );
}

function Refrigerator() {
  return (
    <Room>
      <path d="M0 104h92v42H0z" fill={C.white}/><path d="M0 98h96v8H0z" fill={C.deep}/>
      <path d="M44 112v30" stroke={C.line} strokeWidth="2"/>
      <path d="M22 98V82h26v16z" fill={C.yellow}/><path d="M48 86h7v8h-7" fill="none" stroke={C.yellow} strokeWidth="3"/>
      <rect x="122" y="20" width="78" height="134" rx="8" fill={C.white}/>
      <path d="M122 66h78" stroke={C.line} strokeWidth="3"/>
      <rect x="187" y="38" width="5" height="20" rx="2.5" fill={C.deep}/>
      <rect x="187" y="76" width="5" height="32" rx="2.5" fill={C.deep}/>
      <g stroke={C.blue} strokeWidth="3.5" strokeLinecap="round">
        <path d="M146 32v22M136.5 37.5l19 11M155.5 37.5l-19 11"/>
      </g>
      <rect x="134" y="80" width="24" height="18" rx="3" fill={C.yellow}/>
      <rect x="226" y="34" width="66" height="52" rx="6" fill={C.white}/>
      <path d="M238 50h30M238 60h42M238 70h22" stroke={C.line} strokeWidth="4" strokeLinecap="round"/>
      <Plant x={258} y={152}/>
    </Room>
  );
}

function ElectricFan() {
  return (
    <Room>
      <rect x="28" y="26" width="84" height="80" rx="4" fill={C.white}/>
      <rect x="34" y="32" width="72" height="68" fill="#bcd7ff"/>
      <circle cx="84" cy="52" r="11" fill={C.yellow}/>
      <path d="M34 100V86c18-14 34-10 46-2 10-6 18-6 26-3v19z" fill={C.green} opacity=".7"/>
      <path d="M70 32v68" stroke={C.white} strokeWidth="5"/>
      <path d="M24 20c16 26 14 60 4 92H16V20zM116 20c-16 26-14 60-4 92h12V20z" fill={C.yellow}/>
      <path d="M206 100v44" stroke={C.deep} strokeWidth="8"/>
      <rect x="176" y="142" width="60" height="11" rx="5.5" fill={C.deep}/>
      <circle cx="206" cy="66" r="43" fill={C.white} stroke={C.deep} strokeWidth="4"/>
      <g fill={C.blue}>
        {[0, 120, 240].map(a => (
          <path key={a} transform={`rotate(${a} 206 66)`} d="M206 66c-18-8-21-25-9-34 14 1 17 18 9 34Z"/>
        ))}
      </g>
      <circle cx="206" cy="66" r="31" fill="none" stroke={C.line} strokeWidth="1.5"/>
      <circle cx="206" cy="66" r="8" fill={C.yellow}/>
      <g fill="none" stroke={C.blue} strokeWidth="4" strokeLinecap="round" opacity=".5">
        <path d="M262 48c12-6 20 6 34 0"/><path d="M262 68c12-6 24 6 40 0"/><path d="M262 88c12-6 20 6 34 0"/>
      </g>
    </Room>
  );
}

function Television() {
  return (
    <Room>
      <rect x="84" y="28" width="152" height="90" rx="7" fill={C.navy}/>
      <rect x="91" y="35" width="138" height="76" rx="3" fill={C.deep}/>
      <path d="M91 35h92l-62 76H91z" fill={C.blue} opacity=".55"/>
      <path d="M160 56v17M148 62a17 17 0 1 0 24 0" fill="none" stroke={C.yellow} strokeWidth="5" strokeLinecap="round"/>
      <path d="M160 118v8" stroke={C.navy} strokeWidth="14"/>
      <rect x="56" y="126" width="208" height="24" rx="5" fill={C.white}/>
      <path d="M126 126v24M194 126v24" stroke={C.line} strokeWidth="2"/>
      <path d="M70 150v8M250 150v8" stroke={C.deep} strokeWidth="5"/>
      <rect x="138" y="134" width="44" height="9" rx="3" fill={C.navy}/>
      <rect x="22" y="78" width="26" height="72" rx="5" fill={C.deep}/>
      <circle cx="35" cy="98" r="7" fill={C.wall}/><circle cx="35" cy="126" r="9" fill={C.wall}/>
      <Plant x={290} y={152}/>
    </Room>
  );
}

function Lighting() {
  return (
    <Room>
      <path d="M160 0v34" stroke={C.navy} strokeWidth="3"/>
      <path d="M106 62h108l62 84H44z" fill={C.yellow} opacity=".32"/>
      <path d="M124 62c2-18 14-28 36-28s34 10 36 28z" fill={C.deep}/>
      <path d="M145 62h30c0 12-7 19-15 19s-15-7-15-19Z" fill={C.yellow}/>
      <rect x="22" y="30" width="58" height="66" rx="4" fill={C.white}/>
      <rect x="27" y="35" width="48" height="56" fill="#bcd7ff"/>
      <path d="M51 35v56M27 63h48" stroke={C.white} strokeWidth="4"/>
      <rect x="258" y="60" width="26" height="38" rx="5" fill={C.white}/>
      <rect x="266" y="69" width="10" height="20" rx="3" fill={C.blue}/><rect x="266" y="79" width="10" height="10" rx="3" fill={C.deep}/>
      <path d="M102 122h116v8H102z" fill={C.deep}/><path d="M112 130v28M208 130v28" stroke={C.deep} strokeWidth="6"/>
      <path d="M136 122v-7h34v7z" fill={C.blue}/><path d="M140 115v-6h26v6z" fill={C.white}/>
      <path d="M184 122v-13h16v13z" fill={C.white}/>
    </Room>
  );
}

function WashingMachine() {
  return (
    <Room>
      <rect x="104" y="38" width="104" height="118" rx="9" fill={C.white}/>
      <path d="M104 64h104" stroke={C.line} strokeWidth="2.5"/>
      <rect x="114" y="46" width="32" height="10" rx="3" fill={C.deep}/>
      <circle cx="180" cy="51" r="6" fill={C.yellow}/><circle cx="196" cy="51" r="4" fill={C.line}/>
      <circle cx="156" cy="108" r="36" fill={C.deep}/><circle cx="156" cy="108" r="28" fill="#bcd7ff"/>
      <path d="M128 110c10-9 18 7 28 0s18-7 28 0a28 28 0 0 1-56 0Z" fill={C.blue}/>
      <path d="M140 116l14-8 12 10-9 11h-13z" fill={C.yellow}/>
      <g fill={C.white}><circle cx="146" cy="96" r="4"/><circle cx="162" cy="90" r="3"/><circle cx="170" cy="100" r="4"/></g>
      <path d="M20 40h70M232 40h72" stroke={C.deep} strokeWidth="3"/>
      <path d="M32 40h44l-5 14-5-3v31H42V51l-5 3z" fill={C.blue}/>
      <path d="M246 40h30v44h-11V58l-4-1-4 1v26h-11z" fill={C.yellow}/>
      <path d="M232 118h56l-6 38h-44z" fill={C.white}/>
      <path d="M236 118c6-14 16-16 24-9 8-7 18-3 24 9z" fill={C.blue}/>
      <path d="M240 130h40M242 142h36" stroke={C.line} strokeWidth="3"/>
    </Room>
  );
}

function Kitchen() {
  return (
    <Room>
      <path d="M0 24h84v40H0zM236 24h84v40h-84z" fill={C.white}/>
      <path d="M42 24v40M278 24v40" stroke={C.line} strokeWidth="2"/>
      <path d="M0 126h320v54H0z" fill={C.white}/><path d="M0 120h320v9H0z" fill={C.deep}/>
      <path d="M80 134v46M160 134v46M240 134v46" stroke={C.line} strokeWidth="2"/>
      <path d="M118 78h84v30a12 12 0 0 1-12 12h-60a12 12 0 0 1-12-12z" fill={C.blue}/>
      <path d="M114 78c2-17 18-25 46-25s44 8 46 25z" fill={C.white}/><rect x="150" y="45" width="20" height="8" rx="4" fill={C.deep}/>
      <rect x="146" y="90" width="28" height="18" rx="4" fill={C.white}/><circle cx="160" cy="99" r="5" fill={C.yellow}/>
      <g fill="none" stroke={C.blue} strokeWidth="4" strokeLinecap="round" opacity=".45">
        <path d="M144 34c-6-8 6-12 0-20"/><path d="M176 34c-6-8 6-12 0-20"/>
      </g>
      <path d="M36 120c-4-20 0-32 8-38h18c8 6 12 18 8 38z" fill={C.yellow}/>
      <path d="M70 92h9v18h-8" fill="none" stroke={C.gold} strokeWidth="5"/><path d="M45 82c0-8 16-8 16 0" fill={C.deep}/>
      <rect x="238" y="78" width="24" height="32" rx="5" fill={C.white}/>
      <circle cx="246" cy="92" r="2.5" fill={C.navy}/><circle cx="254" cy="92" r="2.5" fill={C.navy}/>
      <path d="M284 102c18 0 20-8 20-24" fill="none" stroke={C.navy} strokeWidth="4"/>
      <rect x="272" y="93" width="16" height="18" rx="4" fill={C.navy}/><path d="M272 98h-6M272 106h-6" stroke={C.navy} strokeWidth="3"/>
    </Room>
  );
}

// A house at dusk with only the room in use lit, and its meter outside.
export function HeroArt() {
  return (
    <svg viewBox="0 0 440 300" aria-hidden="true" focusable="false">
      <circle cx="356" cy="62" r="30" fill={C.yellow}/>
      <g fill="#ffffff" opacity=".2">
        <path d="M22 84c2-16 24-18 30-6 16-4 24 14 12 22H26c-12-2-14-14-4-16Z"/>
        <path d="M286 110c2-14 20-16 26-5 14-4 22 12 11 19h-34c-10-2-12-12-3-14Z"/>
      </g>
      <ellipse cx="220" cy="272" rx="205" ry="20" fill="#0b2a92" opacity=".45"/>
      <path d="M104 132h214v138H104z" fill={C.white}/>
      <path d="M84 138 211 46l127 92z" fill={C.yellow}/>
      <path d="M150 64h22v34l-22 16z" fill={C.gold}/>
      <path d="M84 138h254v9H84z" fill={C.gold}/>
      <path d="M128 168h54v44h-54z" fill={C.yellow}/><path d="M155 168v44M128 190h54" stroke={C.white} strokeWidth="5"/>
      <path d="M240 168h54v44h-54z" fill="#9db9ec"/><path d="M267 168v44M240 190h54" stroke={C.white} strokeWidth="5"/>
      <path d="M192 206h38v64h-38z" fill={C.deep}/><circle cx="223" cy="240" r="3" fill={C.yellow}/>
      <circle cx="211" cy="106" r="15" fill={C.white}/>
      <path d="m214 95-11 13h8l-3 10 11-13h-8z" fill={C.blue}/>
      <path d="M318 220h30" stroke={C.white} strokeWidth="5"/>
      <rect x="340" y="186" width="54" height="66" rx="9" fill={C.white}/>
      <circle cx="367" cy="211" r="18" fill={C.ice} stroke={C.deep} strokeWidth="4"/>
      <path d="m367 211-9-8" stroke={C.deep} strokeWidth="4" strokeLinecap="round"/><circle cx="367" cy="211" r="3.5" fill={C.deep}/>
      <rect x="352" y="236" width="30" height="8" rx="2" fill={C.green}/>
      <g fill={C.green}><circle cx="70" cy="222" r="27"/><circle cx="50" cy="240" r="20"/><circle cx="90" cy="242" r="20"/></g>
      <path d="M70 226v44" stroke="#1d6b43" strokeWidth="6"/>
    </svg>
  );
}

export function BulbArt() {
  return (
    <svg viewBox="0 0 160 180" aria-hidden="true" focusable="false">
      <g stroke={C.gold} strokeWidth="7" strokeLinecap="round">
        <path d="M80 8v14M24 30l10 10M136 30l-10 10M6 84h14M140 84h14"/>
      </g>
      <path d="M80 34a48 48 0 0 0-28 87c6 5 8 10 8 17h40c0-7 2-12 8-17a48 48 0 0 0-28-87Z" fill={C.white}/>
      <path d="M80 118c-22-10-26-32-18-46 8 10 18 14 18 30 2-14 12-18 22-24 4 18-4 34-22 40Z" fill={C.green}/>
      <path d="M80 138V94" stroke="#1d6b43" strokeWidth="4" strokeLinecap="round"/>
      <rect x="59" y="142" width="42" height="10" rx="5" fill={C.deep}/><rect x="63" y="156" width="34" height="10" rx="5" fill={C.deep}/>
    </svg>
  );
}

const ART = {
  aircon: AirConditioner, fridge: Refrigerator, fan: ElectricFan, tv: Television,
  lighting: Lighting, washer: WashingMachine, kitchen: Kitchen
};

export default function SavingArt({ name }) {
  const Art = ART[name];
  return <Art/>;
}
