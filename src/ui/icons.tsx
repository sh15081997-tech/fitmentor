// Line icons in the spirit of ui/theme/AppIcons.kt: 24×24, round ends, currentColor.
import type { JSX } from "preact";

function icon(paths: string[], width = 1.8) {
  return (props: JSX.SVGAttributes<SVGSVGElement>) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...props}>
      {paths.map((d) => <path d={d} />)}
    </svg>
  );
}

export const Icons = {
  Home: icon(["M4 10.5 12 4l8 6.5", "M6 9v10h4.5v-5.5h3V19H18V9"]),
  Workouts: icon(["M3 12h18", "M6 8v8", "M3.5 9.5v5", "M18 8v8", "M20.5 9.5v5"], 2),
  Food: icon(["M7 3v7a2 2 0 0 0 2 2v9", "M5 3v6", "M9 3v6", "M16 21V3c2.5 1.5 3.5 4 3.5 7.5 0 1.5-1 2.5-3.5 2.5"]),
  Progress: icon(["M5 20v-6", "M10 20V9", "M15 20v-9", "M20 20V5"], 2),
  Profile: icon(["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4.5 20.5c1.3-3.6 4.2-5.5 7.5-5.5s6.2 1.9 7.5 5.5"]),
  Drop: icon(["M12 3.5c3.4 4.1 5.8 7.4 5.8 10.5a5.8 5.8 0 0 1-11.6 0c0-3.1 2.4-6.4 5.8-10.5z"]),
  Plus: icon(["M12 5v14", "M5 12h14"], 2.4),
  Minus: icon(["M5 12h14"], 2.4),
  Info: icon(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5", "M12 7.6v.1"]),
  ChevronRight: icon(["M9 5l7 7-7 7"], 2),
  Save: icon(["M12 4v11", "M7.5 10.5 12 15l4.5-4.5", "M5 19.5h14"], 2),
  Open: icon(["M12 15V4", "M7.5 8.5 12 4l4.5 4.5", "M5 19.5h14"], 2),
  Shield: icon(["M12 3.5 5 6.5v5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9v-5z", "M9 12l2 2 4-4"]),
  Scale: icon(["M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M8.5 9.5a5 5 0 0 1 7 0", "M12 9.5l1.4-2"]),
  Play: icon(["M8 5.5v13l10.5-6.5z"], 2),
  Back: icon(["M15 5l-7 7 7 7"], 2.2),
  Check: icon(["M5 12.5l4.5 4.5L19 7.5"], 2.6),
  Target: icon(["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z", "M12 12.2v-.4"]),
  Flame: icon(["M12 21c3.6 0 6-2.4 6-5.8 0-3.7-3-5.6-3.6-9.7-2.2 1.3-3.6 3.5-3.6 5.6-1-.6-1.6-1.6-1.8-2.7C7.4 10 6 12.3 6 15.2 6 18.6 8.4 21 12 21z"]),
  Key: icon(["M8 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M11.5 12H20", "M17 12v3", "M20 12v2.5"]),
  Edit: icon(["M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"]),
  Sparkle: icon(["M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1L5 10.5l5.1-1.9z", "M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"]),
};
