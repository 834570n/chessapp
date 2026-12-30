// The signs on Today: the steps of a training day, and the lines under them.
const sign = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const STEP_SIGNS = {
  check: sign('<path d="M5 12.500l4.500 4.500L19 7.500"/>'),
  games: sign('<path d="M12 4a3.200 3.200 0 0 1 1.900 5.800C14.200 12.500 15 14.500 16.500 16.500h-9C9 14.500 9.800 12.500 10.100 9.800A3.200 3.200 0 0 1 12 4ZM6 20h12"/>'),
  report: sign('<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7"/>'),
  month: sign('<rect x="3.500" y="5" width="17" height="15.500" rx="2.200"/><path d="M8 2.800V6.500M16 2.800V6.500M3.500 9.800h17M9.200 9.800v10.700M14.800 9.800v10.700M3.500 15.200h17"/>'),
  trouble: sign('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2.500v3.500M12 18v3.500M2.500 12H6M18 12h3.500"/>'),
  ladder: sign('<path d="M4 20h4.500v-4.500H13V11h4.500V6.500M13.800 9.300l3.700-3.800 3.700 3.800"/>'),
  award: sign('<circle cx="12" cy="9.200" r="5.700"/><path d="M8.300 13.800L7 21l5-2.800L17 21l-1.300-7.200"/>'),
  race: sign('<circle cx="12" cy="13.500" r="7"/><path d="M12 13.500V9.800M9.800 3h4.400M12 3v3.500"/>'),
  mail: sign('<rect x="3.500" y="5.500" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>'),
  plan: sign('<path d="M5 20V4M5 5h12l-2.500 4L17 13H5"/>'),
  reviews: sign('<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>'),
  line: sign('<circle cx="5.5" cy="12" r="2.3"/><circle cx="18.5" cy="5.5" r="2.3"/><circle cx="18.5" cy="18.5" r="2.3"/><path d="M7.8 12h3.4c3 0 2-6.5 5-6.500M11.2 12c3 0 2 6.5 5 6.5"/>'),
  lesson: sign('<path d="M12 6.500C10 4.8 7 4.5 3.5 4.800V18.500C7 18.2 10 18.5 12 20.200C14 18.5 17 18.2 20.5 18.500V4.800C17 4.5 14 4.8 12 6.500ZV20"/>'),
  vision: sign('<path d="M2.500 12C5 7.500 8.300 5.500 12 5.500S19 7.500 21.500 12C19 16.500 15.700 18.500 12 18.500S5 16.500 2.500 12Z"/><circle cx="12" cy="12" r="3"/>'),
  puzzles: sign('<path d="M4 9h4.200a2.3 2.3 0 1 1 3.6 0H16v4.200a2.3 2.3 0 1 1 0 3.600V20H4Z"/>'),
};
