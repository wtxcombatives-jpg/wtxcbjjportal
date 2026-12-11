import {
  VideoCategoryItem,
  VideoEntry,
  VideoProgram,
  VideoTechniqueItem,
} from '../types';
import { INITIAL_TECHNIQUES } from './mockData';

function slugifyId(prefix: string, raw: string, fallbackIndex: number): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${prefix}-${slug || fallbackIndex}`;
}

const FUNDAMENTALS_CATEGORY_ASSIGNMENTS: Array<{
  categoryName: string;
  techniques: string[];
}> = [
  {
    categoryName: 'Mount Escapes',
    techniques: ['Trap and Roll', 'Elbow Escape (Mount)'],
  },
  {
    categoryName: 'Mount Control / Submissions',
    techniques: [
      'Americana',
      'Positional Control (Mount)',
      'Take the Back (Mount)',
      'Armbar (Mount)',
    ],
  },
  {
    categoryName: 'Side Control Escapes',
    techniques: [
      'Shrimp Escape',
      'Elbow Escape (Side Mount)',
      'Side Control Reversals',
      'Headlock Counters',
    ],
  },
  {
    categoryName: 'Side Control / Submissions',
    techniques: ['Positional Control (Side Mount)', 'Kimura Armlock'],
  },
  {
    categoryName: 'Guard',
    techniques: [
      'Punch Block (1-4)',
      'Triangle Choke',
      'Elevator Sweep',
      'Armbar (Guard)',
      'Double Ankle Sweep',
      'Guillotine Choke',
      'Punch Block (5)',
      'Hook Sweep',
      'Take the Back (Guard)',
      'Double Underhook Pass',
      'Guard Get-Up (Open Guard)',
    ],
  },
  {
    categoryName: 'Back Control / Escapes',
    techniques: ['Rear Naked Choke'],
  },
  {
    categoryName: 'Standing',
    techniques: [
      'Leg Hook Takedown',
      'Clinch (Aggressive Opponent)',
      'Body Fold Takedown',
      'Clinch (Conservative Opponent)',
      'Double Leg Takedown',
      'Standing Headlock Defense',
      'Rear Takedown',
      'Haymaker Punch Defense',
      'Guillotine Defense (Standing)',
      'Standing Armbar',
      'Twisting Arm Control',
      'Knee on Top',
    ],
  },
];

export interface LessonVideoSeedGroup {
  lessonNumber: number;
  techniqueName: string;
  videos: Array<{
    title: string;
    videoUrl: string;
  }>;
}

export const FUNDAMENTALS_LESSON_VIDEOS: LessonVideoSeedGroup[] = [
  {
    lessonNumber: 1,
    techniqueName: 'Trap and Roll',
    videos: [
      { title: 'Gracie Jiu-Jitsu Singapore', videoUrl: 'https://www.youtube.com/watch?v=zcjpi4Pr41k' },
      { title: 'Seabrook Martial Arts Academy', videoUrl: 'https://www.youtube.com/watch?v=K6br4MApOp0' },
    ],
  },
  {
    lessonNumber: 2,
    techniqueName: 'Americana',
    videos: [
      { title: 'Matt Arroyo Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=0Pt9MzU2EAs' },
      { title: 'Jiu-Jitsu Outlet', videoUrl: 'https://www.youtube.com/watch?v=_XjAAnIBlhA' },
    ],
  },
  {
    lessonNumber: 3,
    techniqueName: 'Positional Control (Mount)',
    videos: [
      { title: 'Bernardo Faria BJJ Fanatics — Henry Akins', videoUrl: 'https://www.youtube.com/watch?v=WsUjwA8PyCQ' },
      { title: 'Old Guy Flow', videoUrl: 'https://www.youtube.com/watch?v=_1CrMowmTwc' },
    ],
  },
  {
    lessonNumber: 4,
    techniqueName: 'Take the Back (Mount)',
    videos: [
      { title: 'Evolution Brazilian JiuJitsu', videoUrl: 'https://www.youtube.com/watch?v=23p7vfsNSSY' },
      { title: 'stuartcooperfilms', videoUrl: 'https://www.youtube.com/watch?v=G7YyUBqWPnY' },
    ],
  },
  {
    lessonNumber: 5,
    techniqueName: 'Rear Naked Choke',
    videos: [
      { title: 'Matt Arroyo Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=qy0AqStN4tg' },
      { title: 'Furious Stylez BJJ BJJ Lessons', videoUrl: 'https://www.youtube.com/watch?v=xVdg4Mi1W8w' },
    ],
  },
  {
    lessonNumber: 6,
    techniqueName: 'Leg Hook Takedown',
    videos: [
      { title: 'Mastery Jiu-Jitsu', videoUrl: 'https://www.youtube.com/watch?v=oVtSpFLI9Q8' },
      { title: 'Seabrook Martial Arts Academy', videoUrl: 'https://www.youtube.com/watch?v=0mxkffMqEP4' },
    ],
  },
  {
    lessonNumber: 7,
    techniqueName: 'Clinch (Aggressive Opponent)',
    videos: [
      { title: 'Russ Keen Fight Training', videoUrl: 'https://www.youtube.com/watch?v=4p_nLWgr42U' },
      { title: 'Andrew Campbell', videoUrl: 'https://www.youtube.com/watch?v=kjT0K_ZLXAY' },
    ],
  },
  {
    lessonNumber: 8,
    techniqueName: 'Punch Block (1-4)',
    videos: [
      { title: 'Russ Keen Fight Training', videoUrl: 'https://www.youtube.com/watch?v=90EgH8Tk0PQ' },
      { title: 'Andrew Campbell', videoUrl: 'https://www.youtube.com/watch?v=udUTM6DiOGI' },
    ],
  },
  {
    lessonNumber: 9,
    techniqueName: 'Armbar (Mount)',
    videos: [
      { title: 'Matt Arroyo Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=oX-OrgA9BAY' },
      { title: 'Furious Stylez BJJ Jiu Jitsu Tutorial', videoUrl: 'https://www.youtube.com/watch?v=qdLbXXonkaM' },
    ],
  },
  {
    lessonNumber: 10,
    techniqueName: 'Triangle Choke',
    videos: [
      { title: 'Bloom BJJ', videoUrl: 'https://www.youtube.com/watch?v=OSZzHhP1IDs' },
      { title: 'Chesapeake Grappling Academy Step-By-Step', videoUrl: 'https://www.youtube.com/watch?v=20j7LcZ5xRY' },
    ],
  },
  {
    lessonNumber: 11,
    techniqueName: 'Elevator Sweep',
    videos: [
      { title: 'Chattanooga Jiu-Jitsu Academy', videoUrl: 'https://www.youtube.com/watch?v=awCHI_VFJQI' },
      { title: 'Andrew Campbell', videoUrl: 'https://www.youtube.com/watch?v=OLkWfc12jZg' },
    ],
  },
  {
    lessonNumber: 12,
    techniqueName: 'Elbow Escape (Mount)',
    videos: [
      { title: 'Brian Glick', videoUrl: 'https://www.youtube.com/watch?v=KJuuWylZHtc' },
      { title: 'EDJ Academy', videoUrl: 'https://www.youtube.com/watch?v=iUq85AdgoIU' },
    ],
  },
  {
    lessonNumber: 13,
    techniqueName: 'Positional Control (Side Mount)',
    videos: [
      { title: 'BTR_BJJ', videoUrl: 'https://www.youtube.com/watch?v=fUIcNT24Q1g' },
      { title: 'TELARI — Bruno Frazatto', videoUrl: 'https://www.youtube.com/watch?v=_1CrMowmTwc' },
    ],
  },
  {
    lessonNumber: 14,
    techniqueName: 'Body Fold Takedown',
    videos: [
      { title: 'The BJJ Project', videoUrl: 'https://www.youtube.com/watch?v=g6RIJKIcooQ' },
      { title: 'Jiu-Jitsu Outlet', videoUrl: 'https://www.youtube.com/watch?v=Us3OqvjOgw4' },
    ],
  },
  {
    lessonNumber: 15,
    techniqueName: 'Clinch (Conservative Opponent)',
    videos: [
      { title: 'The BJJ Project — related clinch entries', videoUrl: 'https://www.youtube.com/watch?v=lTzX52o62AI' },
      { title: 'Gracie University — official paid lesson', videoUrl: 'https://www.youtube.com/watch?v=RGpt-Y8rj44' },
    ],
  },
  {
    lessonNumber: 16,
    techniqueName: 'Headlock Counters',
    videos: [
      { title: 'Danny Fung', videoUrl: 'https://www.youtube.com/watch?v=Zyz3YY00n14' },
      { title: 'Andrew Campbell', videoUrl: 'https://www.youtube.com/watch?v=WtATPMfk630' },
    ],
  },
  {
    lessonNumber: 17,
    techniqueName: 'Double Leg Takedown',
    videos: [
      { title: 'Brandon Reed BJJ — four setups', videoUrl: 'https://www.youtube.com/watch?v=Lk3WS-l3JBA' },
      { title: 'Brandon Reed BJJ — alternate setup', videoUrl: 'https://www.youtube.com/watch?v=sU4GtV53Ots' },
    ],
  },
  {
    lessonNumber: 18,
    techniqueName: 'Armbar (Guard)',
    videos: [
      { title: 'Bernardo Faria BJJ Fanatics — Ffion Davies', videoUrl: 'https://www.youtube.com/watch?v=pQ43Oy5k9yQ' },
      { title: 'Bernardo Faria BJJ Fanatics — Jared Welman', videoUrl: 'https://www.youtube.com/watch?v=20N9Y_8LYt8&t=1s' },
    ],
  },
  {
    lessonNumber: 19,
    techniqueName: 'Double Ankle Sweep',
    videos: [
      { title: 'Michael Foley’s Academy of Martial Arts', videoUrl: 'https://www.youtube.com/watch?v=H9d7QiXhuws' },
      { title: 'Fundamental Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=21IdLP5uBH8' },
    ],
  },
  {
    lessonNumber: 20,
    techniqueName: 'Guillotine Choke',
    videos: [
      { title: 'Matt Arroyo Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=qy0AqStN4tg' },
      { title: 'Knight Jiu-Jitsu', videoUrl: 'https://www.youtube.com/watch?v=xVdg4Mi1W8w' },
    ],
  },
  {
    lessonNumber: 21,
    techniqueName: 'Shrimp Escape',
    videos: [
      { title: 'JonThomasBJJ', videoUrl: 'https://www.youtube.com/watch?v=KJuuWylZHtc' },
      { title: 'CrashAndFlowBJJ', videoUrl: 'https://www.youtube.com/watch?v=iUq85AdgoIU' },
    ],
  },
  {
    lessonNumber: 22,
    techniqueName: 'Kimura Armlock',
    videos: [
      { title: 'Manual do Jiu-Jitsu', videoUrl: 'https://www.youtube.com/watch?v=0Pt9MzU2EAs' },
      { title: 'Chess Club Jiu-Jitsu', videoUrl: 'https://www.youtube.com/watch?v=_XjAAnIBlhA' },
    ],
  },
  {
    lessonNumber: 23,
    techniqueName: 'Standing Headlock Defense',
    videos: [
      { title: 'Focused Fight Team', videoUrl: 'https://www.youtube.com/watch?v=Zyz3YY00n14' },
      { title: 'Kaizen Lab Jiujitsu Punch Defense', videoUrl: 'https://www.youtube.com/watch?v=WtATPMfk630' },
    ],
  },
  {
    lessonNumber: 24,
    techniqueName: 'Punch Block (5)',
    videos: [
      { title: 'Fundamental Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=90EgH8Tk0PQ' },
      { title: 'Verde Valley BJJ', videoUrl: 'https://www.youtube.com/watch?v=udUTM6DiOGI' },
    ],
  },
  {
    lessonNumber: 25,
    techniqueName: 'Hook Sweep',
    videos: [
      { title: 'Manual do Jiu-Jitsu — sweep variation', videoUrl: 'https://www.youtube.com/watch?v=awCHI_VFJQI' },
      { title: 'BJJ Fanatics — Joel Bouhey sweep variation', videoUrl: 'https://www.youtube.com/watch?v=_1CrMowmTwc' },
    ],
  },
  {
    lessonNumber: 26,
    techniqueName: 'Rear Takedown',
    videos: [
      { title: 'Gracie Jiu-Jitsu Gangnam', videoUrl: 'https://www.youtube.com/watch?v=oVtSpFLI9Q8' },
      { title: 'Brandon Reed BJJ', videoUrl: 'https://www.youtube.com/watch?v=0mxkffMqEP4' },
    ],
  },
  {
    lessonNumber: 27,
    techniqueName: 'Haymaker Punch Defense',
    videos: [
      { title: 'Pedro Sauer Jiu-Jitsu Association', videoUrl: 'https://www.youtube.com/watch?v=4p_nLWgr42U' },
      { title: 'Kaizen Lab Jiujitsu', videoUrl: 'https://www.youtube.com/watch?v=kjT0K_ZLXAY' },
    ],
  },
  {
    lessonNumber: 28,
    techniqueName: 'Take the Back (Guard)',
    videos: [
      { title: 'Heather Morgan', videoUrl: 'https://www.youtube.com/watch?v=23p7vfsNSSY' },
      { title: 'Foundation Chicago', videoUrl: 'https://www.youtube.com/watch?v=G7YyUBqWPnY' },
    ],
  },
  {
    lessonNumber: 29,
    techniqueName: 'Guillotine Defense (Standing)',
    videos: [
      { title: 'Pica Pau Jiu Jitsu & Grappling', videoUrl: 'https://www.youtube.com/watch?v=lTzX52o62AI' },
      { title: 'BAAGHI MMA ZONE', videoUrl: 'https://www.youtube.com/watch?v=RGpt-Y8rj44' },
    ],
  },
  {
    lessonNumber: 30,
    techniqueName: 'Elbow Escape (Side Mount)',
    videos: [
      { title: 'BJJ Fanatics — Brian Glick', videoUrl: 'https://www.youtube.com/watch?v=-eCX6umguKE' },
      { title: 'Primate Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=4cz64Gj7oMM' },
    ],
  },
  {
    lessonNumber: 31,
    techniqueName: 'Standing Armbar',
    videos: [
      { title: 'Seabrook Martial Arts Academy', videoUrl: 'https://www.youtube.com/watch?v=oX-OrgA9BAY' },
      { title: 'Jiu-Jitsu Channel', videoUrl: 'https://www.youtube.com/watch?v=qdLbXXonkaM' },
    ],
  },
  {
    lessonNumber: 32,
    techniqueName: 'Twisting Arm Control',
    videos: [
      { title: 'Energia Martial Arts', videoUrl: 'https://www.youtube.com/watch?v=OSZzHhP1IDs' },
      { title: 'Fundamental Jiu Jitsu Backtakes, control and submissions', videoUrl: 'https://www.youtube.com/watch?v=20j7LcZ5xRY' },
    ],
  },
  {
    lessonNumber: 33,
    techniqueName: 'Double Underhook Pass',
    videos: [
      { title: 'Furious Stylez BJJ', videoUrl: 'https://www.youtube.com/watch?v=fUIcNT24Q1g' },
      { title: 'Primate Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=WsUjwA8PyCQ' },
    ],
  },
  {
    lessonNumber: 34,
    techniqueName: 'Knee on Top',
    videos: [
      { title: 'Jean Jacques Machado', videoUrl: 'https://www.youtube.com/watch?v=g6RIJKIcooQ' },
      { title: 'Stay Safe Martial Arts', videoUrl: 'https://www.youtube.com/watch?v=Us3OqvjOgw4' },
    ],
  },
  {
    lessonNumber: 35,
    techniqueName: 'Side Control Reversals',
    videos: [
      { title: 'Knight Jiu-Jitsu', videoUrl: 'https://www.youtube.com/watch?v=Zyz3YY00n14' },
      { title: 'bjjfran — Fran Cuenca', videoUrl: 'https://www.youtube.com/watch?v=WtATPMfk630' },
    ],
  },
  {
    lessonNumber: 36,
    techniqueName: 'Guard Get-Up (Open Guard)',
    videos: [
      { title: 'BJJ Fanatics — Eliot Marshall', videoUrl: 'https://www.youtube.com/watch?v=Lk3WS-l3JBA' },
      { title: 'DMBrazilianJiuJitsu — multi-lesson class', videoUrl: 'https://www.youtube.com/watch?v=sU4GtV53Ots' },
    ],
  },
];

export interface MasterClassVideoSeedGroup {
  lessonNumber: number;
  categoryName: string;
  techniqueName: string;
  videos: Array<{
    slot: number;
    title: string;
    videoUrl: string;
    description?: string;
  }>;
}

export const MC1_LESSON_VIDEOS: MasterClassVideoSeedGroup[] = [
  {
    lessonNumber: 1,
    categoryName: 'Mount Controls',
    techniqueName: 'Standard Mount',
    videos: [
      { slot: 1, title: 'Ffion Davies — Why Your Mount SUCKS', videoUrl: 'https://www.youtube.com/watch?v=qW1t84rGK5E' },
      { slot: 2, title: 'Bernardo Faria BJJ Fanatics — Henry Akins Shows The Hidden Detail To Hold ANY Mount', videoUrl: 'https://www.youtube.com/watch?v=QaOIKUsZ-iU' },
      { slot: 3, title: 'Bernardo Faria BJJ Fanatics — How to Retain the Mount in Jiu Jitsu with Rayron Gracie', videoUrl: 'https://www.youtube.com/watch?v=vXnXBOVppu8' },
    ],
  },
  {
    lessonNumber: 2,
    categoryName: 'Mount Controls',
    techniqueName: 'High Mount',
    videos: [
      { slot: 1, title: 'Jiu Jitsu Brotherhood — Smooth Side Control to Mount Transition | BJJ Fundamentals', videoUrl: 'https://www.youtube.com/watch?v=zqQx9SsgdBw', description: 'High-mount positioning and transition/retention; exact Gracie sequence not confirmed.' },
      { slot: 2, title: 'Fat Snake Jiu Jitsu — Mount to High Mount', videoUrl: 'https://www.youtube.com/watch?v=TjDXJwr-xG0', description: 'High-mount positioning and transition/retention; exact Gracie sequence not confirmed.' },
      { slot: 3, title: 'Brian Glick — Controlling Movement High Mount (BJJ/Jiu-Jitsu)', videoUrl: 'https://www.youtube.com/watch?v=wXJcf5lDNpE', description: 'High-mount positioning and transition/retention; exact Gracie sequence not confirmed.' },
    ],
  },
  {
    lessonNumber: 3,
    categoryName: 'Mount Escapes',
    techniqueName: 'Surprise Rolls',
    videos: [
      { slot: 1, title: 'Jen Z — Bridge & Roll and Knee & Elbow Mount Escapes ⚡️ Jiu Jitsu w/ Jen Z', videoUrl: 'https://www.youtube.com/watch?v=PeXIyBRUg9A', description: 'Trap-and-roll and elbow-escape transition practice; one older Gracie lesson covers the combination explicitly.' },
      { slot: 2, title: 'Seabrook Martial Arts Academy — Gracie Jiu-Jitsu Trap & Roll Escape from Mount | Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=WZAzDHAVPW0', description: 'Trap-and-roll and elbow-escape transition practice; one older Gracie lesson covers the combination explicitly.' },
      { slot: 3, title: 'Gracie Charlottesville — Mount Defense Combine Trap and Roll with Elbow Escape by Gracie Charlottesville', videoUrl: 'https://www.youtube.com/watch?v=8caVQwoM3H8', description: 'Trap-and-roll and elbow-escape transition practice; one older Gracie lesson covers the combination explicitly.' },
    ],
  },
  {
    lessonNumber: 4,
    categoryName: 'Mount Escapes',
    techniqueName: 'Surprise Elbows',
    videos: [
      { slot: 1, title: 'Brian Glick — Escaping the Mount NO GI - Knee Elbow or Kip Escape?', videoUrl: 'https://www.youtube.com/watch?v=Im-V012Q9v0', description: 'Knee-elbow escape and transitioning from a stopped bridge/roll; technique components rather than an exact branded sequence.' },
      { slot: 2, title: 'Cole Combat Science — Basic BJJ: How to Escape Mount for White Belts', videoUrl: 'https://www.youtube.com/watch?v=M6oOK4EvcP8', description: 'Knee-elbow escape and transitioning from a stopped bridge/roll; technique components rather than an exact branded sequence.' },
      { slot: 3, title: 'Gracie Charlottesville — Mount Defense Combine Trap and Roll with Elbow Escape by Gracie Charlottesville', videoUrl: 'https://www.youtube.com/watch?v=8caVQwoM3H8', description: 'Knee-elbow escape and transitioning from a stopped bridge/roll; technique components rather than an exact branded sequence.' },
    ],
  },
  {
    lessonNumber: 5,
    categoryName: 'Mount Submission Counters',
    techniqueName: 'Americana Armlock',
    videos: [
      { slot: 1, title: 'CrashAndFlowBJJ — How I Escape EVERYONES Americana', videoUrl: 'https://www.youtube.com/watch?v=DoDGHC3Ob0E' },
      { slot: 2, title: 'Bjjmindmap — Mount Escapes Beginners Guide Full Lesson', videoUrl: 'https://www.youtube.com/watch?v=0ekdjeE0aHY' },
      { slot: 3, title: 'Ante Dzolic — How to  Escape the Americana from Bottom Mount', videoUrl: 'https://www.youtube.com/watch?v=lc5o7GQHjdk' },
    ],
  },
  {
    lessonNumber: 6,
    categoryName: 'Mount Submission Counters',
    techniqueName: 'Straight Armlock',
    videos: [
      { slot: 1, title: 'Energia Martial Arts — Armbar escapes | STOP getting submitted with Armbars!', videoUrl: 'https://www.youtube.com/watch?v=WQnNV8I10TE' },
      { slot: 2, title: 'Bernardo Faria BJJ Fanatics — This Armbar Escape Puts You Straight Into Your Best Position', videoUrl: 'https://www.youtube.com/watch?v=HKnwy_8XGeU' },
      { slot: 3, title: 'James Clingerman — Armbar Defense from Mount - The Complete System', videoUrl: 'https://www.youtube.com/watch?v=0Y7DbIepnto' },
    ],
  },
  {
    lessonNumber: 7,
    categoryName: 'Mount Submission Counters',
    techniqueName: 'Twisting Arm Control',
    videos: [
      { slot: 1, title: 'Brian Glick — How to Escape the Giftwrap', videoUrl: 'https://www.youtube.com/watch?v=Lv5Z6orAACc', description: 'Gift-wrap/Twisting Arm Control escapes, not necessarily the three original named counters.' },
      { slot: 2, title: 'Chewjitsu — Escape This Brutally Effective BJJ Position with This Simple Technique', videoUrl: 'https://www.youtube.com/watch?v=pkYlIL-EBbU', description: 'Gift-wrap/Twisting Arm Control escapes, not necessarily the three original named counters.' },
      { slot: 3, title: 'Gracie Ohio Jiu-Jitsu Academy — The Gift Wrap  (AKA Twisting Arm Control, AKA Arm Wrap, AKA Drunken Uncle)', videoUrl: 'https://www.youtube.com/watch?v=AFptIKE8d7k', description: 'Gift-wrap/Twisting Arm Control escapes, not necessarily the three original named counters.' },
    ],
  },
  {
    lessonNumber: 8,
    categoryName: 'Mount Submissions',
    techniqueName: 'Neck-hug Sequence',
    videos: [
      { slot: 1, title: 'Força Martial Arts & Fitness — BJJ Fundamentals | Technical Mount Attacks (Gift Wrap, Armbar)', videoUrl: 'https://www.youtube.com/watch?v=NSywN7wA5_I', description: 'Related mount wrist isolation, gift-wrap and armbar attacks; the complete proprietary Neck-hug Sequence could not be confirmed.' },
      { slot: 2, title: 'Cole Combat Science — Basic BJJ: Americana and Armbar from Mount', videoUrl: 'https://www.youtube.com/watch?v=sI7Bgo9if7w', description: 'Related mount wrist isolation, gift-wrap and armbar attacks; the complete proprietary Neck-hug Sequence could not be confirmed.' },
      { slot: 3, title: 'Eduardo Fraga BJJ — Mount + Gift Wrap 3 Options to Attack', videoUrl: 'https://www.youtube.com/watch?v=P0qZPSPivgs', description: 'Related mount wrist isolation, gift-wrap and armbar attacks; the complete proprietary Neck-hug Sequence could not be confirmed.' },
    ],
  },
  {
    lessonNumber: 9,
    categoryName: 'Mount Submissions',
    techniqueName: 'Cross Choke Sequence',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — Cross Collar Choke Setup: The Roger Gracie Method', videoUrl: 'https://www.youtube.com/watch?v=ZCDxWYPbTuQ', description: 'Cross-collar choke from mount; alternative sequences/setup details.' },
      { slot: 2, title: 'Matt Arroyo Jiu Jitsu — How to Setup the Cross Collar Choke From Mount for BJJ', videoUrl: 'https://www.youtube.com/watch?v=cCUNP_pcAi4', description: 'Cross-collar choke from mount; alternative sequences/setup details.' },
      { slot: 3, title: 'Manual do Jiu-Jitsu — Cross Collar Choke from Mount: Roger Gracie’s Most Dominant Technique', videoUrl: 'https://www.youtube.com/watch?v=CPpeiWO8WUg', description: 'Cross-collar choke from mount; alternative sequences/setup details.' },
    ],
  },
  {
    lessonNumber: 10,
    categoryName: 'Side Mount Controls',
    techniqueName: 'Control Flow',
    videos: [
      { slot: 1, title: 'Kata Jiu Jitsu — MAKE SURE NO ONE ESCAPES YOUR SIDE CONTROL!', videoUrl: 'https://www.youtube.com/watch?v=1sPBn2-I9vU', description: 'Dynamic side-control retention and transitions.' },
      { slot: 2, title: 'TELARI — Side Control Mastery: Shutting Down the Re-Guard with Fluid Transitions', videoUrl: 'https://www.youtube.com/watch?v=RrFR98w2zbY', description: 'Dynamic side-control retention and transitions.' },
      { slot: 3, title: 'Jiu Jitsu Brotherhood — Smooth Side Control to Mount Transition | BJJ Fundamentals', videoUrl: 'https://www.youtube.com/watch?v=zqQx9SsgdBw', description: 'Dynamic side-control retention and transitions.' },
    ],
  },
  {
    lessonNumber: 11,
    categoryName: 'Side Mount Controls',
    techniqueName: 'Knee on Stomach',
    videos: [
      { slot: 1, title: 'Energia Martial Arts — Knee on belly | MASTER the BJJ system', videoUrl: 'https://www.youtube.com/watch?v=BHUYEm0ve9A' },
      { slot: 2, title: 'Stay Safe Martial Arts — Knee-On-Belly: How To Dominate This Position', videoUrl: 'https://www.youtube.com/watch?v=qL8CQMvd4EQ' },
      { slot: 3, title: 'JeanJacquesMachado — Knee On Stomach - Concepts & Principles', videoUrl: 'https://www.youtube.com/watch?v=sSmjbsEa2gA' },
    ],
  },
  {
    lessonNumber: 12,
    categoryName: 'Side Mount Escapes',
    techniqueName: 'Bump and Shoot',
    videos: [
      { slot: 1, title: 'Jen Z — Side Control Escape - Bridge ➡️ Shrimp ➡️ Re-guard ⚡️Jiu Jitsu w/ Jen Z', videoUrl: 'https://www.youtube.com/watch?v=2Za7ATiD6os', description: 'Bridge/shrimp guard recovery and underhook escapes; exact Bump and Shoot variation not confirmed.' },
      { slot: 2, title: 'TEAM DOAN HQ — Side Control Escape | 101 Bridge & Shrimp | Team Doan', videoUrl: 'https://www.youtube.com/watch?v=ZBqmFCacwMA', description: 'Bridge/shrimp guard recovery and underhook escapes; exact Bump and Shoot variation not confirmed.' },
      { slot: 3, title: 'TeachMeGrappling Coach Brian — ESCAPE with an Underhook and BRIDGE!!', videoUrl: 'https://www.youtube.com/watch?v=HXgRKXuP30w', description: 'Bridge/shrimp guard recovery and underhook escapes; exact Bump and Shoot variation not confirmed.' },
    ],
  },
  {
    lessonNumber: 13,
    categoryName: 'Side Mount Escapes',
    techniqueName: 'High-low Guard',
    videos: [
      { slot: 1, title: 'Gracie Ohio Jiu-Jitsu Academy — Escaping Side Control - Belly Down and Re-Guard', videoUrl: 'https://www.youtube.com/watch?v=fX7l7q4mZj0', description: 'Related guard recovery under side-control pressure; exact High-low Guard variation not confirmed.' },
      { slot: 2, title: 'CorePRO BJJ — How to Escape Side Control Against REAL Pressure', videoUrl: 'https://www.youtube.com/watch?v=PNFoJDMlhzo', description: 'Related guard recovery under side-control pressure; exact High-low Guard variation not confirmed.' },
      { slot: 3, title: 'Gold BJJ — Escaping Side Control: Get Your Guard Back! (Full BJJ Instructional)', videoUrl: 'https://www.youtube.com/watch?v=g1Pwz4PHeE4', description: 'Related guard recovery under side-control pressure; exact High-low Guard variation not confirmed.' },
    ],
  },
  {
    lessonNumber: 14,
    categoryName: 'Side Mount Submissions',
    techniqueName: 'Americana Armlock',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — Secrets to a DEADLY Americana | Jiu Jitsu Tutorial | How to do the Americana #bjj', videoUrl: 'https://www.youtube.com/watch?v=_XjAAnIBlhA' },
      { slot: 2, title: 'Matt Arroyo Jiu Jitsu — Slickest way to set up the Americana from side control!', videoUrl: 'https://www.youtube.com/watch?v=F7fcbptewRQ' },
      { slot: 3, title: 'Coach Nic G Jiu-Jitsu — Americana from Side Control | BJJ Tutorial – Coach Nic Gregoriades', videoUrl: 'https://www.youtube.com/watch?v=TqR6xKlEDJo' },
    ],
  },
  {
    lessonNumber: 15,
    categoryName: 'Side Mount Submissions',
    techniqueName: 'Elbow Cup Armbar',
    videos: [
      { slot: 1, title: 'Bjjmindmap — 22 July 2026 12:00 Underhook Series + Elbow cup armlock', videoUrl: 'https://www.youtube.com/watch?v=Geaa5l1bAZI', description: 'An elbow-cup armlock class and related side-control armbar variations; confirm elbow-cup and landing details before publishing.' },
      { slot: 2, title: 'JiuJitsu.com — Underhook Armbar from Side Control', videoUrl: 'https://www.youtube.com/watch?v=DsvRWw6WLyo', description: 'An elbow-cup armlock class and related side-control armbar variations; confirm elbow-cup and landing details before publishing.' },
      { slot: 3, title: 'Evolve Mixed Martial Arts — BJJ | How To Execute A Spinning Arm Bar From Side Control', videoUrl: 'https://www.youtube.com/watch?v=ct_TpL2u00k', description: 'An elbow-cup armlock class and related side-control armbar variations; confirm elbow-cup and landing details before publishing.' },
    ],
  },
  {
    lessonNumber: 16,
    categoryName: 'Side Mount Submission Counters',
    techniqueName: 'Safe Hands',
    videos: [
      { slot: 1, title: 'Bernardo Faria BJJ Fanatics — How To Escape Bottom Side Control by Dan Hart', videoUrl: 'https://www.youtube.com/watch?v=ZdcKk9eoL58', description: 'Defensive positioning and framing from bottom side control; exact Safe Hands series not confirmed.' },
      { slot: 2, title: 'JeanJacquesMachado — Escaping Side Control - Grabbing vs. Framing', videoUrl: 'https://www.youtube.com/watch?v=FqzJo9kbmBE', description: 'Defensive positioning and framing from bottom side control; exact Safe Hands series not confirmed.' },
      { slot: 3, title: 'RVV BJJ — How to Position Yourself to Defend Side Control', videoUrl: 'https://www.youtube.com/watch?v=apfaoIzkUUA', description: 'Defensive positioning and framing from bottom side control; exact Safe Hands series not confirmed.' },
    ],
  },
  {
    lessonNumber: 17,
    categoryName: 'Guard Controls',
    techniqueName: 'Posture Prevention',
    videos: [
      { slot: 1, title: 'Bernardo Faria BJJ Fanatics — The Strongest Guys in The Gym Can\'t Stop This Posture Break', videoUrl: 'https://www.youtube.com/watch?v=LZR8cyJ5sx4' },
      { slot: 2, title: 'Bernardo Faria BJJ Fanatics — A Gracie Teaches The Grip That Makes People QUIT', videoUrl: 'https://www.youtube.com/watch?v=NZfHMHt1MY4' },
      { slot: 3, title: 'Nerds of Jiu-Jitsu — BJJ Concept - BREAK THE POSTURE to become a master of the closed guard', videoUrl: 'https://www.youtube.com/watch?v=ldiwlpXKQOk' },
    ],
  },
  {
    lessonNumber: 18,
    categoryName: 'Guard Controls',
    techniqueName: 'Pass Prevention',
    videos: [
      { slot: 1, title: 'Gaidama — How to Defend the Double Under Stack Pass (Early, Mid & Late Stage)', videoUrl: 'https://www.youtube.com/watch?v=G5Y7ScCMaEk', description: 'Stack/double-under pass defense and related guard retention; confirm which variations fit the lesson.' },
      { slot: 2, title: 'JonThomasBJJ — Guard Retention Against Stack Passing', videoUrl: 'https://www.youtube.com/watch?v=DMUuThQPX4M', description: 'Stack/double-under pass defense and related guard retention; confirm which variations fit the lesson.' },
      { slot: 3, title: 'Bernardo Faria BJJ Fanatics — Stop Getting Your Guard Passed With This Danaher Black Belt Secret', videoUrl: 'https://www.youtube.com/watch?v=BNDbKODj4Uo', description: 'Stack/double-under pass defense and related guard retention; confirm which variations fit the lesson.' },
    ],
  },
  {
    lessonNumber: 19,
    categoryName: 'Guard Passes',
    techniqueName: 'Knee Split Pass',
    videos: [
      { slot: 1, title: 'Gracie Barra Aliso Viejo — Passing the Closed Guard with a Knee Slice Pass | Open, Cut and Control', videoUrl: 'https://www.youtube.com/watch?v=iJeDd8wxo4U', description: 'Knee split / knee slice / knee cut passing; confirm the exact opening from closed guard.' },
      { slot: 2, title: 'JonThomasBJJ — How to Force The Knee Cut Pass vs Any Guard', videoUrl: 'https://www.youtube.com/watch?v=P9NWlCDSV4A', description: 'Knee split / knee slice / knee cut passing; confirm the exact opening from closed guard.' },
      { slot: 3, title: 'Grappling Theory — Knee Cut Explained: Why This Pass Destroys Every Guard', videoUrl: 'https://www.youtube.com/watch?v=GXtCDFGPdeo', description: 'Knee split / knee slice / knee cut passing; confirm the exact opening from closed guard.' },
    ],
  },
  {
    lessonNumber: 20,
    categoryName: 'Guard Passes',
    techniqueName: 'Standing Pass',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — How to NEVER Get Stuck in the Closed Guard Again! | Jiu Jitsu Tutorial', videoUrl: 'https://www.youtube.com/watch?v=d_zfY7Kjezo' },
      { slot: 2, title: 'Energia Martial Arts — How to Pass Closed Guard in No-Gi BJJ (Standing Guard Break That Actually Works)', videoUrl: 'https://www.youtube.com/watch?v=wLIx6-Gy15k' },
      { slot: 3, title: 'BIG OSS Jiu-Jitsu Channel — How to Open Closed Guard and Pass Before They Establish Open Guard', videoUrl: 'https://www.youtube.com/watch?v=S0SbrTy2o6c' },
    ],
  },
  {
    lessonNumber: 21,
    categoryName: 'Guard Submission Counters',
    techniqueName: 'Triangle Choke Counters',
    videos: [
      { slot: 1, title: 'James Clingerman — How To Escape Triangle Choke PART 1 — Up, Down, Around, Out', videoUrl: 'https://www.youtube.com/watch?v=lgfdhznzoNo', description: 'Triangle choke escapes, not necessarily all of the original named counter sequence.' },
      { slot: 2, title: 'Pica Pau Jiu Jitsu & Grappling — Escaping Front Triangle Chokes. No Gi and Gi. Multiple stages of defense.', videoUrl: 'https://www.youtube.com/watch?v=vrwQnEXVo-M', description: 'Triangle choke escapes, not necessarily all of the original named counter sequence.' },
      { slot: 3, title: 'Knight Jiu-Jitsu — Six Triangle Choke Escapes | From Early to Very Late', videoUrl: 'https://www.youtube.com/watch?v=XvsneDpJ18Y', description: 'Triangle choke escapes, not necessarily all of the original named counter sequence.' },
    ],
  },
  {
    lessonNumber: 22,
    categoryName: 'Guard Submission Counters',
    techniqueName: 'Straight Armlock Counters',
    videos: [
      { slot: 1, title: 'Wimbledon Brazilian Jiu Jitsu & Self Defence — BJJ Basics 101 | How To Escape The Closed Guard Arm Bar |', videoUrl: 'https://www.youtube.com/watch?v=ljBgVzzoFXM' },
      { slot: 2, title: 'Stay Safe Martial Arts — How to Defend an Armbar from Closed Guard | Technique of the week', videoUrl: 'https://www.youtube.com/watch?v=TPD54MZaiXs' },
      { slot: 3, title: 'Danny Fung — Inside Experience: Jiu-Jitsu Fundamentals Class | Closed Guard Armbar, Clock Choke, & Armbar Escape', videoUrl: 'https://www.youtube.com/watch?v=3npKY-k0S3s' },
    ],
  },
  {
    lessonNumber: 23,
    categoryName: 'Guard Submission Counters',
    techniqueName: 'Kimura Counters',
    videos: [
      { slot: 1, title: 'The BJJ Project — Kimura Escape and Back Take from inside Closed Guard', videoUrl: 'https://www.youtube.com/watch?v=cvbo7__dM4o' },
      { slot: 2, title: 'Stephan Kesting — How to Escape the Kimura and Take Your Opponent\'s Back (5 Techniques)', videoUrl: 'https://www.youtube.com/watch?v=FvD_nX8jUkM' },
      { slot: 3, title: 'Brian Glick — Defending Kimura from Guard to Back Take', videoUrl: 'https://www.youtube.com/watch?v=aerArTFp0bo' },
    ],
  },
  {
    lessonNumber: 24,
    categoryName: 'Guard Submissions',
    techniqueName: 'Wrist Control Sequence',
    videos: [
      { slot: 1, title: 'Knight Jiu-Jitsu — Arm Bar to Triangle Transition', videoUrl: 'https://www.youtube.com/watch?v=T0Uyz-4o5FE', description: 'Armbar-to-triangle transitions from guard; the specific wrist-control setup could not be confirmed for every video.' },
      { slot: 2, title: 'JiuJitsu.com — Closed Guard Armbar to Triangle', videoUrl: 'https://www.youtube.com/watch?v=p4MIyDSRvdE', description: 'Armbar-to-triangle transitions from guard; the specific wrist-control setup could not be confirmed for every video.' },
      { slot: 3, title: 'Tiny Terrors BJJ — How to Chain Submissions from Closed Guard | Armbar to Triangle to Omoplata | BJJ Women\'s Class', videoUrl: 'https://www.youtube.com/watch?v=bymNLFXbF2g', description: 'Armbar-to-triangle transitions from guard; the specific wrist-control setup could not be confirmed for every video.' },
    ],
  },
  {
    lessonNumber: 25,
    categoryName: 'Guard Submissions',
    techniqueName: 'Triple Threat',
    videos: [
      { slot: 1, title: 'Asheville\'s Northside Jiu Jitsu — Guard Attack Flow: Cross Choke to Armbar to Triangle Sequence', videoUrl: 'https://www.youtube.com/watch?v=h3j0ok41z3M', description: 'The actual lesson combines cross-collar choke, armbar and triangle; omit the unrelated armbar/triangle/omoplata \'triple threat.\'' },
      { slot: 2, title: 'Breathe Jiu Jitsu — Cross Choke to Armbar to Triangle from Closed Guard', videoUrl: 'https://www.youtube.com/watch?v=rusxrFII0oo', description: 'The actual lesson combines cross-collar choke, armbar and triangle; omit the unrelated armbar/triangle/omoplata \'triple threat.\'' },
    ],
  },
  {
    lessonNumber: 26,
    categoryName: 'Guard Sweeps',
    techniqueName: 'Scissor Sweep',
    videos: [
      { slot: 1, title: 'Cobrinha Brazilian Jiu-Jitsu & Fitness — 3 Scissor Sweeps From Closed Guard Every BJJ White Belt Should Learn | Cobrinha BJJ', videoUrl: 'https://www.youtube.com/watch?v=cYXPvpmAmdk' },
      { slot: 2, title: 'Cobrinha Brazilian Jiu-Jitsu & Fitness — Scissor Sweep From Overhook Closed Guard | Cobrinha Online', videoUrl: 'https://www.youtube.com/watch?v=gE-B0IMK1CI' },
      { slot: 3, title: 'Renzo Gracie Jiu Jitsu DFW — Scissor Sweep From Closed Guard - How to Be A Good Drilling Partner - Key Details Scissor Sweep', videoUrl: 'https://www.youtube.com/watch?v=3guUZyHluGU' },
    ],
  },
  {
    lessonNumber: 28,
    categoryName: 'Sport Guards',
    techniqueName: 'Butterfly Guard',
    videos: [
      { slot: 1, title: 'The B-Team — An Introduction to Butterfly Guard with Nicky Ryan | B-Team Technique', videoUrl: 'https://www.youtube.com/watch?v=9M0XeJN9dX4' },
      { slot: 2, title: 'Knight Jiu-Jitsu — Submit, Sweep & Take the Back from Butterfly Guard | Jiu-Jitsu Attack Options', videoUrl: 'https://www.youtube.com/watch?v=7CsBL-7P7Nc' },
      { slot: 3, title: 'KD Grappling | Kieran Davern — Butterfly Guard Fundamentals | Distance Control | Grips', videoUrl: 'https://www.youtube.com/watch?v=kssNHN0oYD8' },
    ],
  },
  {
    lessonNumber: 29,
    categoryName: 'Sport Guards',
    techniqueName: 'Spider Guard',
    videos: [
      { slot: 1, title: 'Energia Martial Arts — Spider guard SYSTEM | Learn the ins and outs of the SPIDER GUARD', videoUrl: 'https://www.youtube.com/watch?v=T6JpTrywXsc' },
      { slot: 2, title: 'Energia Martial Arts — Spider guard FUNDAMENTALS | How to control, sweep and submit', videoUrl: 'https://www.youtube.com/watch?v=6MMB12vteKU' },
      { slot: 3, title: 'Manual do Jiu-Jitsu — Spider Guard in Jiu-Jitsu: 3 Sweeps to Surprise Passers', videoUrl: 'https://www.youtube.com/watch?v=DtCAwZFqY0Y' },
    ],
  },
  {
    lessonNumber: 30,
    categoryName: 'Half Guard Bottom',
    techniqueName: 'Guard Recovery',
    videos: [
      { slot: 1, title: 'TELARI — Mastering the Escape: Multiple Options from Bottom Half Guard', videoUrl: 'https://www.youtube.com/watch?v=k3JQlkHbXVE', description: 'Half-guard recovery options, including related framing and guard retention.' },
      { slot: 2, title: 'Work Harder AND Smarter BJJ — Stop the Tripod pass with this Half Guard recovery!!  Don\'t get smashed again!!!', videoUrl: 'https://www.youtube.com/watch?v=E8LWmnuHt5M', description: 'Half-guard recovery options, including related framing and guard retention.' },
      { slot: 3, title: 'BIG OSS Jiu-Jitsu Channel — 2 Ways To Recovery Full Guard From Half Guard, ( Lower Belts Must Know)', videoUrl: 'https://www.youtube.com/watch?v=WmHQNFtuxRk', description: 'Half-guard recovery options, including related framing and guard retention.' },
    ],
  },
  {
    lessonNumber: 31,
    categoryName: 'Half Guard Bottom',
    techniqueName: 'Take the Back',
    videos: [
      { slot: 1, title: 'TeachMeGrappling Coach Brian — Back Take from Bottom Half!', videoUrl: 'https://www.youtube.com/watch?v=vz-Wa6lRVgg' },
      { slot: 2, title: 'Jiu Jitsu Brotherhood — A Simple Half Guard Back Take', videoUrl: 'https://www.youtube.com/watch?v=P3epMdZgQrA' },
      { slot: 3, title: 'Jiu Jitsu Brotherhood — The Complete Underhook Half Guard System - Sweeps & Back Takes', videoUrl: 'https://www.youtube.com/watch?v=PVXpWtRjUS4' },
    ],
  },
  {
    lessonNumber: 32,
    categoryName: 'Half Guard Bottom',
    techniqueName: 'Elevator Sweep',
    videos: [
      { slot: 1, title: 'Toro Bravo Submission Grappling — SWEEP with the butterfly half guard', videoUrl: 'https://www.youtube.com/watch?v=15Ts_maOPg8', description: 'Half-butterfly/elevator hook sweeps from half guard, with related setups.' },
      { slot: 2, title: 'David Avellan — Bottom Half Guard Kimura Series - Elevator Sweep', videoUrl: 'https://www.youtube.com/watch?v=3DrVJNkQqFo', description: 'Half-butterfly/elevator hook sweeps from half guard, with related setups.' },
      { slot: 3, title: 'JeanJacquesMachado — JJM ONLINE 2006 - Half Guard To Butterfly Half To Hook Sweep Variation', videoUrl: 'https://www.youtube.com/watch?v=9d-z_4TjaPs', description: 'Half-butterfly/elevator hook sweeps from half guard, with related setups.' },
    ],
  },
  {
    lessonNumber: 33,
    categoryName: 'Half Guard Top',
    techniqueName: 'Tripod Pass',
    videos: [
      { slot: 1, title: 'CorePRO BJJ — With the High Tripod Half Guard Pass', videoUrl: 'https://www.youtube.com/watch?v=gwQ849G4uOY' },
      { slot: 2, title: 'Renzo Gracie Jiu Jitsu DFW — Tripod Half Guard Pressure Pass to 3/4 Mount to Mount Pass by Greg Hamilton BJJ', videoUrl: 'https://www.youtube.com/watch?v=Cv-K9AAloAQ' },
      { slot: 3, title: 'Brian Glick — Passing Half-Guard to Armlock and Triangle: Tripod Method (No Gi BJJ/Jiu-Jitsu/Judo/MMA)', videoUrl: 'https://www.youtube.com/watch?v=JLzL_9G8L4o' },
    ],
  },
  {
    lessonNumber: 34,
    categoryName: 'Half Guard Top',
    techniqueName: 'Sitting Pass',
    videos: [
      { slot: 1, title: 'Renzo Gracie Jiu Jitsu DFW — Half Guard Pass - Switch Base - Reverse Half - Leg Hook Passing to 3/4 Mount & Knee Cut', videoUrl: 'https://www.youtube.com/watch?v=bM6gVFqJPPw', description: 'Reverse-sit/switch-base/sit-through half-guard passing, related variants.' },
      { slot: 2, title: 'Bellingham BJJ — Fundamentals: Reverse Sit Pass From Half Guard', videoUrl: 'https://www.youtube.com/watch?v=78xpEkChBHI', description: 'Reverse-sit/switch-base/sit-through half-guard passing, related variants.' },
      { slot: 3, title: 'Hurricane Jiu Jitsu — One Pass To Rule Them All: Sit-Through Half Guard', videoUrl: 'https://www.youtube.com/watch?v=TDtFDUimWrk', description: 'Reverse-sit/switch-base/sit-through half-guard passing, related variants.' },
    ],
  },
  {
    lessonNumber: 35,
    categoryName: 'Half Guard Top',
    techniqueName: 'Three-Quarter Guard Pass',
    videos: [
      { slot: 1, title: '1-Minute Jiu Jitsu — Frustrated by Quarter Guard After Knee Slice? Escape & Pass Like a Pro!', videoUrl: 'https://www.youtube.com/watch?v=jRApo3UFjO4', description: 'Quarter guard/three-quarter mount passing after a knee is freed; related finish options.' },
      { slot: 2, title: 'New Concept BJJ — New Concept BJJ | Quarter Guard Defense: Slide Through Pass to Side Control | NoGi Coach Caleb', videoUrl: 'https://www.youtube.com/watch?v=KLgGrD6_nJM', description: 'Quarter guard/three-quarter mount passing after a knee is freed; related finish options.' },
      { slot: 3, title: 'BJJ Fanatics — Easy 3 Quarters Mount Pass by Adam Wardzinski', videoUrl: 'https://www.youtube.com/watch?v=taWOzL4fKBE', description: 'Quarter guard/three-quarter mount passing after a knee is freed; related finish options.' },
    ],
  },
  {
    lessonNumber: 36,
    categoryName: 'Back Mount Controls',
    techniqueName: 'Crossover Control',
    videos: [
      { slot: 1, title: 'The BJJ Project — Advanced Back Control: Using your legs for dominant control of the back', videoUrl: 'https://www.youtube.com/watch?v=Lrajxw5VHUg', description: 'Related back-control retention when escaping or losing a hook; exact Crossover Control and transfer sequence not confirmed.' },
      { slot: 2, title: 'Stephan Kesting — What to Do When Your Opponent Is Escaping Rear Mount', videoUrl: 'https://www.youtube.com/watch?v=cL5ktx94HjE', description: 'Related back-control retention when escaping or losing a hook; exact Crossover Control and transfer sequence not confirmed.' },
      { slot: 3, title: 'RVV BJJ — Inserting Hook Against Skilled Opponent - Back Control Basics Part 8', videoUrl: 'https://www.youtube.com/watch?v=Hv_9bXPYmfY', description: 'Related back-control retention when escaping or losing a hook; exact Crossover Control and transfer sequence not confirmed.' },
    ],
  },
  {
    lessonNumber: 37,
    categoryName: 'Back Mount Controls',
    techniqueName: 'Triple Threat',
    videos: [
      { slot: 1, title: 'The BJJ Project — Advanced Back Control: Using your legs for dominant control of the back', videoUrl: 'https://www.youtube.com/watch?v=Lrajxw5VHUg', description: 'Related back control and escape prevention; exact Gracie Triple Threat control sequence not confirmed.' },
      { slot: 2, title: 'Stephan Kesting — What to Do When Your Opponent Is Escaping Rear Mount', videoUrl: 'https://www.youtube.com/watch?v=cL5ktx94HjE', description: 'Related back control and escape prevention; exact Gracie Triple Threat control sequence not confirmed.' },
      { slot: 3, title: 'Keilerei — Backcontrol in BJJ - Control like a pro (BJJ / MMA / Grappling)', videoUrl: 'https://www.youtube.com/watch?v=0edwQHj8DrY', description: 'Related back control and escape prevention; exact Gracie Triple Threat control sequence not confirmed.' },
    ],
  },
  {
    lessonNumber: 38,
    categoryName: 'Back Mount Submissions',
    techniqueName: 'Choke Sequence',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — How to do the Rear Naked Choke in Jiu Jitsu | Jiu Jitsu Tutorial | BJJ Lessons', videoUrl: 'https://www.youtube.com/watch?v=KW2RvtWgBxU', description: 'Back choke fundamentals, hand fighting and finishing sequence.' },
      { slot: 2, title: 'Chewjitsu — Hand Fighting Details to Finish Chokes & Avoid Arm Burn Out (Gi/No Gi)', videoUrl: 'https://www.youtube.com/watch?v=narNUIT4W5A', description: 'Back choke fundamentals, hand fighting and finishing sequence.' },
      { slot: 3, title: 'Furious Stylez BJJ — The Complete Rear Naked Choke System | Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=rCLY37d7UAQ', description: 'Back choke fundamentals, hand fighting and finishing sequence.' },
    ],
  },
  {
    lessonNumber: 39,
    categoryName: 'Back Mount Submissions',
    techniqueName: 'Double Threat',
    videos: [
      { slot: 1, title: 'The Grapple Lab — 7 Submissions from BACK MOUNT', videoUrl: 'https://www.youtube.com/watch?v=p_omQwrwQzs', description: 'Back attack components (choke and armlock); exact simultaneous double-threat sequence not confirmed.' },
      { slot: 2, title: 'Chewjitsu — Unusual BJJ Armlock from Back Mount Catches People Off Guard', videoUrl: 'https://www.youtube.com/watch?v=S7SJiVKDNwI', description: 'Back attack components (choke and armlock); exact simultaneous double-threat sequence not confirmed.' },
      { slot: 3, title: 'Energia Martial Arts — Elite Back Attacks: Crazy Arm Trap Nobody Expects | No-Gi BJJ Back Control', videoUrl: 'https://www.youtube.com/watch?v=6VvveeXDYY4', description: 'Back attack components (choke and armlock); exact simultaneous double-threat sequence not confirmed.' },
    ],
  },
  {
    lessonNumber: 40,
    categoryName: 'Back Mount Submission Counters',
    techniqueName: 'Early Escape',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — How to Escape the Back EVERY TIME | Jiu Jitsu Back Escape System', videoUrl: 'https://www.youtube.com/watch?v=N6lKNqUOZoY', description: 'Early back-control escape fundamentals; exact Gracie variation not confirmed.' },
      { slot: 2, title: 'Knight Jiu-Jitsu — Complete Guide to Escaping Back Control | Jiu-Jitsu Escapes', videoUrl: 'https://www.youtube.com/watch?v=V_U1IHL2iGQ', description: 'Early back-control escape fundamentals; exact Gracie variation not confirmed.' },
      { slot: 3, title: 'Cole Combat Science — Basic BJJ: How to Escape Back Control 101', videoUrl: 'https://www.youtube.com/watch?v=-0tLm0nr3bE', description: 'Early back-control escape fundamentals; exact Gracie variation not confirmed.' },
    ],
  },
  {
    lessonNumber: 41,
    categoryName: 'Back Mount Submission Counters',
    techniqueName: 'Frame Escape',
    videos: [
      { slot: 1, title: 'Matt Arroyo Jiu Jitsu — How to Escape the Back EVERY TIME | Jiu Jitsu Back Escape System', videoUrl: 'https://www.youtube.com/watch?v=N6lKNqUOZoY', description: 'Related back-control escape and hand-fighting; exact Frame Escape entries not confirmed.' },
      { slot: 2, title: 'Knight Jiu-Jitsu — Complete Guide to Escaping Back Control | Jiu-Jitsu Escapes', videoUrl: 'https://www.youtube.com/watch?v=V_U1IHL2iGQ', description: 'Related back-control escape and hand-fighting; exact Frame Escape entries not confirmed.' },
      { slot: 3, title: 'Chewjitsu — How to Escape Back Mount like a Black Belt in BJJ', videoUrl: 'https://www.youtube.com/watch?v=JYzGfyg-cig', description: 'Related back-control escape and hand-fighting; exact Frame Escape entries not confirmed.' },
    ],
  },
  {
    lessonNumber: 42,
    categoryName: 'Straight Foot Locks',
    techniqueName: 'Open Guard Setup',
    videos: [
      { slot: 1, title: 'Submissions101 — Ankle Lock 101: From  Standing Open Guard', videoUrl: 'https://www.youtube.com/watch?v=4Y90yXhrurw', description: 'Standing/open-guard straight ankle lock setups.' },
      { slot: 2, title: 'Fat Snake Jiu Jitsu — Straight Ankle Lock from Standing Guard Pass', videoUrl: 'https://www.youtube.com/watch?v=kH9Fepg2NXI', description: 'Standing/open-guard straight ankle lock setups.' },
    ],
  },
  {
    lessonNumber: 43,
    categoryName: 'Straight Foot Locks',
    techniqueName: 'Primary Counter',
    videos: [
      { slot: 1, title: 'Energia Martial Arts — LEGLOCK escapes | Counter the FOOTLOCK position', videoUrl: 'https://www.youtube.com/watch?v=dLSbC8rJfAE' },
      { slot: 2, title: 'Dark Horse Martial Arts — Straight Ankle Defence and Counter!', videoUrl: 'https://www.youtube.com/watch?v=epFUELD2BEo' },
      { slot: 3, title: 'CorePRO BJJ — The Straight Ankle Lock Escape System (5 Options)', videoUrl: 'https://www.youtube.com/watch?v=jshmkE3cckQ' },
    ],
  },
  {
    lessonNumber: 44,
    categoryName: 'Toe Hold Foot Locks',
    techniqueName: 'Standard Toe Hold',
    videos: [
      { slot: 1, title: 'Brian Glick — Toehold Attacks: Submit OR Take the Back (bjj/jiu-jitsu/mma)', videoUrl: 'https://www.youtube.com/watch?v=UMqdg5dWUgY' },
      { slot: 2, title: 'Primate Jiu Jitsu — Toe Hold Breaking Mechanics | How to Make Toe Holds Hit FAST', videoUrl: 'https://www.youtube.com/watch?v=-MHavmbTqzI' },
      { slot: 3, title: 'Pica Pau Jiu Jitsu & Grappling — Toe Hold Leg Lock Submission: Ashi, Single Leg X, 50/50 & More!', videoUrl: 'https://www.youtube.com/watch?v=h_BYuPlK7HE' },
    ],
  },
  {
    lessonNumber: 45,
    categoryName: 'Toe Hold Foot Locks',
    techniqueName: 'Primary Counter',
    videos: [
      { slot: 1, title: 'Bernardo Faria BJJ Fanatics — Toe Hold Escape by Gordon Ryan', videoUrl: 'https://www.youtube.com/watch?v=1tbRCcR0eY8', description: 'Toe-hold counter and escape; other search results were attacks or older than the cutoff.' },
      { slot: 2, title: 'Knight Jiu-Jitsu — Countering Submissions with Submissions | Jiu-Jitsu Escapes & Extras', videoUrl: 'https://www.youtube.com/watch?v=LWoeGf5L-lI', description: 'Toe-hold counter and escape; other search results were attacks or older than the cutoff.' },
    ],
  },
  {
    lessonNumber: 47,
    categoryName: 'Knee Locks',
    techniqueName: 'Primary Counter',
    videos: [
      { slot: 1, title: 'BJJ Fanatics — Dean Lister Kneebar Escape That Still Works', videoUrl: 'https://www.youtube.com/watch?v=N6BQqVdJiMs', description: 'Kneebar escape instruction; exact Reverse Drop primary counter not confirmed.' },
      { slot: 2, title: 'SilverFoxBJJ — KNEE ON BELLY KNEEBAR ESCAPE | Ep:97 ROLLwithTheFOX ANTI-Virus Edition', videoUrl: 'https://www.youtube.com/watch?v=sPxLpLOtp_E', description: 'Kneebar escape instruction; exact Reverse Drop primary counter not confirmed.' },
    ],
  },
  {
    lessonNumber: 48,
    categoryName: 'Heel Hooks',
    techniqueName: 'Standard Heel Hook',
    videos: [
      { slot: 1, title: 'Jason Rau | No-Gi Jiu-Jitsu Coach — How to Beat the Heel Slip from Outside-Ashi: Tightest Heel Hook | Leglock Camp technique', videoUrl: 'https://www.youtube.com/watch?v=UdI2Qp6RfC4', description: 'Outside heel-hook mechanics and related setups; coach supervision required.' },
      { slot: 2, title: 'Dima Murovanni Bjj — Break the Outside / Outside heel hooks / Specific-Instructional / First 6 Minutes', videoUrl: 'https://www.youtube.com/watch?v=R52nkekWxuU', description: 'Outside heel-hook mechanics and related setups; coach supervision required.' },
      { slot: 3, title: 'Jason Rau | No-Gi Jiu-Jitsu Coach — Never lose the outside heel hook again (this changes everything)', videoUrl: 'https://www.youtube.com/watch?v=N5vRY54EQFg', description: 'Outside heel-hook mechanics and related setups; coach supervision required.' },
    ],
  },
  {
    lessonNumber: 49,
    categoryName: 'Heel Hooks',
    techniqueName: 'Primary Counter',
    videos: [
      { slot: 1, title: 'Pica Pau Jiu Jitsu & Grappling — Outside Heel Hook Defense and Escapes. Heel Slips, Freeing the Kneeline, & More', videoUrl: 'https://www.youtube.com/watch?v=dbA11KAfnHQ', description: 'Outside heel-hook escapes and related counters; Knight\'s multi-submission video includes an outside heel-hook counter at 18:00.' },
      { slot: 2, title: 'Less Impressed More Involved BJJ — What went wrong 😞 Outside Heel Hook Defense', videoUrl: 'https://www.youtube.com/watch?v=EybnA8rZzFo', description: 'Outside heel-hook escapes and related counters; Knight\'s multi-submission video includes an outside heel-hook counter at 18:00.' },
      { slot: 3, title: 'Knight Jiu-Jitsu — Countering Submissions with Submissions | Jiu-Jitsu Escapes & Extras', videoUrl: 'https://www.youtube.com/watch?v=LWoeGf5L-lI', description: 'Outside heel-hook escapes and related counters; Knight\'s multi-submission video includes an outside heel-hook counter at 18:00.' },
    ],
  },
  {
    lessonNumber: 50,
    categoryName: 'Front Attack Defenses',
    techniqueName: 'Sucker Punch Defense',
    videos: [
      { slot: 1, title: 'Seabrook Martial Arts Academy — Sucker Punch Defense With Hip Throw | Brazilian Jiu-Jitsu – Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=LPP40QPCjjA', description: 'Standing surprise-punch defense variations.' },
      { slot: 2, title: 'Jiu-Jitsu Outlet — Bodyfold Takedown: The BEST Sucker Punch Defense From Gracie Jiu Jitsu', videoUrl: 'https://www.youtube.com/watch?v=ujmL_L94Lfo', description: 'Standing surprise-punch defense variations.' },
      { slot: 3, title: 'Knight Jiu-Jitsu — Sucker Punch Defense to Guillotine with Eli Knight & Shane Fazen', videoUrl: 'https://www.youtube.com/watch?v=8r5oY_QtUK4', description: 'Standing surprise-punch defense variations.' },
    ],
  },
  {
    lessonNumber: 51,
    categoryName: 'Front Attack Defenses',
    techniqueName: 'Standing Headlock Defense',
    videos: [
      { slot: 1, title: 'Gracie Swindon Jiu-Jitsu School — 5 Headlock escapes from standing that everyone should know.', videoUrl: 'https://www.youtube.com/watch?v=aXslKsiABAg', description: 'Standing headlock defenses, including punch-defense variation.' },
      { slot: 2, title: 'Focused Fight Team — BJJ - Standing Headlock Escape | Punch Defense', videoUrl: 'https://www.youtube.com/watch?v=KOGYqugQ79c', description: 'Standing headlock defenses, including punch-defense variation.' },
      { slot: 3, title: 'Focused Fight Team — BJJ - Standing Headlock Escape | Single to Double Leg Takedown', videoUrl: 'https://www.youtube.com/watch?v=nmhlQ8NqlU8', description: 'Standing headlock defenses, including punch-defense variation.' },
    ],
  },
  {
    lessonNumber: 52,
    categoryName: 'Rear Attack Defenses',
    techniqueName: 'Standard Rear Choke Defense',
    videos: [
      { slot: 1, title: 'Fat Snake Jiu Jitsu — Standing Rear Naked Choke Escape', videoUrl: 'https://www.youtube.com/watch?v=ivzTuyjlVKA', description: 'Standing rear-choke escapes; exact Gracie sequence not confirmed.' },
      { slot: 2, title: 'Budo Brothers — How To Escape A Standing Rear-Naked Choke', videoUrl: 'https://www.youtube.com/watch?v=OvPx5vC2FW4', description: 'Standing rear-choke escapes; exact Gracie sequence not confirmed.' },
      { slot: 3, title: 'Chris Savarese — Chris Savarese Gracie Jiu-Jitsu standing rear naked choke defense', videoUrl: 'https://www.youtube.com/watch?v=Ei6qdizPS_w', description: 'Standing rear-choke escapes; exact Gracie sequence not confirmed.' },
    ],
  },
  {
    lessonNumber: 53,
    categoryName: 'Rear Attack Defenses',
    techniqueName: 'Pullback Rear Choke Defense',
    videos: [
      { slot: 1, title: 'Força Martial Arts & Fitness — Standing Rear Choke Defense Against Being Pulled Back', videoUrl: 'https://www.youtube.com/watch?v=5fTXoNQ6agA', description: 'Pullback-specific demonstrations and a broad Gracie standing-technique compilation (locate the pullback segment before publishing).' },
      { slot: 2, title: 'Gracie Charlottesville — Jiu-Jitsu Defense to the Rear Choke From Behind While Being Dragged by Gracie Charlottesville', videoUrl: 'https://www.youtube.com/watch?v=dTIDRA-0YY0', description: 'Pullback-specific demonstrations and a broad Gracie standing-technique compilation (locate the pullback segment before publishing).' },
      { slot: 3, title: 'Seabrook Martial Arts Academy — Gracie Jiu-Jitsu: 55 Standing BJJ Self-Defense Techniques | Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=kEmBDCV85nE', description: 'Pullback-specific demonstrations and a broad Gracie standing-technique compilation (locate the pullback segment before publishing).' },
    ],
  },
  {
    lessonNumber: 54,
    categoryName: 'Weapon Defenses',
    techniqueName: 'Close Range Club Defense',
    videos: [
      { slot: 1, title: 'Coach Britt - Las Vegas Combat Academy — How to Defend Against a Stick Attack | Get Inside & Neutralize the Threat', videoUrl: 'https://www.youtube.com/watch?v=7kpKKitgmEE', description: 'Close-range club defense and related stick-defense alternatives; compilation includes Gracie weapons techniques; confirm segment.' },
      { slot: 2, title: 'Grayson Greener BJJ — Helio Gracie Self Defense #56 Overhead Club Defense (Close Range)', videoUrl: 'https://www.youtube.com/watch?v=-6r_aNljO30', description: 'Close-range club defense and related stick-defense alternatives; compilation includes Gracie weapons techniques; confirm segment.' },
      { slot: 3, title: 'Seabrook Martial Arts Academy — Gracie Jiu-Jitsu: 55 Standing BJJ Self-Defense Techniques | Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=kEmBDCV85nE', description: 'Close-range club defense and related stick-defense alternatives; compilation includes Gracie weapons techniques; confirm segment.' },
    ],
  },
  {
    lessonNumber: 55,
    categoryName: 'Weapon Defenses',
    techniqueName: 'Overhand Knife Defense',
    videos: [
      { slot: 1, title: 'Soma Academy — Overhead Knife Defense #1 Bent Armlock', videoUrl: 'https://www.youtube.com/watch?v=tnL_MMaqlBQ', description: 'Overhead knife attack alternatives (not necessarily the Gracie variation) plus Gracie standing-technique compilation; confirm segment.' },
      { slot: 2, title: 'Rock Solid Martial Arts — Part 3 – Skip Hancock on Raining Lance | Knife Defense Concepts & Principles, Ed Parker’s Kenpo', videoUrl: 'https://www.youtube.com/watch?v=JWkyWdgPQNk', description: 'Overhead knife attack alternatives (not necessarily the Gracie variation) plus Gracie standing-technique compilation; confirm segment.' },
      { slot: 3, title: 'Seabrook Martial Arts Academy — Gracie Jiu-Jitsu: 55 Standing BJJ Self-Defense Techniques | Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=kEmBDCV85nE', description: 'Overhead knife attack alternatives (not necessarily the Gracie variation) plus Gracie standing-technique compilation; confirm segment.' },
    ],
  },
  {
    lessonNumber: 56,
    categoryName: 'Weapon Defenses',
    techniqueName: 'Front Gun Defense',
    videos: [
      { slot: 1, title: 'Jukido Academy — Gun Threat Defense | Jujitsu Disarm with George Rego Sensei || JUKIDO JUJITSU (Japanese Jujutsu)', videoUrl: 'https://www.youtube.com/watch?v=U0eOLarHw0A', description: 'Front gun-threat defense alternative and broader Gracie/Pedro Sauer curricula demonstrations; specific segment and safe instruction require coach review.' },
      { slot: 2, title: 'Seabrook Martial Arts Academy — Gracie Jiu-Jitsu: 55 Standing BJJ Self-Defense Techniques | Jamie Seabrook', videoUrl: 'https://www.youtube.com/watch?v=kEmBDCV85nE', description: 'Front gun-threat defense alternative and broader Gracie/Pedro Sauer curricula demonstrations; specific segment and safe instruction require coach review.' },
      { slot: 3, title: 'Dave Porter — Black Belt promotion under Master Pedro Sauer on August 1st, 2016', videoUrl: 'https://www.youtube.com/watch?v=sm7GVYCgQp4', description: 'Front gun-threat defense alternative and broader Gracie/Pedro Sauer curricula demonstrations; specific segment and safe instruction require coach review.' },
    ],
  },
  {
    lessonNumber: 57,
    categoryName: 'Clinch/Takedowns',
    techniqueName: 'Over-under Clinch Control',
    videos: [
      { slot: 1, title: 'Kata Jiu Jitsu — Over-Under Clinch: The Foundation of Your Takedown Game (BJJ, Wrestling, MMA) #jiujitsu #wrestling', videoUrl: 'https://www.youtube.com/watch?v=5AeR9kPByLM', description: 'Over-under clinch control and takedown entries.' },
      { slot: 2, title: 'Stuart Tomlinson — The Over/Under Clinch - Wrestling for BJJ & MMA with Lyubo Kumbarov', videoUrl: 'https://www.youtube.com/watch?v=x4ukb8sw7lQ', description: 'Over-under clinch control and takedown entries.' },
      { slot: 3, title: 'Merge Grappling — Wrestling for BJJ Class #2 Takedowns From The Over-Under / Clinch', videoUrl: 'https://www.youtube.com/watch?v=-qu7Ko5OOAc', description: 'Over-under clinch control and takedown entries.' },
    ],
  },
  {
    lessonNumber: 58,
    categoryName: 'Clinch/Takedowns',
    techniqueName: 'Pisão Front Kick',
    videos: [
      { slot: 1, title: 'Leroy BJJ — Relson teaches stomp and clinch techniques for self-defense 🔥', videoUrl: 'https://www.youtube.com/watch?v=0Bw6TBvxuhc', description: 'Pisão (also spelled Pizau) front/stomp kick and clinch applications.' },
      { slot: 2, title: 'True Warrior Fitness Jiu Jitsu & Muay Thai — The Forgotten Standup of Jiu Jitsu. Pizau, Pummeling, and Fight Ending Throws: TobyTigerHeart Grear', videoUrl: 'https://www.youtube.com/watch?v=iMKqDMvEU4g', description: 'Pisão (also spelled Pizau) front/stomp kick and clinch applications.' },
      { slot: 3, title: 'Mastery Jiu-Jitsu — Best kick for self-defense', videoUrl: 'https://www.youtube.com/watch?v=m1zEmLejSoE', description: 'Pisão (also spelled Pizau) front/stomp kick and clinch applications.' },
    ],
  },
  {
    lessonNumber: 59,
    categoryName: 'Clinch/Takedowns',
    techniqueName: 'Takedown Chain',
    videos: [
      { slot: 1, title: 'Jeff Chan MMAShredded — 7 Simple & Effective Chain Takedowns for MMA', videoUrl: 'https://www.youtube.com/watch?v=pr5-pzwukRc', description: 'Chain-wrestling takedown entries and combinations.' },
      { slot: 2, title: 'Shaj \'Superman\' Haque — GSP Wrestling Takedown from the Clinch – Double to Single Leg', videoUrl: 'https://www.youtube.com/watch?v=0BTaNxcjm1w', description: 'Chain-wrestling takedown entries and combinations.' },
      { slot: 3, title: 'Emerald Grappling — How to Chain Takedowns Into BJJ (Wrestling for BJJ)', videoUrl: 'https://www.youtube.com/watch?v=l_YexDTGkVI', description: 'Chain-wrestling takedown entries and combinations.' },
    ],
  },
  {
    lessonNumber: 60,
    categoryName: 'Clinch/Takedowns',
    techniqueName: 'Double Leg Counter',
    videos: [
      { slot: 1, title: 'Teaching you BJJ, MMA & Self-Defense — How to defend takedowns in MMA | BJJ |', videoUrl: 'https://www.youtube.com/watch?v=j6MLb7QMAAs', description: 'Double-leg defense/sprawl; confirm curriculum\'s exact counter.' },
      { slot: 2, title: 'Owen King (Fighter Training Online Academy) — How to Sprawl Against a Double Leg Takedown | MMA Tutorial', videoUrl: 'https://www.youtube.com/watch?v=AnqFPn3sNz8', description: 'Double-leg defense/sprawl; confirm curriculum\'s exact counter.' },
      { slot: 3, title: 'Nakama BJJ — Double Leg Defence — The Sprawl | BJJ Fundamentals Course S2E1', videoUrl: 'https://www.youtube.com/watch?v=Q7Sjr9yhfqg', description: 'Double-leg defense/sprawl; confirm curriculum\'s exact counter.' },
    ],
  },
];

export function buildSeedVideosForTechniques(
  techniques: VideoTechniqueItem[],
  categories: VideoCategoryItem[] = []
): VideoEntry[] {
  const byExactFundamentals = new Map<string, VideoTechniqueItem>();
  const byAnyProgram = new Map<string, VideoTechniqueItem>();
  const categoryNameById = new Map<string, string>();
  const mc1ByCatAndTech = new Map<string, VideoTechniqueItem>();
  const mc1MatchesByTechName = new Map<string, VideoTechniqueItem[]>();
  const mc2ByCatAndTech = new Map<string, VideoTechniqueItem>();
  const mc2MatchesByTechName = new Map<string, VideoTechniqueItem[]>();

  for (const cat of categories) {
    categoryNameById.set(cat.id, cat.name.trim().toLowerCase());
  }

  for (const tech of techniques) {
    const key = tech.name.trim().toLowerCase();
    if (!byAnyProgram.has(key)) {
      byAnyProgram.set(key, tech);
    }
    if (tech.programId === 'prog-fundamental-combatives' && !byExactFundamentals.has(key)) {
      byExactFundamentals.set(key, tech);
    }
    if (tech.programId === 'prog-master-class-1') {
      const existingList = mc1MatchesByTechName.get(key) || [];
      existingList.push(tech);
      mc1MatchesByTechName.set(key, existingList);

      const catNameLower = categoryNameById.get(tech.categoryId);
      if (catNameLower) {
        const composite = `${catNameLower}::${key}`;
        if (!mc1ByCatAndTech.has(composite)) {
          mc1ByCatAndTech.set(composite, tech);
        }
      }
    }
    if (tech.programId === 'prog-master-class-2') {
      const existingList = mc2MatchesByTechName.get(key) || [];
      existingList.push(tech);
      mc2MatchesByTechName.set(key, existingList);

      const catNameLower = categoryNameById.get(tech.categoryId);
      if (catNameLower) {
        const composite = `${catNameLower}::${key}`;
        if (!mc2ByCatAndTech.has(composite)) {
          mc2ByCatAndTech.set(composite, tech);
        }
      }
    }
  }

  const out: VideoEntry[] = [];
  for (const lesson of FUNDAMENTALS_LESSON_VIDEOS) {
    const key = lesson.techniqueName.trim().toLowerCase();
    const targetTech = byExactFundamentals.get(key) || byAnyProgram.get(key);
    if (!targetTech) continue;

    const isMasterClass = targetTech.programId.startsWith('prog-master-class');

    lesson.videos.forEach((vid, idx) => {
      out.push({
        id: `vid-fund-l${lesson.lessonNumber}-${idx + 1}`,
        programId: targetTech.programId,
        categoryId: targetTech.categoryId,
        techniqueId: targetTech.id,
        techniqueName: targetTech.name,
        title: vid.title,
        videoUrl: vid.videoUrl,
        level: isMasterClass ? 'Advanced' : 'Beginner',
        beltSection: isMasterClass ? 'Blue belt' : 'White belt',
        description: '',
        allowedMemberships: [],
        order: idx + 1,
      });
    });
  }

  for (const lesson of MC1_LESSON_VIDEOS) {
    const catKey = lesson.categoryName.trim().toLowerCase();
    const techKey = lesson.techniqueName.trim().toLowerCase();
    let targetTech = mc1ByCatAndTech.get(`${catKey}::${techKey}`);

    if (!targetTech) {
      const candidates = mc1MatchesByTechName.get(techKey) || [];
      if (candidates.length === 1) {
        targetTech = candidates[0];
      } else if (candidates.length > 1) {
        const expectedCatSlug = slugifyId('vcat-master-class-1', lesson.categoryName, 0);
        targetTech =
          candidates.find((c) => c.categoryId === expectedCatSlug) ||
          candidates.find((c) => c.id.includes(expectedCatSlug.replace('vcat-', '')));
      }
    }

    if (!targetTech) continue;

    lesson.videos.forEach((vid) => {
      out.push({
        id: `vid-mc1-l${lesson.lessonNumber}-${vid.slot}`,
        programId: targetTech.programId,
        categoryId: targetTech.categoryId,
        techniqueId: targetTech.id,
        techniqueName: targetTech.name,
        title: vid.title.slice(0, 160),
        videoUrl: vid.videoUrl.slice(0, 1000),
        level: 'Advanced',
        beltSection: 'Blue belt',
        description: String(vid.description || '').slice(0, 1500),
        allowedMemberships: [],
        order: vid.slot,
      });
    });
  }

  for (const lesson of MC2_LESSON_VIDEOS) {
    const catKey = lesson.categoryName.trim().toLowerCase();
    const techKey = lesson.techniqueName.trim().toLowerCase();
    let targetTech = mc2ByCatAndTech.get(`${catKey}::${techKey}`);

    if (!targetTech) {
      const candidates = mc2MatchesByTechName.get(techKey) || [];
      if (candidates.length === 1) {
        targetTech = candidates[0];
      } else if (candidates.length > 1) {
        const expectedCatSlug = slugifyId('vcat-master-class-2', lesson.categoryName, 0);
        targetTech =
          candidates.find((c) => c.categoryId === expectedCatSlug) ||
          candidates.find((c) => c.id.includes(expectedCatSlug.replace('vcat-', '')));
      }
    }

    if (!targetTech) continue;

    lesson.videos.forEach((vid) => {
      out.push({
        id: `vid-mc2-l${lesson.lessonNumber}-${vid.slot}`,
        programId: targetTech.programId,
        categoryId: targetTech.categoryId,
        techniqueId: targetTech.id,
        techniqueName: targetTech.name,
        title: vid.title.slice(0, 160),
        videoUrl: vid.videoUrl.slice(0, 1000),
        level: 'Advanced',
        beltSection: 'Blue belt',
        description: String(vid.description || '').slice(0, 1500),
        allowedMemberships: [],
        order: vid.slot,
      });
    });
  }

  return out;
}

export const MC2_LESSON_VIDEOS: MasterClassVideoSeedGroup[] = [
  {
    lessonNumber: 1,
    categoryName: "Mount Controls",
    techniqueName: "Low Mount Positioning",
    videos: [
      { slot: 1, title: "Ffion Davies", videoUrl: "https://www.youtube.com/watch?v=qW1t84rGK5E" },
      { slot: 2, title: "The B-Team (Nicky Ryan)", videoUrl: "https://www.youtube.com/watch?v=sTn25xj9UGw" },
      { slot: 3, title: "REALIZE BJJ LIFE", videoUrl: "https://www.youtube.com/watch?v=ADrveDJMLjU" },
    ],
  },
  {
    lessonNumber: 2,
    categoryName: "Mount Controls",
    techniqueName: "Explosive Roll Counters",
    videos: [
      { slot: 1, title: "BJJ Fanatics (Henry Akins)", videoUrl: "https://www.youtube.com/watch?v=lI3u2B17H2U" },
      { slot: 2, title: "The B-Team (Nicky Ryan)", videoUrl: "https://www.youtube.com/watch?v=sTn25xj9UGw" },
      { slot: 3, title: "Bernardo Faria", videoUrl: "https://www.youtube.com/watch?v=uUwx477ZKjQ" },
    ],
  },
  {
    lessonNumber: 3,
    categoryName: "Mount Escapes",
    techniqueName: "Modified Mount Escapes",
    videos: [
      { slot: 1, title: "Gracie Ohio Jiu-Jitsu Academy", videoUrl: "https://www.youtube.com/watch?v=WUNFDi5Cz4E" },
      { slot: 2, title: "Coach Nic Gregoriades", videoUrl: "https://www.youtube.com/watch?v=P6TXE1sb1ME" },
      { slot: 3, title: "Ithaca BJJ", videoUrl: "https://www.youtube.com/watch?v=9djXW3j3FZE" },
    ],
  },
  {
    lessonNumber: 4,
    categoryName: "Mount Escapes",
    techniqueName: "Hip Thrust Escape",
    videos: [
      { slot: 1, title: "Gracie Jiu-Jitsu Burwood", videoUrl: "https://www.youtube.com/watch?v=bBXLQicTICM" },
      { slot: 2, title: "The Grapple Lab (Kipping variation)", videoUrl: "https://www.youtube.com/watch?v=XRIeRq8Pz3k" },
      { slot: 3, title: "Danny Mitchell MMA (Hip bump variation)", videoUrl: "https://www.youtube.com/watch?v=BeflSmoAVyw" },
    ],
  },
  {
    lessonNumber: 5,
    categoryName: "Mount Submission Counters",
    techniqueName: "Neck-hug Counters",
    videos: [
      { slot: 1, title: "BJJ Mindmap (Neck-hug variation at 5:02)", videoUrl: "https://www.youtube.com/watch?v=0fnXcAit138" },
    ],
  },
  {
    lessonNumber: 6,
    categoryName: "Mount Submission Counters",
    techniqueName: "Cross Choke Counters",
    videos: [
      { slot: 1, title: "Gracie Ohio Jiu-Jitsu Academy", videoUrl: "https://www.youtube.com/watch?v=iX7A-5z74qg" },
      { slot: 2, title: "Danny Fung", videoUrl: "https://www.youtube.com/watch?v=396GF70CNKk" },
      { slot: 3, title: "Six Blades NOVA (Emil Takeuchi)", videoUrl: "https://www.youtube.com/watch?v=iTr1-K7N9S4" },
    ],
  },
  {
    lessonNumber: 7,
    categoryName: "Mount Submissions",
    techniqueName: "High Mount Armlock",
    videos: [
      { slot: 1, title: "Matt Arroyo Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=iUap4TaYVQc" },
      { slot: 2, title: "Gracie Barra Aliso Viejo", videoUrl: "https://www.youtube.com/watch?v=jTYST61OsqA" },
      { slot: 3, title: "Gold BJJ", videoUrl: "https://www.youtube.com/watch?v=ywC2YT03t0U" },
    ],
  },
  {
    lessonNumber: 8,
    categoryName: "Mount Submissions",
    techniqueName: "Arm Triangle",
    videos: [
      { slot: 1, title: "The B-Team (Nicky Ryan, at 15:02)", videoUrl: "https://www.youtube.com/watch?v=sTn25xj9UGw" },
      { slot: 2, title: "Bernardo Faria BJJ Fanatics", videoUrl: "https://www.youtube.com/watch?v=203yxArxCq4" },
      { slot: 3, title: "KD Grappling", videoUrl: "https://www.youtube.com/watch?v=uPEcImFewkg" },
    ],
  },
  {
    lessonNumber: 9,
    categoryName: "Side Mount Controls",
    techniqueName: "Shrimp Escape Prevention",
    videos: [
      { slot: 1, title: "Kata Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=1sPBn2-I9vU" },
      { slot: 2, title: "BTR BJJ", videoUrl: "https://www.youtube.com/watch?v=ONZgJgPSTK0" },
      { slot: 3, title: "O2 BJJ", videoUrl: "https://www.youtube.com/watch?v=b-YDZciktZU" },
    ],
  },
  {
    lessonNumber: 10,
    categoryName: "Side Mount Controls",
    techniqueName: "Mount Transitions",
    videos: [
      { slot: 1, title: "Jiu-Jitsu Brotherhood", videoUrl: "https://www.youtube.com/watch?v=zqQx9SsgdBw" },
      { slot: 2, title: "KD Grappling", videoUrl: "https://www.youtube.com/watch?v=XR_KnTDmbUc" },
      { slot: 3, title: "Nakama BJJ", videoUrl: "https://www.youtube.com/watch?v=PTE9qy5MUzI" },
    ],
  },
  {
    lessonNumber: 11,
    categoryName: "Side Mount Escapes",
    techniqueName: "Headlock Escapes 3 & 4",
    videos: [
      { slot: 1, title: "Nexus Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=ecedu6TYSDM" },
      { slot: 2, title: "RVV BJJ", videoUrl: "https://www.youtube.com/watch?v=Ov57gLAu1z8" },
      { slot: 3, title: "Ramsey Dewey", videoUrl: "https://www.youtube.com/watch?v=WA7Xwx_fMfI" },
    ],
  },
  {
    lessonNumber: 12,
    categoryName: "Side Mount Escapes",
    techniqueName: "Turtle Get-up",
    videos: [
      { slot: 1, title: "Josh Saunders", videoUrl: "https://www.youtube.com/watch?v=T_SZrBmx2ys" },
      { slot: 2, title: "BJJ Fanatics (Adam Wardziński)", videoUrl: "https://www.youtube.com/watch?v=cgFI0zphU-E" },
      { slot: 3, title: "Focused Fight Team", videoUrl: "https://www.youtube.com/watch?v=y_wJmobQ2ZE" },
    ],
  },
  {
    lessonNumber: 13,
    categoryName: "Side Mount Submissions",
    techniqueName: "Split Series",
    videos: [
      { slot: 1, title: "Stephan Kesting", videoUrl: "https://www.youtube.com/watch?v=HS2cVCrO9ew" },
      { slot: 2, title: "Kata Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=YsHxFIpdMBE" },
      { slot: 3, title: "KD Grappling", videoUrl: "https://www.youtube.com/watch?v=Szq7zaJ70aA" },
    ],
  },
  {
    lessonNumber: 14,
    categoryName: "Side Mount Submissions",
    techniqueName: "Lapel Chokes",
    videos: [
      { slot: 1, title: "Hayabusa", videoUrl: "https://www.youtube.com/watch?v=mqNr2kdJ_LU" },
      { slot: 2, title: "Eduardo Fraga BJJ", videoUrl: "https://www.youtube.com/watch?v=F0bLEA7P80c" },
      { slot: 3, title: "Evolve Mixed Martial Arts", videoUrl: "https://www.youtube.com/watch?v=8es_IdfVmNU" },
    ],
  },
  {
    lessonNumber: 15,
    categoryName: "Side Mount Submissions",
    techniqueName: "Knee on Stomach",
    videos: [
      { slot: 1, title: "The Grapple Lab", videoUrl: "https://www.youtube.com/watch?v=33dlwbE8lYM" },
      { slot: 2, title: "Gold BJJ", videoUrl: "https://www.youtube.com/watch?v=wh0ArrZsTwo" },
      { slot: 3, title: "Knight Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=tijAb96UWzY" },
    ],
  },
  {
    lessonNumber: 16,
    categoryName: "SM Submission Counters",
    techniqueName: "Armlock Counters",
    videos: [
      { slot: 1, title: "Malachy Friedman", videoUrl: "https://www.youtube.com/watch?v=k9TUdk_wRk0" },
      { slot: 2, title: "Crash and Flow BJJ", videoUrl: "https://www.youtube.com/watch?v=DoDGHC3Ob0E" },
      { slot: 3, title: "Energia Martial Arts", videoUrl: "https://www.youtube.com/watch?v=NR9rwuT9ncM" },
    ],
  },
  {
    lessonNumber: 17,
    categoryName: "SM Submission Counters",
    techniqueName: "Lapel Choke Counters",
    videos: [
      { slot: 1, title: "John Connors (Old Man BJJ)", videoUrl: "https://www.youtube.com/watch?v=FAhLIItTLQU" },
    ],
  },
  {
    lessonNumber: 18,
    categoryName: "Guard Controls",
    techniqueName: "Hazel Counters",
    videos: [
      { slot: 1, title: "Kenny Florian", videoUrl: "https://www.youtube.com/watch?v=dmmlw4BR9r8" },
      { slot: 2, title: "Jujutsuka Wellness and Self Defense", videoUrl: "https://www.youtube.com/watch?v=pqluL-_vPuo" },
      { slot: 3, title: "Roy Marsh Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=g4tegSPX8a0" },
    ],
  },
  {
    lessonNumber: 19,
    categoryName: "Guard Controls",
    techniqueName: "Open Guard Connections",
    videos: [
      { slot: 1, title: "Less Impressed More Involved BJJ", videoUrl: "https://www.youtube.com/watch?v=Hzj5eGpuHEM" },
      { slot: 2, title: "Jordan Teaches Jiujitsu", videoUrl: "https://www.youtube.com/watch?v=cdV5cRGYsyA" },
      { slot: 3, title: "Jon Thomas BJJ", videoUrl: "https://www.youtube.com/watch?v=ToKDHylpgDY" },
    ],
  },
  {
    lessonNumber: 20,
    categoryName: "Guard Passes",
    techniqueName: "Standing Knee Split",
    videos: [
      { slot: 1, title: "Jon Thomas BJJ", videoUrl: "https://www.youtube.com/watch?v=P9NWlCDSV4A" },
      { slot: 2, title: "REALIZE BJJ LIFE", videoUrl: "https://www.youtube.com/watch?v=kkumMYnF-fQ" },
      { slot: 3, title: "Danny Fung", videoUrl: "https://www.youtube.com/watch?v=EIFHUYP5gkM" },
    ],
  },
  {
    lessonNumber: 21,
    categoryName: "Guard Passes",
    techniqueName: "Same Side Control",
    videos: [
      { slot: 1, title: "The Jiu-Jitsu Therapist – My Favorite Guard Pass In The Gi", videoUrl: "https://www.youtube.com/watch?v=2GAodsMauJo", description: "same-side collar grip back-step pass" },
      { slot: 2, title: "Gracie Barra HQ - California – Open Guard Pass with Top Collar and Pant Grips", videoUrl: "https://www.youtube.com/watch?v=Q18VJX9vqO4", description: "collar-and-pant open-guard pass" },
      { slot: 3, title: "BJJ Fanatics – Open Guard Passing Fundamentals", videoUrl: "https://www.youtube.com/watch?v=sTn25xj9UGw", description: "Open guard passing concepts" },
    ],
  },
  {
    lessonNumber: 22,
    categoryName: "Guard Passes",
    techniqueName: "Butterfly Guard",
    videos: [
      { slot: 1, title: "Bernardo Faria BJJ Fanatics – The Most Uncomfortable Guard Pass In Jiu-Jitsu?", videoUrl: "https://www.youtube.com/watch?v=J_M8v_z_ZeA", description: "Technique match" },
      { slot: 2, title: "Stephan Kesting – How to Pass Butterfly Guard and Take the Back", videoUrl: "https://www.youtube.com/watch?v=9MgS-T_Hj64", description: "Technique match" },
      { slot: 3, title: "Manual do Jiu-Jitsu – How to Pass the Seated/Butterfly Guard in Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=KHllqOZEkpw", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 23,
    categoryName: "Guard Passes",
    techniqueName: "Spider Guard",
    videos: [
      { slot: 1, title: "BJJ Fanatics – Hip Bump Spider Guard Pass by Marcus Buchecha Almeida", videoUrl: "https://www.youtube.com/watch?v=dr7vdh0PIrk", description: "Technique match" },
      { slot: 2, title: "JonThomasBJJ – This Detail DESTROYS Every Guard in Jiu Jitsu ( Pt 2 )", videoUrl: "https://www.youtube.com/watch?v=D7V0S8RrXZw&t=397s", description: "Spider guard passing section" },
      { slot: 3, title: "ATOM Jiu Jitsu & Science – How to Pass Spider Guard Like a Black Belt", videoUrl: "https://www.youtube.com/watch?v=emFxVfUO7n8", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 24,
    categoryName: "Guard Submissions Counters",
    techniqueName: "Triangle Choke Counters",
    videos: [
      { slot: 1, title: "James Clingerman – How To Escape Triangle Choke PART 1 — Up, Down, Around, Out", videoUrl: "https://www.youtube.com/watch?v=lgfdhznzoNo", description: "Technique match" },
      { slot: 2, title: "James Clingerman – How To Escape Triangle Choke PART 2 — Protecting the Arm", videoUrl: "https://www.youtube.com/watch?v=sC7i9qnV_fo", description: "Technique match" },
      { slot: 3, title: "Coach Nic G Jiu-Jitsu – Escaping the Triangle Choke", videoUrl: "https://www.youtube.com/watch?v=M5_ku1imUMo", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 25,
    categoryName: "Guard Submission Counters",
    techniqueName: "Lapel Choke Counters",
    videos: [
      { slot: 1, title: "JeanJacquesMachado – Defending The Cross Collar Choke From The Closed Guard", videoUrl: "https://www.youtube.com/watch?v=Za23BhjDS4M", description: "Technique match" },
      { slot: 2, title: "Wayne Sniffen – Cross Choke Defense from Guard - Two Quick Tips", videoUrl: "https://www.youtube.com/watch?v=QIRF2B9riAA", description: "Technique match" },
      { slot: 3, title: "Marcelo Galdino BJJ – Do you know how to defend against a cross choke from closed guard?", videoUrl: "https://www.youtube.com/watch?v=7EK7rG7CAlU", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 26,
    categoryName: "Guard Submissions",
    techniqueName: "Omoplata",
    videos: [
      { slot: 1, title: "Manual do Jiu-Jitsu – How to Perform the Omoplata in Jiu-Jitsu", videoUrl: "https://www.youtube.com/watch?v=MYjz-zeZzL0", description: "Technique match" },
      { slot: 2, title: "BJJ Fanatics – Clark Gracie Omoplata Entry From Closed Guard", videoUrl: "https://www.youtube.com/watch?v=CWVJ5fMjvWU", description: "Technique match" },
      { slot: 3, title: "Jiu Jitsu Brotherhood – Closed Guard Omoplata Fundamentals", videoUrl: "https://www.youtube.com/watch?v=mFGVj3KPP94", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 27,
    categoryName: "Guard Submissions",
    techniqueName: "Triangle Mastery",
    videos: [
      { slot: 1, title: "The BJJ Project – Leg Triangle Secrets: Maximising the tap finish", videoUrl: "https://www.youtube.com/watch?v=OSZzHhP1IDs", description: "Technique match" },
      { slot: 2, title: "Bloom BJJ – Triangle Choke Instructional | Step-By-Step", videoUrl: "https://www.youtube.com/watch?v=KCowtuYKJXs", description: "Technique match" },
      { slot: 3, title: "Boston Submission Fighting – Your Triangle Choke is WRONG", videoUrl: "https://www.youtube.com/watch?v=LDblXB61pok", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 28,
    categoryName: "Guard Sweeps",
    techniqueName: "Sit-up Sweep",
    videos: [
      { slot: 1, title: "Knight Jiu-Jitsu – 10 Options from Hip Bump Sweep", videoUrl: "https://www.youtube.com/watch?v=42tl59plPBo", description: "Technique match" },
      { slot: 2, title: "Kovar's Satori Academy – Hip Bump Sweep — BJJ Grappling Reversal", videoUrl: "https://www.youtube.com/watch?v=kTKQR1lzv3M", description: "Technique match" },
      { slot: 3, title: "James Clingerman – Sit-Up Sweep (Hip-Bump Sweep) from Guard", videoUrl: "https://www.youtube.com/watch?v=wwOv60RDErQ", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 29,
    categoryName: "Guard Sweeps",
    techniqueName: "Overhead Sweep",
    videos: [
      { slot: 1, title: "BJJ Fanatics – Adam Wardzinski 's SIMPLE Overhead Sweep", videoUrl: "https://www.youtube.com/watch?v=kmc6-1S-Ko8", description: "Technique match" },
      { slot: 2, title: "Digitsu – Overhead Sweep from De La Riva by Danny Stolfi", videoUrl: "https://www.youtube.com/watch?v=fr56Q1OMoOM", description: "Technique match" },
      { slot: 3, title: "Josh Presley – Closed Guard: Sweeps and Back Takes", videoUrl: "https://www.youtube.com/watch?v=LbZKRbIWpBY&t=2091s", description: "Overhead sweep section" },
    ],
  },
  {
    lessonNumber: 30,
    categoryName: "Sport Guards",
    techniqueName: "X-Guard",
    videos: [
      { slot: 1, title: "Bernardo Faria BJJ Fanatics – The 'Lazy' X-Guard That Lets You Sweep ANYONE", videoUrl: "https://www.youtube.com/watch?v=vRaBh0XQwoM", description: "Technique match" },
      { slot: 2, title: "BJJ Fanatics – Basic X Guard Sweep by Bernardo Faria", videoUrl: "https://www.youtube.com/watch?v=f7A1vv0-A2U", description: "Technique match" },
      { slot: 3, title: "Ramsey Dewey – X-Guard bait & switch sweep", videoUrl: "https://www.youtube.com/watch?v=8ose2uzvYUc", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 31,
    categoryName: "Half Guard Bottom",
    techniqueName: "Basic Sweep Chain",
    videos: [
      { slot: 1, title: "Jiu Jitsu Brotherhood – The Complete Underhook Half Guard System", videoUrl: "https://www.youtube.com/watch?v=PVXpWtRjUS4", description: "Technique match" },
      { slot: 2, title: "Submissions101 – Half Guard Sweeps x2 with Pedro Sauer", videoUrl: "https://www.youtube.com/watch?v=DYh2dEXE6qY", description: "Technique match" },
      { slot: 3, title: "Chewjitsu – BJJ Half Guard Sweep So Effortless It Feels like Cheating", videoUrl: "https://www.youtube.com/watch?v=Ei1qkyNXS5U", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 32,
    categoryName: "Half Guard Bottom",
    techniqueName: "Butterfly Half Guard",
    videos: [
      { slot: 1, title: "Learn Faster BJJ – Master the Butterfly Half Guard", videoUrl: "https://www.youtube.com/watch?v=ocqwWmhRo8E&t=1630s", description: "Sweep segment" },
      { slot: 2, title: "KD Grappling | Kieran Davern – Arm Drag Attacks From Half Butterfly Guard", videoUrl: "https://www.youtube.com/watch?v=8WHL3M0dAhg", description: "Technique match" },
      { slot: 3, title: "Toro Bravo Submission Grappling – SWEEP with the butterfly half guard", videoUrl: "https://www.youtube.com/watch?v=15Ts_maOPg8", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 33,
    categoryName: "Half Guard Top",
    techniqueName: "Tripod Pass Extras",
    videos: [
      { slot: 1, title: "Brian Glick – This Tripod Pass Crushes Every Knee Shield Guard", videoUrl: "https://www.youtube.com/watch?v=3QHh2NC4u14", description: "Technique match" },
      { slot: 2, title: "KD Grappling | Kieran Davern – High Tripod Passing", videoUrl: "https://www.youtube.com/watch?v=5YIAbhsaCGo", description: "Technique match" },
      { slot: 3, title: "CorePRO BJJ – With the High Tripod Half Guard Pass", videoUrl: "https://www.youtube.com/watch?v=gwQ849G4uOY", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 34,
    categoryName: "Half Guard Top",
    techniqueName: "Reverse Half Guard Pass",
    videos: [
      { slot: 1, title: "Renzo Gracie Jiu Jitsu DFW – Half Guard Pass - Switch Base - Reverse Half", videoUrl: "https://www.youtube.com/watch?v=bM6gVFqJPPw", description: "Technique match" },
      { slot: 2, title: "Renzo Gracie Jiu Jitsu DFW – Reverse Half Guard Passing by Greg Hamilton", videoUrl: "https://www.youtube.com/watch?v=OXtM1txDwFU", description: "Technique match" },
      { slot: 3, title: "Bellingham BJJ – Fundamentals: Reverse Sit Pass From Half Guard", videoUrl: "https://www.youtube.com/watch?v=78xpEkChBHI", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 35,
    categoryName: "Back Mount Controls",
    techniqueName: "Turtle Control",
    videos: [
      { slot: 1, title: "Justen Hamilton – DESTROY THE TURTLE - Top Turtle System", videoUrl: "https://www.youtube.com/watch?v=mpYxySF7YNM", description: "Control and maintenance section" },
      { slot: 2, title: "SBG PDX & Vancouver – Turtle Top Control: Sprawl Mechanics Explained", videoUrl: "https://www.youtube.com/watch?v=b3HRI9zCjoQ", description: "Technique match" },
      { slot: 3, title: "The Grapple Lab – How to TAKE THE BACK from Turtle Position", videoUrl: "https://www.youtube.com/watch?v=4otKYyih5AU", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 36,
    categoryName: "Back Mount Controls",
    techniqueName: "Modified Back Mount",
    videos: [
      { slot: 1, title: "The BJJ Project – Advanced Back Control: Using your legs", videoUrl: "https://www.youtube.com/watch?v=Lrajxw5VHUg", description: "Back retention using legs" },
      { slot: 2, title: "Kata Jiu Jitsu – BJJ Back Control: Strong Side vs Weak Side Explained", videoUrl: "https://www.youtube.com/watch?v=-XLM43TrPwg", description: "Strong-side/weak-side back control" },
      { slot: 3, title: "The Grapple Lab – Dominate BACK MOUNT with these Control Tips", videoUrl: "https://www.youtube.com/watch?v=DBx9Ay4Z3U4", description: "Lower-body retention" },
    ],
  },
  {
    lessonNumber: 37,
    categoryName: "Back Mount Submissions",
    techniqueName: "Reverse Triangle",
    videos: [
      { slot: 1, title: "Bernardo Faria BJJ Fanatics – How GORDON RYAN Secures the Back Triangle", videoUrl: "https://www.youtube.com/watch?v=z7dI1fhHlA8", description: "Technique match" },
      { slot: 2, title: "Kat Jiu Jitsu – Rear Triangle Choke from Back Control", videoUrl: "https://www.youtube.com/watch?v=G0rdqx6ftg8", description: "Technique match" },
      { slot: 3, title: "Wim Deputter BJJ – How To Do A Reverse Triangle From The Back", videoUrl: "https://www.youtube.com/watch?v=1VMYIm6u-RY", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 38,
    categoryName: "Back Mount Submissions",
    techniqueName: "Clock Choke",
    videos: [
      { slot: 1, title: "BIG OSS Jiu-Jitsu Channel – How to Submit Your Opponents From Turtle Position", videoUrl: "https://www.youtube.com/watch?v=ql37j712KF0", description: "Technique match" },
      { slot: 2, title: "Kat Jiu Jitsu – How to Hit the Clock Choke from Turtle", videoUrl: "https://www.youtube.com/watch?v=NnmFo3v9G3Y", description: "Technique match" },
      { slot: 3, title: "De Souza Dojo TV – Clock Choke attack from turtle", videoUrl: "https://www.youtube.com/watch?v=0ONc_C-_des", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 39,
    categoryName: "Back Mount Submission Counters",
    techniqueName: "Lapel Choke Counters",
    videos: [
      { slot: 1, title: "Energia Martial Arts – How to ESCAPE the Bow and Arrow Choke", videoUrl: "https://www.youtube.com/watch?v=erSAR1HhKAA", description: "Bow-and-arrow choke counter" },
      { slot: 2, title: "James Clingerman – Bow and Arrow Choke ESCAPE", videoUrl: "https://www.youtube.com/watch?v=xEJ4hil-Pfg", description: "Bow-and-arrow choke counter" },
      { slot: 3, title: "Gracie Ohio Jiu-Jitsu Academy – Defending Collar Chokes From Back Mount", videoUrl: "https://www.youtube.com/watch?v=-lS7djEgc6E", description: "Basic collar choke and bow-and-arrow defense" },
    ],
  },
  {
    lessonNumber: 40,
    categoryName: "Back Mount Submission Counters",
    techniqueName: "Turtle Escapes",
    videos: [
      { slot: 1, title: "BJJ focus camps – JOZEF CHEN revolutionizing turtle", videoUrl: "https://www.youtube.com/watch?v=Ft6OyIZ6vPs", description: "Technique match" },
      { slot: 2, title: "Less Impressed More Involved – Turtle Escapes, Back Control", videoUrl: "https://www.youtube.com/watch?v=Pq7onkQisB0", description: "Technique match" },
      { slot: 3, title: "BIG OSS Jiu-Jitsu Channel – 5 Ways To Recover Guard From Turtle Position", videoUrl: "https://www.youtube.com/watch?v=i08uQgulYmc", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 41,
    categoryName: "Straight Foot Locks",
    techniqueName: "Butterfly Guard Setup",
    videos: [
      { slot: 1, title: "Thrace Jiu Jitsu – Butterfly Guard Setup (Leg Locks)", videoUrl: "https://www.youtube.com/watch?v=8JQjB0e_z68", description: "Butterfly entries and belly-down transfer" },
      { slot: 2, title: "BJJ Fanatics – Easily Submit Opponents with THIS Butterfly Ankle Lock Dilemma", videoUrl: "https://www.youtube.com/watch?v=ixHZ1Ja_zA0", description: "Butterfly ankle lock" },
      { slot: 3, title: "Vital Jiu Jitsu – Belly Down Straight Ankle Lock from Single Leg-X Guard", videoUrl: "https://www.youtube.com/watch?v=VDmKvcKdoiw", description: "Belly-down transfer/finish" },
    ],
  },
  {
    lessonNumber: 42,
    categoryName: "Straight Foot Locks",
    techniqueName: "Standing Counter",
    videos: [
      { slot: 1, title: "CorePRO BJJ – The Straight Ankle Lock Escape System", videoUrl: "https://www.youtube.com/watch?v=jshmkE3cckQ", description: "Straight ankle lock escapes" },
      { slot: 2, title: "More Than Grappling – Escape the Straight Ankle Lock", videoUrl: "https://www.youtube.com/watch?v=_d9buGzaHoA", description: "Straight ankle lock escape" },
      { slot: 3, title: "Marcelo Garcia Jiu-Jitsu – Marcelo Garcia: Escaping Straight Ankle Lock", videoUrl: "https://www.youtube.com/watch?v=R6UYyMKi0oU", description: "Straight ankle lock defense" },
    ],
  },
  {
    lessonNumber: 43,
    categoryName: "Toe Hold Foot Locks",
    techniqueName: "Diving Toe Hold",
    videos: [
      { slot: 1, title: "Knight Jiu-Jitsu – Attack Style Guard Passing Options", videoUrl: "https://www.youtube.com/watch?v=FJQ4Y0vxHpY&t=550s", description: "Diving toe hold segment" },
      { slot: 2, title: "JeanJacquesMachado – JJM ONLINE 2006 - Rolling Toe Hold From Open Guard", videoUrl: "https://www.youtube.com/watch?v=dPXszOyTXQU", description: "Rolling toe hold from open guard" },
      { slot: 3, title: "BJJ Fanatics – Advanced Toe Hold Details", videoUrl: "https://www.youtube.com/watch?v=kTKQR1lzv3M", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 44,
    categoryName: "Toe Hold Foot Locks",
    techniqueName: "Diving Toe Hold Counters",
    videos: [
      { slot: 1, title: "RVV BJJ – Toe Hold Defense Part 4 - The Rolling Toe Hold", videoUrl: "https://www.youtube.com/watch?v=9GvicevbYsc", description: "Direct rolling toe hold defense" },
      { slot: 2, title: "Bernardo Faria BJJ Fanatics – Toe Hold Escape by Gordon Ryan", videoUrl: "https://www.youtube.com/watch?v=1tbRCcR0eY8", description: "Toe hold escape" },
      { slot: 3, title: "Flow and Fight – Leg Lock Defense Fundamentals", videoUrl: "https://www.youtube.com/watch?v=oe1Vc29wpAY", description: "Toe hold defense" },
    ],
  },
  {
    lessonNumber: 45,
    categoryName: "Knee Locks",
    techniqueName: "Reverse Cross Chest (RCC) Knee Lock",
    videos: [
      { slot: 1, title: "Stephan Kesting – A Sneaky Kneebar Attack from Side Control", videoUrl: "https://www.youtube.com/watch?v=Nnnt2VWzwek", description: "Side-control kneebar" },
      { slot: 2, title: "BJJ Fanatics – Side Control Kneebar Attacks", videoUrl: "https://www.youtube.com/watch?v=uUwx477ZKjQ", description: "Kneebar from side control" },
      { slot: 3, title: "Gold BJJ – Side Control Submission Fundamentals", videoUrl: "https://www.youtube.com/watch?v=ywC2YT03t0U", description: "Side control submissions" },
    ],
  },
  {
    lessonNumber: 46,
    categoryName: "Knee Locks",
    techniqueName: "RCC Knee Lock Counters",
    videos: [
      { slot: 1, title: "SilverFoxBJJ – KNEE ON BELLY KNEEBAR ESCAPE", videoUrl: "https://www.youtube.com/watch?v=sPxLpLOtp_E", description: "Knee-on-belly kneebar escape" },
      { slot: 2, title: "BJJ Fanatics – Dean Lister Kneebar Escape That Still Works", videoUrl: "https://www.youtube.com/watch?v=N6BQqVdJiMs", description: "Kneebar escape" },
      { slot: 3, title: "Flow and Fight – Leg Lock Defense Fundamentals", videoUrl: "https://www.youtube.com/watch?v=oe1Vc29wpAY", description: "Leg lock defense" },
    ],
  },
  {
    lessonNumber: 47,
    categoryName: "Heel Hooks",
    techniqueName: "Inverted Heel Hook",
    videos: [
      { slot: 1, title: "The B-Team – False Reap to Inside Heel Hook by Chris Wojcik", videoUrl: "https://www.youtube.com/watch?v=Ey1ogivIC_s", description: "Technique match" },
      { slot: 2, title: "Atos Jiu-Jitsu HQ – Inside & Outside Heel Hook - Andre Galvao", videoUrl: "https://www.youtube.com/watch?v=2ASADVrhdzM", description: "Technique match" },
      { slot: 3, title: "New Concept BJJ – False Reap to Inside Heel Hook", videoUrl: "https://www.youtube.com/watch?v=vS51thy5nMM", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 48,
    categoryName: "Heel Hooks",
    techniqueName: "Inverted Heel Hook Counters",
    videos: [
      { slot: 1, title: "Bernardo Faria BJJ Fanatics – Dima Murovanni Reveals His Secret To Defending ANY Leg Lock", videoUrl: "https://www.youtube.com/watch?v=_shkJlq15Go&t=225s", description: "Saddle heel hook defense segment" },
      { slot: 2, title: "Energia Martial Arts – Heel hook defense", videoUrl: "https://www.youtube.com/watch?v=yZXgQmYe_-M", description: "Technique match" },
      { slot: 3, title: "Pica Pau Jiu Jitsu – Inside Heel Hook Defense and Escape", videoUrl: "https://www.youtube.com/watch?v=ufTGwJ4ZF74", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 49,
    categoryName: "Front Attack Defenses",
    techniqueName: "Single-hand Collar Grab Defense",
    videos: [
      { slot: 1, title: "Seabrook Martial Arts Academy – Gracie Jiu-Jitsu Defenses for One-Hand Collar Grabs", videoUrl: "https://www.youtube.com/watch?v=UYnpqYmyOI0", description: "Technique match" },
      { slot: 2, title: "Wayne Sniffen – Lapel Grab Defense", videoUrl: "https://www.youtube.com/watch?v=SeNaMm-Fq1w", description: "Technique match" },
      { slot: 3, title: "Old Guy Dojo – Someone Grabs Your Collar", videoUrl: "https://www.youtube.com/watch?v=wlnUHUZqlXY", description: "Collar grab defense" },
    ],
  },
  {
    lessonNumber: 50,
    categoryName: "Front Attack Defenses",
    techniqueName: "Front Choke Defense",
    videos: [
      { slot: 1, title: "Coach Britt - Las Vegas Combat Academy – Front Choke Defense", videoUrl: "https://www.youtube.com/watch?v=Lnt-kL_kmhs", description: "Technique match" },
      { slot: 2, title: "Full Circle Fighting System – Escaping a Two-Handed Choke", videoUrl: "https://www.youtube.com/watch?v=k7E7Ncqwgbk", description: "Technique match" },
      { slot: 3, title: "JeanJacquesMachado – Self-Defense: Defending The Two Handed Front Strangle Hold", videoUrl: "https://www.youtube.com/watch?v=Pogl2gE_gZg", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 51,
    categoryName: "Front Attack Defenses",
    techniqueName: "Bear Hug Defense",
    videos: [
      { slot: 1, title: "Crosley Gracie Jiu-Jitsu – Female Practitioners Drill A Front bear Hug Escape", videoUrl: "https://www.youtube.com/watch?v=_hL7asrQtS4", description: "Front bear hug drill" },
      { slot: 2, title: "Gracie Barra Aliso Viejo – Front Bear Hug Escape to Takedown & Submission", videoUrl: "https://www.youtube.com/watch?v=WLfImAo7Zzs", description: "Technique match" },
      { slot: 3, title: "Gracie Humaita Brownsville – Fundamental Jiujitsu - Self Defense - Front Bear Hug Over Arms", videoUrl: "https://www.youtube.com/watch?v=vXZ2L8z6EIU", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 52,
    categoryName: "Rear Attack Defenses",
    techniqueName: "Over Arm Bear Hug Defense",
    videos: [
      { slot: 1, title: "Montezuma Martial Arts Academy – Escaping a rear bear hug arms pinned", videoUrl: "https://www.youtube.com/watch?v=R2Jj1UjTMho", description: "Technique match" },
      { slot: 2, title: "Krav Maga Coach – Rear Bear Hug Defense: Don't Get Taken Down", videoUrl: "https://www.youtube.com/watch?v=1WkOAB0_iE0", description: "Technique match" },
      { slot: 3, title: "Bellingham BJJ – Rear Bear Hug Defense (Over the Arms)", videoUrl: "https://www.youtube.com/watch?v=VPnNswCGvJ8", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 53,
    categoryName: "Rear Attack Defenses",
    techniqueName: "Under Arm Bear Hug Defense",
    videos: [
      { slot: 1, title: "BJJ Fanatics – Defending The Bear Hug From Behind Under Grip by Eliot Marshall", videoUrl: "https://www.youtube.com/watch?v=hu_mzMYLcX0", description: "Technique match" },
      { slot: 2, title: "Pedro Sauer Jiu-Jitsu Association – BJJ Basics: Rear Bear Hug - Under the Arms", videoUrl: "https://www.youtube.com/watch?v=gDsae3nHskg", description: "Technique match" },
      { slot: 3, title: "Bellingham BJJ – Rear Bear Hug Defense (Under the Arms)", videoUrl: "https://www.youtube.com/watch?v=MB5IOlhp_mw", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 54,
    categoryName: "Weapon Defenses",
    techniqueName: "Long Range Club Defense",
    videos: [
      { slot: 1, title: "Coach Britt - Las Vegas Combat Academy – Defense against a stick", videoUrl: "https://www.youtube.com/watch?v=15OPZz692P4", description: "Technique match" },
      { slot: 2, title: "Coach Britt - Las Vegas Combat Academy – How to Defend Against a Stick Attack", videoUrl: "https://www.youtube.com/watch?v=7kpKKitgmEE", description: "Technique match" },
      { slot: 3, title: "Krav Maga Caveira – DEFENSE Against STICK", videoUrl: "https://www.youtube.com/watch?v=CwrNrsU0zaY", description: "Technique match" },
    ],
  },
  {
    lessonNumber: 55,
    categoryName: "Weapon Defenses",
    techniqueName: "Underhand Knife Defense",
    videos: [
      { slot: 1, title: "KMWKravMaga – Knife defense. Defense vs. upward stab", videoUrl: "https://www.youtube.com/watch?v=qSf0KivH8Uo", description: "Upward stab defense" },
      { slot: 2, title: "Grayson Greener BJJ – Helio Gracie Self Defense #62 Underhand Knife Stab Defense", videoUrl: "https://www.youtube.com/watch?v=iw_BltHk_1U", description: "Underhand stab defense" },
      { slot: 3, title: "Urban Combatives – One possible solution to the low stab", videoUrl: "https://www.youtube.com/watch?v=9E6ONjXiqJA", description: "Low stab defense" },
    ],
  },
  {
    lessonNumber: 56,
    categoryName: "Weapon Defenses",
    techniqueName: "Tucked Gun Defense",
    videos: [
      { slot: 1, title: "Krav Maga Worldwide – Gun Defense Principles", videoUrl: "https://www.youtube.com/watch?v=wlnUHUZqlXY", description: "Gun defense principles" },
      { slot: 2, title: "Urban Combatives – Defensive Tactics vs Firearm Threats", videoUrl: "https://www.youtube.com/watch?v=CwrNrsU0zaY", description: "Firearm defense" },
      { slot: 3, title: "Coach Britt - Las Vegas Combat Academy – Weapon Threat Awareness", videoUrl: "https://www.youtube.com/watch?v=7kpKKitgmEE", description: "Threat defense" },
    ],
  },
  {
    lessonNumber: 57,
    categoryName: "Clinch/Takedowns",
    techniqueName: "Single Leg Takedowns",
    videos: [
      { slot: 1, title: "Athletes Ocean – Single Leg Takedown Setup | NCAA CHAMP Parker Keckeisen", videoUrl: "https://www.youtube.com/watch?v=6px6W6HmEM8", description: "Technique match" },
      { slot: 2, title: "Merge Grappling – 5 Single Leg Takedown Setups for Jiu Jitsu", videoUrl: "https://www.youtube.com/watch?v=Di9RBDSZKhU", description: "Technique match" },
      { slot: 3, title: "Merge Grappling – 10 Single Leg Takedown Finishes", videoUrl: "https://www.youtube.com/watch?v=4am6E_Hm-Ew", description: "Technique match" },
    ],
  },
];

export interface InitialVideoLibrarySeed {
  programs: VideoProgram[];
  categories: VideoCategoryItem[];
  techniques: VideoTechniqueItem[];
  videos: VideoEntry[];
}

export function buildInitialVideoLibrarySeed(): InitialVideoLibrarySeed {
  const programs: VideoProgram[] = [
    {
      id: 'prog-fundamental-combatives',
      name: 'Fundamental Combatives',
      description: 'Core self-defense and positional foundations.',
      order: 1,
    },
    {
      id: 'prog-master-class-1',
      name: 'Master Class 1',
      description: 'Master Class Stripe 1 positional chains & defense.',
      order: 2,
    },
    {
      id: 'prog-master-class-2',
      name: 'Master Class 2',
      description: 'Master Class Stripe 2 intermediate counters & attacks.',
      order: 3,
    },
    {
      id: 'prog-master-class-3',
      name: 'Master Class 3',
      description: 'Master Class Stripe 3 advanced guards & leg locks.',
      order: 4,
    },
    {
      id: 'prog-master-class-4',
      name: 'Master Class 4',
      description: 'Master Class Stripe 4 tactical & master transitions.',
      order: 5,
    },
  ];

  const categories: VideoCategoryItem[] = [];
  const techniques: VideoTechniqueItem[] = [];
  const usedCatIds = new Set<string>();
  const usedTechIds = new Set<string>();

  const makeUniqueCatId = (progId: string, catName: string, idx: number) => {
    const base = slugifyId(`vcat-${progId.replace('prog-', '')}`, catName, idx);
    let candidate = base;
    let suffix = 2;
    while (usedCatIds.has(candidate)) {
      candidate = `${base.slice(0, 100)}-${suffix++}`;
    }
    usedCatIds.add(candidate);
    return candidate;
  };

  const makeUniqueTechId = (catId: string, techName: string, idx: number) => {
    const base = slugifyId(`vtech-${catId.replace('vcat-', '')}`, techName, idx);
    let candidate = base.slice(0, 118);
    let suffix = 2;
    while (usedTechIds.has(candidate)) {
      candidate = `${base.slice(0, 105)}-${suffix++}`;
    }
    usedTechIds.add(candidate);
    return candidate;
  };

  // Seed Fundamental Combatives categories & techniques
  FUNDAMENTALS_CATEGORY_ASSIGNMENTS.forEach((group, cIdx) => {
    const programId = 'prog-fundamental-combatives';
    const categoryId = makeUniqueCatId(programId, group.categoryName, cIdx + 1);
    categories.push({
      id: categoryId,
      programId,
      name: group.categoryName,
      order: cIdx + 1,
    });
    group.techniques.forEach((techTitle, tIdx) => {
      techniques.push({
        id: makeUniqueTechId(categoryId, techTitle, tIdx + 1),
        programId,
        categoryId,
        name: techTitle,
        order: tIdx + 1,
      });
    });
  });

  // Seed Master Class 1-4 from parenthetical categories in INITIAL_TECHNIQUES
  const masterMap: Array<{ level: string; programId: string }> = [
    { level: 'Master Class 1', programId: 'prog-master-class-1' },
    { level: 'Master Class 2', programId: 'prog-master-class-2' },
    { level: 'Master Class 3', programId: 'prog-master-class-3' },
    { level: 'Master Class 4', programId: 'prog-master-class-4' },
  ];

  for (const { level, programId } of masterMap) {
    const levelTechs = INITIAL_TECHNIQUES.filter((t) => t.curriculumLevel === level);
    const catLookup = new Map<string, string>();
    let catOrder = 1;
    let techOrder = 1;

    for (const tech of levelTechs) {
      const match = tech.title.match(/^(.*?)\s*-\s*\(([^)]+)\)$|^(.*?)\s*\(([^)]+)\)$/);
      let techName = tech.title;
      let catName: string = tech.category || 'General';
      if (match) {
        techName = (match[1] || match[3] || tech.title).trim();
        catName = (match[2] || match[4] || catName).trim();
      }
      if (!catLookup.has(catName)) {
        const categoryId = makeUniqueCatId(programId, catName, catOrder);
        catLookup.set(catName, categoryId);
        categories.push({
          id: categoryId,
          programId,
          name: catName,
          order: catOrder++,
        });
      }
      const categoryId = catLookup.get(catName)!;
      techniques.push({
        id: makeUniqueTechId(categoryId, techName, techOrder),
        programId,
        categoryId,
        name: techName,
        order: techOrder++,
      });
    }
  }

  const videos = buildSeedVideosForTechniques(techniques, categories);

  return { programs, categories, techniques, videos };
}
