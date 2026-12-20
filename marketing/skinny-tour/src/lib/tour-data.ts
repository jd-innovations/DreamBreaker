// Sample content for the UI-only build. Replace with real tour data when a back end is added.
export const REGISTRATION_URL = "https://pickleballapp.app";
/** PickleballApp on the App Store. Android is left out until Google Play approves it. */
export const APP_STORE_URL = "https://apps.apple.com/app/id6812278259";
export const FACEBOOK_GROUP_URL = "https://www.facebook.com/share/g/18z71PryCH/";

export type Division = "men" | "women";
export type EventLevel = "Regional" | "Sectional" | "National";

export const SECTIONS = {
  West: ["SoCal", "Pacific Northwest"],
  Midwest: ["Great Lakes", "Plains"],
  South: ["Texas", "Florida"],
  Northeast: ["New England", "Mid-Atlantic"],
} as const;
export type Section = keyof typeof SECTIONS;
export type Region = (typeof SECTIONS)[Section][number];
export const SECTION_NAMES = Object.keys(SECTIONS) as Section[];
export const REGION_NAMES = SECTION_NAMES.flatMap((s) => [...SECTIONS[s]]) as Region[];

export type Player = {
  id: string;
  name: string;
  city: string;
  division: Division;
  section: Section;
  region: Region;
  points: number;
  wins: number;
  losses: number;
  /** Places moved since last week; positive is up. */
  move: number;
};

type Row = [string, string, Section, Region, number, number, number, number];
const toPlayers = (division: Division, rows: Row[]): Player[] =>
  rows.map(([name, city, section, region, points, wins, losses, move], i) => ({
    id: `${division}-${i}`,
    name,
    city,
    division,
    section,
    region,
    points,
    wins,
    losses,
    move,
  }));

export const PLAYERS: Player[] = [
  ...toPlayers("men", [
    ["Marcus Vela", "San Diego, CA", "West", "SoCal", 4820, 41, 6, 0],
    ["Theo Lindqvist", "Austin, TX", "South", "Texas", 4615, 38, 8, 1],
    ["Dre Okafor", "Tampa, FL", "South", "Florida", 4390, 36, 9, -1],
    ["Kenji Morales", "Seattle, WA", "West", "Pacific Northwest", 4105, 33, 10, 2],
    ["Will Abernathy", "Chicago, IL", "Midwest", "Great Lakes", 3960, 31, 11, 0],
    ["Sami Haddad", "Boston, MA", "Northeast", "New England", 3740, 30, 12, -2],
    ["Jonah Price", "Philadelphia, PA", "Northeast", "Mid-Atlantic", 3525, 28, 12, 1],
    ["Cole Braddock", "Omaha, NE", "Midwest", "Plains", 3310, 27, 14, 0],
    ["Rafa Quintero", "Irvine, CA", "West", "SoCal", 3180, 25, 13, 3],
    ["Eli Thornton", "Dallas, TX", "South", "Texas", 2995, 24, 15, -1],
    ["Noah Friedman", "Miami, FL", "South", "Florida", 2840, 22, 14, 0],
    ["Aiden Park", "Portland, OR", "West", "Pacific Northwest", 2710, 21, 16, -2],
    ["Luca Bianchi", "Detroit, MI", "Midwest", "Great Lakes", 2560, 20, 15, 1],
    ["Owen Gallagher", "Hartford, CT", "Northeast", "New England", 2405, 19, 17, 0],
    ["Malik Jefferson", "Baltimore, MD", "Northeast", "Mid-Atlantic", 2290, 18, 16, 2],
    ["Trey Holloway", "Wichita, KS", "Midwest", "Plains", 2135, 17, 18, -1],
  ]),
  ...toPlayers("women", [
    ["Priya Raman", "Houston, TX", "South", "Texas", 4905, 43, 5, 0],
    ["Camille Brooks", "Naples, FL", "South", "Florida", 4580, 39, 8, 0],
    ["Hana Sato", "Los Angeles, CA", "West", "SoCal", 4445, 37, 9, 2],
    ["Maren Olsen", "Minneapolis, MN", "Midwest", "Great Lakes", 4120, 34, 10, -1],
    ["Zoe Castellano", "Brooklyn, NY", "Northeast", "Mid-Atlantic", 3985, 32, 11, -1],
    ["Tessa Whitfield", "Bend, OR", "West", "Pacific Northwest", 3760, 30, 11, 1],
    ["Ada Nwosu", "Providence, RI", "Northeast", "New England", 3540, 29, 13, 0],
    ["Riley Schmidt", "Kansas City, MO", "Midwest", "Plains", 3365, 27, 13, 3],
    ["Lena Vargas", "San Antonio, TX", "South", "Texas", 3200, 26, 14, -1],
    ["Jade Kim", "Pasadena, CA", "West", "SoCal", 3015, 24, 14, 0],
    ["Brooke Tanner", "Orlando, FL", "South", "Florida", 2870, 23, 15, -2],
    ["Mia Kowalski", "Cleveland, OH", "Midwest", "Great Lakes", 2725, 21, 15, 1],
    ["Nora Delacroix", "Spokane, WA", "West", "Pacific Northwest", 2590, 20, 16, 0],
    ["Sasha Greene", "Washington, DC", "Northeast", "Mid-Atlantic", 2430, 19, 16, 2],
    ["Ivy Marchetti", "Portland, ME", "Northeast", "New England", 2275, 18, 18, -1],
    ["Quinn Larsen", "Des Moines, IA", "Midwest", "Plains", 2110, 16, 17, 0],
  ]),
];

export type Finalist = { name: string; seed: number; games: number[] };
export type DivisionResult = {
  division: string;
  winner: Finalist;
  runnerUp: Finalist;
  bronze: string;
};
export type TournamentResult = {
  id: string;
  name: string;
  level: EventLevel;
  dates: string;
  location: string;
  results: DivisionResult[];
};

export const RESULTS: TournamentResult[] = [
  {
    id: "desert-classic",
    name: "Desert Half-Court Classic",
    level: "Sectional",
    dates: "Dec 12–13, 2026",
    location: "Scottsdale, AZ",
    results: [
      {
        division: "Men's Open",
        winner: { name: "Marcus Vela", seed: 1, games: [11, 9, 11] },
        runnerUp: { name: "Kenji Morales", seed: 3, games: [7, 11, 6] },
        bronze: "Rafa Quintero",
      },
      {
        division: "Women's Open",
        winner: { name: "Hana Sato", seed: 2, games: [11, 11] },
        runnerUp: { name: "Tessa Whitfield", seed: 4, games: [8, 5] },
        bronze: "Jade Kim",
      },
    ],
  },
  {
    id: "lone-star",
    name: "Lone Star Skinny Open",
    level: "Regional",
    dates: "Dec 5–6, 2026",
    location: "Austin, TX",
    results: [
      {
        division: "Men's Open",
        winner: { name: "Theo Lindqvist", seed: 1, games: [11, 11] },
        runnerUp: { name: "Eli Thornton", seed: 2, games: [4, 9] },
        bronze: "Dre Okafor",
      },
      {
        division: "Women's Open",
        winner: { name: "Priya Raman", seed: 1, games: [9, 11, 11] },
        runnerUp: { name: "Lena Vargas", seed: 3, games: [11, 6, 8] },
        bronze: "Camille Brooks",
      },
    ],
  },
  {
    id: "great-lakes",
    name: "Great Lakes Indoor Slam",
    level: "Regional",
    dates: "Nov 21–22, 2026",
    location: "Chicago, IL",
    results: [
      {
        division: "Men's Open",
        winner: { name: "Will Abernathy", seed: 1, games: [11, 12] },
        runnerUp: { name: "Luca Bianchi", seed: 4, games: [6, 10] },
        bronze: "Cole Braddock",
      },
      {
        division: "Women's Open",
        winner: { name: "Maren Olsen", seed: 1, games: [11, 8, 11] },
        runnerUp: { name: "Riley Schmidt", seed: 2, games: [5, 11, 9] },
        bronze: "Mia Kowalski",
      },
    ],
  },
];

export type TourEvent = {
  id: string;
  name: string;
  level: EventLevel;
  month: string;
  days: string;
  year: number;
  location: string;
  venue: string;
  points: number;
  status: "Open" | "Filling fast" | "Opens soon";
  registerUrl: string;
};

export const EVENTS: TourEvent[] = [
  {
    id: "new-year-smash",
    name: "New Year Skinny Smash",
    level: "Regional",
    month: "Jan",
    days: "9–10",
    year: 2027,
    location: "San Diego, CA",
    venue: "Bobby Riggs Racket & Paddle",
    points: 250,
    status: "Filling fast",
    registerUrl: REGISTRATION_URL,
  },
  {
    id: "sunshine-sectional",
    name: "Sunshine Sectional",
    level: "Sectional",
    month: "Jan",
    days: "23–24",
    year: 2027,
    location: "Naples, FL",
    venue: "East Naples Community Park",
    points: 500,
    status: "Open",
    registerUrl: REGISTRATION_URL,
  },
  {
    id: "liberty-open",
    name: "Liberty Half-Court Open",
    level: "Regional",
    month: "Feb",
    days: "6–7",
    year: 2027,
    location: "Philadelphia, PA",
    venue: "Bounce Pickleball",
    points: 250,
    status: "Open",
    registerUrl: REGISTRATION_URL,
  },
  {
    id: "nationals",
    name: "Skinny Singles National Championship",
    level: "National",
    month: "Mar",
    days: "19–21",
    year: 2027,
    location: "Dallas, TX",
    venue: "Brookhaven Country Club",
    points: 1000,
    status: "Opens soon",
    registerUrl: REGISTRATION_URL,
  },
];

export type FeedPost = {
  id: string;
  author: string;
  handle: string;
  time: string;
  tag: "Discussion" | "Results" | "Tour news" | "Looking to play";
  body: string;
  likes: number;
  replies: number;
};

export const FEED: FeedPost[] = [
  {
    id: "p1",
    author: "Skinny Singles Tour",
    handle: "official",
    time: "2h",
    tag: "Tour news",
    body: "Registration for the New Year Skinny Smash in San Diego is filling fast — 14 spots left in Men's Open, 9 in Women's Open.",
    likes: 86,
    replies: 12,
  },
  {
    id: "p2",
    author: "Kenji Morales",
    handle: "kenji_m",
    time: "5h",
    tag: "Results",
    body: "Silver in Scottsdale. Marcus's cross-court dink in game three was unfair. See everyone in San Diego.",
    likes: 142,
    replies: 23,
  },
  {
    id: "p3",
    author: "Riley Schmidt",
    handle: "riley.plays",
    time: "9h",
    tag: "Discussion",
    body: "Hot take: skinny singles punishes a weak backhand more than full-court singles ever will. Half the court means nowhere to run around it.",
    likes: 57,
    replies: 31,
  },
  {
    id: "p4",
    author: "Owen Gallagher",
    handle: "owen_g",
    time: "1d",
    tag: "Looking to play",
    body: "Anyone in the Hartford area drilling before the Liberty Open? Looking for a 4.5+ partner on weeknights.",
    likes: 18,
    replies: 7,
  },
];

export type RecruitmentRole = "player" | "director" | "facility";

/**
 * US states plus DC, keyed by the two-letter code the database stores
 * (public.tour_state_codes()). Sign-ups collect the state; tour regions are
 * drawn later as a grouping of states.
 */
export const US_STATES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
} as const;
export type StateCode = keyof typeof US_STATES;
/** Codes in alphabetical order of the state's name, for the form's list. */
export const STATE_CODES = (Object.keys(US_STATES) as StateCode[]).sort((a, b) =>
  US_STATES[a].localeCompare(US_STATES[b]),
);

/** Sign-up totals per state. Counts only: no names or contact details. */
export type StateSignups = { state: StateCode } & Record<RecruitmentRole, number>;

/** What the public page may show about one sign-up. Email and notes are never part of it. */
export type PublicSignup = {
  id: string;
  displayName: string;
  city: string;
  state: StateCode;
  roles: RecruitmentRole[];
};

// Sample sign-up numbers for the UI-only build.
export const SIGNUP_COUNTS: StateSignups[] = [
  { state: "CA", player: 86, director: 7, facility: 5 },
  { state: "TX", player: 74, director: 9, facility: 6 },
  { state: "FL", player: 61, director: 5, facility: 4 },
  { state: "IL", player: 43, director: 4, facility: 3 },
  { state: "MD", player: 38, director: 6, facility: 2 },
  { state: "WA", player: 29, director: 3, facility: 2 },
  { state: "MA", player: 22, director: 2, facility: 1 },
  { state: "KS", player: 17, director: 1, facility: 2 },
];

// Sample recent sign-ups, already reduced to what the public page shows.
export const RECENT_SIGNUPS: PublicSignup[] = [
  { id: "signup-1", displayName: "Maya C.", city: "San Diego", state: "CA", roles: ["player", "director"] },
  { id: "signup-2", displayName: "Sunset Paddle Club", city: "Austin", state: "TX", roles: ["facility"] },
  { id: "signup-3", displayName: "Derek R.", city: "Tampa", state: "FL", roles: ["player"] },
  { id: "signup-4", displayName: "Northside Recreation Center", city: "Plano", state: "TX", roles: ["facility"] },
  { id: "signup-5", displayName: "Alana B.", city: "Baltimore", state: "MD", roles: ["director"] },
  { id: "signup-6", displayName: "Tom W.", city: "Chicago", state: "IL", roles: ["player"] },
];
