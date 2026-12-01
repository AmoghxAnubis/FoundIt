import React from "react";

const shapes = {
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  campus: <><path d="m2 9 10-5 10 5-10 5L2 9ZM6 11v6c4 3 8 3 12 0v-6m4-2v7" /></>,
  pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
  earbuds: <><path d="M3 8a4 4 0 0 1 8 0v9a2 2 0 0 1-4 0v-5a4 4 0 0 1-4-4ZM21 8a4 4 0 0 0-8 0v9a2 2 0 0 0 4 0v-5a4 4 0 0 0 4-4Z" /><path d="M5.5 7.5h2m9 0h2" /></>,
  bottle: <><path d="M10 3h4v4l3 4v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-9l3-4V3Zm-1 0h6M7 13h10" /></>,
  umbrella: <><path d="M2 13a10 10 0 0 1 20 0c-2-2-4-2-6 0-3-2-5-2-8 0-2-2-4-2-6 0Zm10 0v6a2 2 0 0 0 4 0" /></>,
  calculator: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M8 7h8m-8 5h2m4 0h2m-8 5h2m4 0h2" /></>,
  charger: <><path d="M8 3v5m8-5v5M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v4" /></>,
  keys: <><circle cx="8" cy="8" r="5" /><path d="m12 12 8 8 2-2m-6-2 2-2" /></>,
  wallet: <><rect x="3" y="6" width="18" height="14" rx="3" /><path d="m6 6 11-3v3m4 6h-5v4h5" /></>,
  notebook: <><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M9 3v18M3 8h3m-3 8h3" /></>,
  check: <path d="m5 12 4 4L19 6" />
};

export function Icon({ name, size = 20 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{shapes[name] ?? shapes.pin}</svg>;
}
