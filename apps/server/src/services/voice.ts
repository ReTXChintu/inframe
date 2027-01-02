/*
 * The words of every notification, in three voices. "mix" (the default) picks
 * the voice that suits each kind. Only facts the server knows go in: names of
 * people who added, invited or joined are fine, names of other guests found in
 * a photo never are.
 */

export const NOTICE_KINDS = [
  "me", // you're in new photos
  "family", // someone in your family is in new photos
  "add", // new photos in an event
  "inv", // someone invited you
  "join", // someone joined an event you own
  "trip", // Trippin put you on an event
  "start", // an event starts today
  "recap", // the recap is ready, the day after an event ends
  "year", // on this day, a year (or more) ago
  "fav", // one photo you gave a heart today
  "full", // (super admin) the photo storage is nearly full, or an account needs signing in again
  "up", // your own photos finished adding
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const VOICES = ["mix", "cheeky", "hinglish", "coach"] as const;
export type Voice = (typeof VOICES)[number];
type RealVoice = Exclude<Voice, "mix">;

/** Off until someone turns them on. The rest are on. */
export const OFF_BY_DEFAULT: readonly NoticeKind[] = ["up"];

const MIX: Record<NoticeKind, RealVoice> = {
  me: "cheeky",
  family: "hinglish",
  add: "coach",
  inv: "cheeky",
  join: "cheeky",
  trip: "coach",
  start: "hinglish",
  recap: "cheeky",
  year: "hinglish",
  fav: "coach",
  full: "coach",
  up: "cheeky",
};

export interface NoticeFacts {
  event?: string;
  /** Photos (and videos) this is about. */
  n?: number;
  /** Everything in the event now. */
  total?: number;
  /** Who added / invited / joined, or the one family member found. */
  who?: string | null;
  people?: number;
  years?: number;
  /** The event runs for more than one day. */
  days?: number;
  cohost?: boolean;
  store?: string;
  used?: string;
  size?: string;
  /** About how many more photos fit; null when unknown. */
  room?: number | null;
  /** The storage account that needs signing in again, when that is what it is about. */
  account?: string | null;
}

type Words = [title: string, body: string];

const num = (n: number) => n.toLocaleString("en-IN");
const photos = (n: number) => `${num(n)} ${n === 1 ? "photo" : "photos"}`;

/** Every 36 photos fill a roll. */
export function rollLine(n: number): string {
  if (n >= 72) return `That's ${num(Math.floor(n / 36))} full rolls.`;
  if (n >= 36) return "That's one full roll.";
  return `${36 - n} more and you fill a roll.`;
}

const WORDS: Record<NoticeKind, (f: Required<NoticeFacts>) => Record<RealVoice, Words>> = {
  me: ({ n, event }) => {
    const title = n === 1 ? "You're in a new photo" : `You're in ${num(n)} new photos`;
    return {
      cheeky: [title, n === 1 ? `From ${event}. Go on, have a look.` : `From ${event}. We'll let you pick the best one.`],
      hinglish: [n === 1 ? "Ek nayi photo mein tum ho!" : `${num(n)} nayi photos mein tum ho!`, `${event} se. Dekho toh sahi.`],
      coach: [title, `From ${event}. ${n === 1 ? "Open it while it's fresh." : "Which one is your favourite?"}`],
    };
  },
  family: ({ n, event, who }) => {
    const someone = who ?? "Your family";
    const title = `${someone} is in ${n === 1 ? "a new photo" : `${num(n)} new photos`}`;
    return {
      cheeky: [title, `From ${event}. Send it before they ask.`],
      hinglish: [
        who ? (n === 1 ? `${who} ki nayi photo aayi hai` : `${who} ki ${num(n)} nayi photos aayi hain`) : "Family ki nayi photos aayi hain",
        "Unke poochne se pehle bhej do.",
      ],
      coach: [title, `From ${event}. Open it and send it on.`],
    };
  },
  add: ({ n, event, who, total }) => {
    const plain = `${num(n)} new ${n === 1 ? "photo" : "photos"} in ${event}`;
    const now = total > 0 ? `The album has ${photos(total)} now.` : "Tap to see them.";
    return {
      cheeky: [who ? `${who} added ${photos(n)}` : plain, `${who ? `In ${event}. ` : ""}Go and enjoy the results.`],
      hinglish: [who ? `${who} ne ${photos(n)} daali` : `${event} mein ${photos(n)} aur`, "Chai lo, aaram se dekho."],
      coach: [plain, who ? `From ${who}. ${now}` : now],
    };
  },
  inv: ({ event, who, total, cohost }) => {
    const title = `${who ?? "Someone"} invited you to ${event}`;
    const role = cohost ? " You'd be a co-host." : "";
    return {
      cheeky: [title, (total > 0 ? `${photos(total)} so far. You may be hiding in a few.` : "No photos yet. Yours could be the first.") + role],
      hinglish: [`${who ?? "Kisi"} ne bulaya hai!`, `${event} mein aa jao.${role}`],
      coach: [title, (total > 0 ? `Join to see ${photos(total)} and find yours.` : "Join and add the first photo.") + role],
    };
  },
  join: ({ event, who, people }) => {
    const title = `${who ?? "Someone"} joined ${event}`;
    return {
      cheeky: [title, people > 1 ? `That makes ${num(people)} of you.` : "Their photos show up as they add them."],
      hinglish: [title, people > 1 ? `Ab ${num(people)} log ho gaye.` : "Ab photos aayengi."],
      coach: [title, "Their photos show up as they add them."],
    };
  },
  trip: ({ event }) => ({
    cheeky: [`You're in ${event}`, "Your trip has an album now. Trippin told us."],
    hinglish: [`You're in ${event}`, "Trippin se album ban gaya. Photos daalte raho."],
    coach: [`You're in ${event}`, "Added from Trippin. Everyone's trip photos land here."],
  }),
  start: ({ event, days }) => {
    const title = days > 1 ? `${event} starts today` : `${event} is today`;
    return {
      cheeky: [title, "Blurry ones count too."],
      hinglish: [days > 1 ? `Aaj se ${event}!` : `Aaj ${event} hai!`, "Photos saath-saath daalte raho."],
      coach: [title, "Add photos as you go and everyone finds theirs tonight."],
    };
  },
  recap: ({ event }) => ({
    cheeky: [`${event}, the short version`, "A few cards, one minute. Sit back."],
    hinglish: [`${event} ka recap taiyaar hai`, "Sab kuch, ek minute mein, phir se."],
    coach: [`Your ${event} recap is ready`, "Your best one, the busiest hour, the last photo."],
  }),
  year: ({ event, years }) => {
    const ago = years === 1 ? "One year ago" : `${num(years)} years ago`;
    return {
      cheeky: [`${ago}: ${event}`, "Still worth another look."],
      hinglish: [years === 1 ? `Ek saal pehle, ${event}` : `${num(years)} saal pehle, ${event}`, "Photos dekho, phir kisi ko phone karo."],
      coach: [`${ago}: ${event}`, "Open the day again, and send someone one."],
    };
  },
  fav: ({ event }) => ({
    cheeky: ["Your favourite of the day", "You gave it a heart. We have no notes."],
    hinglish: ["Aaj ki sabse pyaari photo", "Dil tumne diya tha, humne yaad dilaya."],
    coach: ["Your favourite of the day", `From ${event}. Only you can see your favourites.`],
  }),
  full: ({ store, used, size, room, account }) => {
    if (account) {
      return {
        cheeky: [`${store} locked us out`, `Sign in to ${account} again and we're friends.`],
        hinglish: [`${store} ne darwaza band kar diya`, `${account} mein phir se sign in kar do.`],
        coach: [`${store} needs you to sign in again`, `InFrame can't get into ${account} any more.`],
      };
    }
    const fits = room === null || room <= 0 ? "" : `room for about ${num(room)} more ${room === 1 ? "photo" : "photos"}`;
    return {
      cheeky: [`Your ${store} is getting snug`, fits ? `It has ${fits}.` : `${used} of ${size} used.`],
      hinglish: [`${store} bharne wali hai`, `${size} mein se ${used} bhar gaya. Jagah banao?`],
      coach: [`Your ${store} is nearly full`, `${used} of ${size} used.${fits ? ` That's ${fits}.` : ""}`],
    };
  },
  up: ({ n, event }) => ({
    cheeky: [n === 1 ? "Your photo is in" : `All ${num(n)} are in`, n >= 36 ? rollLine(n) : `Everyone in ${event} can see ${n === 1 ? "it" : "them"} now.`],
    hinglish: [n === 1 ? "Ho gaya! Photo andar" : `Ho gaya! ${num(n)} photos andar`, `${event} mein sab dekh sakte hain.`],
    coach: [n === 1 ? "Your photo is in" : `${num(n)} photos added`, `${n >= 36 ? `${rollLine(n)} ` : ""}All safe in ${event}.`],
  }),
};

/** Title and body for one notification, in the person's voice. */
export function words(kind: NoticeKind, voice: Voice, facts: NoticeFacts): { title: string; body: string } {
  const all = WORDS[kind]({
    event: "your event",
    n: 1,
    total: 0,
    who: null,
    people: 0,
    years: 1,
    days: 1,
    cohost: false,
    store: "Drive",
    used: "",
    size: "",
    room: null,
    account: null,
    ...facts,
  });
  const [title, body] = all[voice === "mix" ? MIX[kind] : voice];
  return { title, body };
}
