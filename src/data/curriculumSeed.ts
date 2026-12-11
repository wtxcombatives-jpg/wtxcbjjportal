import {
  CurriculumCategory,
  CurriculumLesson,
  CurriculumProgram,
} from '../types';

function slugifyId(prefix: string, raw: string, fallbackIndex: number): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${prefix}-${slug || fallbackIndex}`;
}

const FUNDAMENTALS_LESSONS: Array<{
  lessonNumber: number;
  title: string;
  category: string;
}> = [
  { lessonNumber: 1, title: 'Lesson 1: Trap and Roll', category: 'Mount Escapes' },
  { lessonNumber: 2, title: 'Lesson 2: Americana', category: 'Mount Control / Submissions' },
  { lessonNumber: 3, title: 'Lesson 3: Positional Control (Mount)', category: 'Mount Control / Submissions' },
  { lessonNumber: 4, title: 'Lesson 4: Take the Back (Mount)', category: 'Mount Control / Submissions' },
  { lessonNumber: 5, title: 'Lesson 5: Rear Naked Choke', category: 'Back Control / Escapes' },
  { lessonNumber: 6, title: 'Lesson 6: Leg Hook Takedown', category: 'Standing' },
  { lessonNumber: 7, title: 'Lesson 7: Clinch (Aggressive Opponent)', category: 'Standing' },
  { lessonNumber: 8, title: 'Lesson 8: Punch Block (1-4)', category: 'Guard' },
  { lessonNumber: 9, title: 'Lesson 9: Armbar (Mount)', category: 'Mount Control / Submissions' },
  { lessonNumber: 10, title: 'Lesson 10: Triangle Choke', category: 'Guard' },
  { lessonNumber: 11, title: 'Lesson 11: Elevator Sweep', category: 'Guard' },
  { lessonNumber: 12, title: 'Lesson 12: Elbow Escape (Mount)', category: 'Mount Escapes' },
  { lessonNumber: 13, title: 'Lesson 13: Positional Control (Side Mount)', category: 'Side Control / Submissions' },
  { lessonNumber: 14, title: 'Lesson 14: Body Fold Takedown', category: 'Standing' },
  { lessonNumber: 15, title: 'Lesson 15: Clinch (Conservative Opponent)', category: 'Standing' },
  { lessonNumber: 16, title: 'Lesson 16: Headlock Counters', category: 'Side Control Escapes' },
  { lessonNumber: 17, title: 'Lesson 17: Double Leg Takedown', category: 'Standing' },
  { lessonNumber: 18, title: 'Lesson 18: Armbar (Guard)', category: 'Guard' },
  { lessonNumber: 19, title: 'Lesson 19: Double Ankle Sweep', category: 'Guard' },
  { lessonNumber: 20, title: 'Lesson 20: Guillotine Choke', category: 'Guard' },
  { lessonNumber: 21, title: 'Lesson 21: Shrimp Escape', category: 'Side Control Escapes' },
  { lessonNumber: 22, title: 'Lesson 22: Kimura Armlock', category: 'Side Control / Submissions' },
  { lessonNumber: 23, title: 'Lesson 23: Standing Headlock Defense', category: 'Standing' },
  { lessonNumber: 24, title: 'Lesson 24: Punch Block (5)', category: 'Guard' },
  { lessonNumber: 25, title: 'Lesson 25: Hook Sweep', category: 'Guard' },
  { lessonNumber: 26, title: 'Lesson 26: Rear Takedown', category: 'Standing' },
  { lessonNumber: 27, title: 'Lesson 27: Haymaker Punch Defense', category: 'Standing' },
  { lessonNumber: 28, title: 'Lesson 28: Take the Back (Guard)', category: 'Guard' },
  { lessonNumber: 29, title: 'Lesson 29: Guillotine Defense (Standing)', category: 'Standing' },
  { lessonNumber: 30, title: 'Lesson 30: Elbow Escape (Side Mount)', category: 'Side Control Escapes' },
  { lessonNumber: 31, title: 'Lesson 31: Standing Armbar', category: 'Standing' },
  { lessonNumber: 32, title: 'Lesson 32: Twisting Arm Control', category: 'Standing' },
  { lessonNumber: 33, title: 'Lesson 33: Double Underhook Pass', category: 'Guard' },
  { lessonNumber: 34, title: 'Lesson 34: Knee on Top', category: 'Standing' },
  { lessonNumber: 35, title: 'Lesson 35: Side Control Reversals', category: 'Side Control Escapes' },
  { lessonNumber: 36, title: 'Lesson 36: Guard Get-up (Open Guard)', category: 'Guard' },
];

const FUNDAMENTALS_CATEGORY_ORDER = [
  'Mount Escapes',
  'Mount Control / Submissions',
  'Side Control Escapes',
  'Side Control / Submissions',
  'Guard',
  'Back Control / Escapes',
  'Standing',
];

const MASTER_1_RAW: string[] = [
  'Standard Mount (Mount Controls)',
  'High Mount (Mount Controls)',
  'Surprise Rolls (Mount Escapes)',
  'Surprise Elbows (Mount Escapes)',
  'Americana Armlock (Mount Submission Counters)',
  'Straight Armlock (Mount Submission Counters)',
  'Twisting Arm Control (Mount Submission Counters)',
  'Neck-hug Sequence (Mount Submissions)',
  'Cross Choke Sequence (Mount Submissions)',
  'Control Flow (Side Mount Controls)',
  'Knee on Stomach (Side Mount Controls)',
  'Bump and Shoot (Side Mount Escapes)',
  'High-low Guard (Side Mount Escapes)',
  'Americana Armlock (Side Mount Submissions)',
  'Elbow Cup Armbar (Side Mount Submissions)',
  'Safe Hands (Side Mount Submission Counters)',
  'Posture Prevention (Guard Controls)',
  'Pass Prevention (Guard Controls)',
  'Knee Split Pass (Guard Passes)',
  'Standing Pass (Guard Passes)',
  'Triangle Choke Counters (Guard Submission Counters)',
  'Straight Armlock Counters (Guard Submission Counters)',
  'Kimura Counters (Guard Submission Counters)',
  'Wrist Control Sequence (Guard Submissions)',
  'Triple Threat (Guard Submissions)',
  'Scissor Sweep (Guard Sweeps)',
  'Cross Sweep (Guard Sweeps)',
  'Butterfly Guard (Sport Guards)',
  'Spider Guard (Sport Guards)',
  'Guard Recovery (Half Guard Bottom)',
  'Take the Back (Half Guard Bottom)',
  'Elevator Sweep (Half Guard Bottom)',
  'Tripod Pass (Half Guard Top)',
  'Sitting Pass (Half Guard Top)',
  'Three-Quarter Guard Pass (Half Guard Top)',
  'Crossover Control (Back Mount Controls)',
  'Triple Threat (Back Mount Controls)',
  'Choke Sequence (Back Mount Submissions)',
  'Double Threat (Back Mount Submissions)',
  'Early Escape (Back Mount Submission Counters)',
  'Frame Escape (Back Mount Submission Counters)',
  'Open Guard Setup (Straight Foot Locks)',
  'Primary Counter (Straight Foot Locks)',
  'Standard Toe Hold (Toe Hold Foot Locks)',
  'Primary Counter (Toe Hold Foot Locks)',
  'Reverse Drop (Knee Locks)',
  'Primary Counter (Knee Locks)',
  'Standard Heel Hook (Heel Hooks)',
  'Primary Counter (Heel Hooks)',
  'Sucker Punch Defense (Front Attack Defenses)',
  'Standing Headlock Defense (Front Attack Defenses)',
  'Standard Rear Choke Defense (Rear Attack Defenses)',
  'Pullback Rear Choke Defense (Rear Attack Defenses)',
  'Close Range Club Defense (Weapon Defenses)',
  'Overhand Knife Defense (Weapon Defenses)',
  'Front Gun Defense (Weapon Defenses)',
  'Over-under Clinch Control (Clinch/Takedowns)',
  'Pisão Front Kick (Clinch/Takedowns)',
  'Takedown Chain (Clinch/Takedowns)',
  'Double Leg Counter (Clinch/Takedowns)',
];

const MASTER_2_RAW: string[] = [
  'Low Mount Positioning (Mount Controls)',
  'Explosive Roll Counters (Mount Controls)',
  'Modified Mount Escapes (Mount Escapes)',
  'Hip Thrust Escape (Mount Escapes)',
  'Neck-hug Counters (Mount Submission Counters)',
  'Cross Choke Counters (Mount Submission Counters)',
  'High Mount Armlock (Mount Submissions)',
  'Arm Triangle (Mount Submissions)',
  'Shrimp Escape Prevention (Side Mount Controls)',
  'Mount Transitions (Side Mount Controls)',
  'Headlock Escapes 3 & 4 (Side Mount Escapes)',
  'Turtle Get-up (Side Mount Escapes)',
  'Split Series (Side Mount Submissions)',
  'Lapel Chokes (Side Mount Submissions)',
  'Knee on Stomach (Side Mount Submissions)',
  'Armlock Counters (SM Submission Counters)',
  'Lapel Choke Counters (SM Submission Counters)',
  'Hazel Counters (Guard Controls)',
  'Open Guard Connections (Guard Controls)',
  'Standing Knee Split (Guard Passes)',
  'Same Side Control (Guard Passes)',
  'Butterfly Guard (Guard Passes)',
  'Spider Guard (Guard Passes)',
  'Triangle Choke Counters (Guard Submissions Counters)',
  'Lapel Choke Counters (Guard Submission Counters)',
  'Omoplata (Guard Submissions)',
  'Triangle Mastery (Guard Submissions)',
  'Sit-up Sweep (Guard Sweeps)',
  'Overhead Sweep (Guard Sweeps)',
  'X-Guard (Sport Guards)',
  'Basic Sweep Chain (Half Guard Bottom)',
  'Butterfly Half Guard (Half Guard Bottom)',
  'Tripod Pass Extras (Half Guard Top)',
  'Reverse Half Guard Pass (Half Guard Top)',
  'Turtle Control (Back Mount Controls)',
  'Modified Back Mount (Back Mount Controls)',
  'Reverse Triangle (Back Mount Submissions)',
  'Clock Choke (Back Mount Submissions)',
  'Lapel Choke Counters (Back Mount Submission Counters)',
  'Turtle Escapes (Back Mount Submission Counters)',
  'Butterfly Guard Setup (Straight Foot Locks)',
  'Standing Counter (Straight Foot Locks)',
  'Diving Toe Hold (Toe Hold Foot Locks)',
  'Diving Toe Hold Counters (Toe Hold Foot Locks)',
  'Reverse Cross Chest (RCC) Knee Lock (Knee Locks)',
  'RCC Knee Lock Counters (Knee Locks)',
  'Inverted Heel Hook (Heel Hooks)',
  'Inverted Heel Hook Counters (Heel Hooks)',
  'Single-hand Collar Grab Defense (Front Attack Defenses)',
  'Front Choke Defense (Front Attack Defenses)',
  'Bear Hug Defense (Front Attack Defenses)',
  'Over Arm Bear Hug Defense (Rear Attack Defenses)',
  'Under Arm Bear Hug Defense (Rear Attack Defenses)',
  'Long Range Club Defense (Weapon Defenses)',
  'Underhand Knife Defense (Weapon Defenses)',
  'Tucked Gun Defense (Weapon Defenses)',
  'Single Leg Takedowns (Clinch/Takedowns)',
];

const MASTER_3_RAW: string[] = [
  'Modified Mount Control (Mount Controls)',
  'Hip Thrust Counters (Mount Controls)',
  'Back Door Escape (Mount Escapes)',
  'Shadow Counters (Mount Escapes)',
  'High Mount Armlock Counters (Mount Submission Counters)',
  'Arm Triangle Counters (Mount Submission Counters)',
  'Gi Choke Extras (Mount Submissions)',
  'Neck-Hug Extras (Mount Submissions)',
  'Split Control (Side Mount Controls)',
  'High-low Escape Counters (Side Mount Controls)',
  'Back Door Escape (Side Mount Escapes)',
  'Knee on Stomach Escapes (Side Mount Escapes)',
  'Outside Arm Attacks (Side Mount Submissions)',
  "D'Arce Chokes (Side Mount Submissions)",
  'Armlock Counters (Side Mount Submission Counters)',
  "D'Arce Choke Counters (Side Mount Submission Counters)",
  'Advanced Punch Block Series (Guard Controls)',
  'Arm Drags (Guard Controls)',
  'Over-Under Pass (Guard Passes)',
  'Leg Drags (Guard Passes)',
  'X-Guard Passes (Guard Passes)',
  'Guillotine Counters (Guard Submission Counters)',
  'Omoplata Counters (Guard Submission Counters)',
  'Arm Crush (Guard Submissions)',
  'Overhook Series (Guard Submissions)',
  'Omoplata Sweep (Guard Sweeps)',
  'Pendulum Sweep (Guard Sweeps)',
  'De La Riva Guard (Sport Guards)',
  'Deep Half Guard (Half Guard Bottom)',
  'Z-Half Guard (Half Guard Bottom)',
  'Deep Half Passes (Half Guard Top)',
  'Z-Half Passes (Half Guard Top)',
  'Double Weak Side (Back Mount Controls)',
  'Belly Down Back Mount (Back Mount Controls)',
  'No-gi Turtle Chokes (Back Mount Submissions)',
  'The Twister (Back Mount Submissions)',
  'Triple Threat Counters (Back Mount Submission Counters)',
  'Belly Down Escape (Back Mount Submission Counters)',
  'Ankle Hook Entry (Straight Foot Locks)',
  'Belly Down Counters (Straight Foot Locks)',
  'Quick Catches (Toe Hold Foot Locks)',
  'Quick Catch Counters (Toe Hold Foot Locks)',
  'Top Half Setups (Knee Locks)',
  'Top Half Counters (Knee Locks)',
  'Heel Hook Connections (Heel Hooks)',
  'Donkey Kick (Heel Hooks)',
  'One-handed Attack Defense (Front Attack Defenses)',
  'Two-handed Collar Grab Defense (Front Attack Defenses)',
  'Headlock Defense (Front Attack Defenses)',
  'Kick Defense (Front Attack Defenses)',
  'Guillotine Defense (Front Attack Defenses)',
  'Rear Grab Defense (Rear Attack Defenses)',
  'Rear Choke Defense (Rear Attack Defenses)',
  'Hostage Knife Defense (Weapon Defenses)',
  'Holstered Gun Defense (Weapon Defenses)',
  'Hostage Gun Defense (Weapon Defenses)',
  'Arm Drags (Clinch/Takedowns)',
  'Throwing Techniques (Clinch/Takedowns)',
  'Wall Takedowns (Clinch/Takedowns)',
  'Wall Takedown Counters (Clinch/Takedowns)',
];

const MASTER_4_RAW: string[] = [
  'Back Door Control (Mount Controls)',
  'Heel Drag Counters (Mount Controls)',
  'Forced Heel Drag (Mount Escapes)',
  'Pressure Prevention (Mount Escapes)',
  'Gi Choke Counters (Mount Submission Counters)',
  'Emergency Escapes (Mount Submission Counters)',
  'Lapel Choke Series (Mount Submissions)',
  'Triangle Choke (Mount Submissions)',
  'Back Door Control (Side Mount Controls)',
  'Ultimate Underhooks (Side Mount Controls)',
  'Cross Chest Counters (Side Mount Escapes)',
  'Top Shoulder Roll (Side Mount Escapes)',
  'Guillotine Mastery (Side Mount Submissions)',
  'Quick Step Armlocks (Side Mount Submissions)',
  'Crucifix Counters (Side Mount Submission Counters)',
  'Safe Hug (Side Mount Submission Counters)',
  'Quick Step Counters (Side Mount Submission Counters)',
  'Guard Get-up (Guard Controls)',
  'Smash Pass (Guard Passes)',
  'De La Riva Passes (Guard Passes)',
  'Three-Quarter Drop (Guard Passes)',
  'Pressure Pass (Guard Passes)',
  'Overhook Counters (Submission Counters)',
  'Arm Crush Counters (Submission Counters)',
  'Loop Choke (Guard Submissions)',
  'Guillotine Mastery (Guard Submissions)',
  'Ankle Pick Sweep (Guard Sweeps)',
  'Shin Sweep (Guard Sweeps)',
  'Sit-up Guard (Sport Guards)',
  'Waiter Sweep (Half Guard Bottom)',
  'Sitting Pass Counters (Half Guard Bottom)',
  'Sneaky Passes (Half Guard Top)',
  'Guillotine Mastery (Half Guard Top)',
  'Sneaky Back Takes (Back Mount Controls)',
  'The Crucifix (Back Mount Controls)',
  'Exit Chokes (Back Mount Submissions)',
  'Turtle Choke Counters (Back Mount Submission Counters)',
  'Emergency Escapes (Back Mount Submission Counters)',
  'Leg Knot (Straight Foot Locks)',
  'Leg Knot Counters (Straight Foot Locks)',
  'Estima Lock (Toe Hold Foot Locks)',
  'Estima Lock Counters (Toe Hold Foot Locks)',
  'Inverted Knee Lock (Knee Locks)',
  'Inverted Knee Lock Counters (Knee Locks)',
  '411 Attacks (Heel Hooks)',
  '411 Counters (Heel Hooks)',
  'Striking Techniques (Front Attack Defenses)',
  'Intimidation Approach (Front Attack Defenses)',
  'Wrist Releases (Front Attack Defenses)',
  'Handcuffing Techniques (Front Attack Defenses)',
  'Tactical Intervention (Front Attack Defenses)',
  'Dynamic Knife Defense (Weapon Defenses)',
  'Escort Gun Defense (Weapon Defenses)',
  'Dynamic Gun Defense (Weapon Defenses)',
  'Active Shooter Defense (Weapon Defenses)',
  'Rear Takedowns (Clinch/Takedowns)',
  'Front Headlock (Clinch/Takedowns)',
  'Throwing Techniques (Clinch/Takedowns)',
  'Takedown Reversals (Clinch/Takedowns)',
  'Guillotine Mastery (Clinch/Takedowns)',
];

function extractParentheticalCategory(rawTitle: string): string {
  const match = rawTitle.match(/\(([^)]+)\)\s*$/);
  return match ? match[1].trim() : 'General';
}

function buildMasterClassProgram(
  id: string,
  name: string,
  mcNumber: number,
  order: number,
  rawList: string[]
): CurriculumProgram {
  const categoryMap = new Map<string, CurriculumCategory>();
  const categories: CurriculumCategory[] = [];

  rawList.forEach((rawTitle, idx) => {
    const lessonNum = idx + 1;
    const catName = extractParentheticalCategory(rawTitle);
    let cat = categoryMap.get(catName);
    if (!cat) {
      cat = {
        id: slugifyId(`ccat-mc${mcNumber}`, catName, categories.length + 1),
        name: catName,
        order: categories.length + 1,
        lessons: [],
      };
      categoryMap.set(catName, cat);
      categories.push(cat);
    }

    const lesson: CurriculumLesson = {
      id: `m${mcNumber}-${lessonNum}`,
      title: `MC ${mcNumber}: Lesson ${lessonNum}: ${rawTitle}`,
      order: lessonNum,
      description: `${name} curriculum lesson #${lessonNum} in ${catName}.`,
      videoDuration: '5:30',
      keyDetails: [
        'Isolate target control point and establish heavy base',
        'Follow opponent reaction with chained counter-transitions',
        'Execute finish cleanly with controlled leverage',
      ],
    };
    cat.lessons.push(lesson);
  });

  return {
    id,
    name,
    beltLevel: 'Blue',
    description: `Master Class Stripe ${mcNumber} curriculum.`,
    order,
    categories,
  };
}

export function buildInitialCurriculumPrograms(): CurriculumProgram[] {
  const fundamentalsCategories: CurriculumCategory[] = FUNDAMENTALS_CATEGORY_ORDER.map(
    (catName, cIdx) => {
      const catLessons: CurriculumLesson[] = FUNDAMENTALS_LESSONS.filter(
        (item) => item.category === catName
      ).map((item) => ({
        id: `fund-${item.lessonNumber}`,
        title: item.title,
        order: item.lessonNumber,
        description: `Official WTX Combatives Fundamental Combatives curriculum lesson #${item.lessonNumber}. Focuses on core leverage, posture, and self-defense mechanics.`,
        videoDuration: '4:30',
        keyDetails: [
          'Maintain strong posture and base at all times',
          'Control opponent wrists, elbows, or collar before initiating movement',
          'Execute leverage mechanics smoothly with correct hip engagement',
        ],
      }));

      return {
        id: slugifyId('ccat-fund', catName, cIdx + 1),
        name: catName,
        order: cIdx + 1,
        lessons: catLessons,
      };
    }
  );

  return [
    {
      id: 'curriculum-fundamentals',
      name: 'Fundamental Combatives',
      beltLevel: 'White',
      description: 'Core self-defense and positional foundations (Lessons 1–36).',
      order: 1,
      categories: fundamentalsCategories,
    },
    buildMasterClassProgram('curriculum-master-1', 'Master Class 1', 1, 2, MASTER_1_RAW),
    buildMasterClassProgram('curriculum-master-2', 'Master Class 2', 2, 3, MASTER_2_RAW),
    buildMasterClassProgram('curriculum-master-3', 'Master Class 3', 3, 4, MASTER_3_RAW),
    buildMasterClassProgram('curriculum-master-4', 'Master Class 4', 4, 5, MASTER_4_RAW),
  ];
}

export function mergeCurriculumProgramsWithDefaults(
  savedDocs: CurriculumProgram[]
): CurriculumProgram[] {
  const defaults = buildInitialCurriculumPrograms();
  if (!savedDocs || savedDocs.length === 0) return defaults;

  const byId = new Map<string, CurriculumProgram>();
  for (const def of defaults) {
    byId.set(def.id, def);
  }
  for (const doc of savedDocs) {
    byId.set(doc.id, doc);
  }

  return Array.from(byId.values()).sort((a, b) => a.order - b.order);
}

export function stripLessonPrefixForSearch(title: string): string {
  return title
    .replace(/^MC\s*\d+\s*:\s*Lesson\s*\d+\s*:\s*/i, '')
    .replace(/^Lesson\s*\d+\s*:\s*/i, '')
    .trim()
    .toLowerCase();
}
