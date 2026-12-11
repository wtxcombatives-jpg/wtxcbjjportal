import { UserProfile, Technique, ClassSession, BeltRequirementItem, TrainingLog, Announcement, WaiverDocument, WaiverSignatureRecord, CurriculumLevel, TechniqueCategory, StripeTransaction, MembershipTierConfig, GearItem } from '../types';

export const MOCK_USERS: UserProfile[] = [
  {
    id: 'user-1',
    name: 'Alex Mercer',
    email: 'alex.mercer@wtxcbjj.com',
    role: 'member',
    membershipType: 'Adult (enforcer) Month-to-Month',
    belt: 'Blue',
    stripes: 2,
    academy: 'WTX Combatives HQ',
    attendanceCount: 142,
    joinedDate: 'Jan 2024',
    avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: true,
    status: 'active',
    permissions: {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    },
  },
  {
    id: 'user-2',
    name: 'Coach Jerimie Fry',
    email: 'wtxcombatives@gmail.com',
    role: 'admin',
    membershipType: 'Administrator',
    belt: 'Black',
    stripes: 4,
    academy: 'WTX Combatives HQ',
    attendanceCount: 2450,
    joinedDate: 'Mar 2012',
    avatarUrl: 'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: true,
    status: 'active',
    permissions: {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    },
  },
  {
    id: 'user-3',
    name: 'Sarah Jenkins',
    email: 'sarah@wtxcbjj.com',
    role: 'coach',
    membershipType: 'Coach',
    belt: 'Brown',
    stripes: 1,
    academy: 'WTX Combatives HQ',
    attendanceCount: 890,
    joinedDate: 'Sep 2017',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: true,
    status: 'active',
    permissions: {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    },
  },
  {
    id: 'user-4',
    name: 'Jordan Miller',
    email: 'jordan@example.com',
    role: 'member',
    membershipType: 'Responder / Military service member',
    belt: 'White',
    stripes: 0,
    academy: 'WTX Combatives HQ',
    attendanceCount: 12,
    joinedDate: 'Oct 2026',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: true,
    status: 'active',
    permissions: {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    },
  },
  {
    id: 'user-5',
    name: 'Taylor Swift',
    email: 'taylor@example.com',
    role: 'member',
    membershipType: 'Trial Member',
    belt: 'White',
    stripes: 0,
    academy: 'WTX Combatives HQ',
    attendanceCount: 2,
    joinedDate: 'Nov 2026',
    avatarUrl: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: false,
    status: 'pending_approval',
    permissions: {
      videoLibrary: true,
      aiCoach: false,
      scheduleBooking: true,
      trainingJournal: false,
      digitalWaivers: true,
    },
  },
  {
    id: 'user-6',
    name: 'Chris Pratt',
    email: 'chris@example.com',
    role: 'member',
    membershipType: 'Trial Member',
    belt: 'White',
    stripes: 0,
    academy: 'WTX Combatives HQ',
    attendanceCount: 1,
    joinedDate: 'Nov 2026',
    avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=150',
    hasSignedWaiver: false,
    status: 'pending_approval',
    permissions: {
      videoLibrary: false,
      aiCoach: false,
      scheduleBooking: true,
      trainingJournal: false,
      digitalWaivers: true,
    },
  },
];

export const INITIAL_STRIPE_TRANSACTIONS: StripeTransaction[] = [
  { id: 'txn-1', type: 'Membership', amount: 150.00, customerName: 'Alex Mercer', date: '2026-11-01', status: 'Succeeded' },
  { id: 'txn-2', type: 'Membership', amount: 125.00, customerName: 'Jordan Miller', date: '2026-11-03', status: 'Succeeded' },
  { id: 'txn-3', type: 'Gear Sale', amount: 135.00, customerName: 'Alex Mercer', date: '2026-11-10', status: 'Succeeded' }, // WTX Kimono GI
  { id: 'txn-4', type: 'Gear Sale', amount: 45.00, customerName: 'Jordan Miller', date: '2026-11-15', status: 'Succeeded' }, // Rashguard
  { id: 'txn-5', type: 'Day Pass', amount: 25.00, customerName: 'Visiting Black Belt', date: '2026-11-20', status: 'Succeeded' },
];

const inferCategory = (title: string): TechniqueCategory => {
  const t = title.toLowerCase();
  if (t.includes('choke') || t.includes('armbar') || t.includes('lock') || t.includes('submission') || t.includes('chokes')) return 'Submissions';
  if (t.includes('pass') || t.includes('passing')) return 'Guard Passes';
  if (t.includes('sweep') || t.includes('sweeps')) return 'Sweeps';
  if (t.includes('takedown') || t.includes('clinch') || t.includes('throw') || t.includes('leg hook') || t.includes('body fold')) return 'Takedowns';
  if (t.includes('escape') || t.includes('defense') || t.includes('get-up')) return 'Escapes';
  if (t.includes('control') || t.includes('mount') || t.includes('guard')) return 'Controls';
  return 'Defense';
};

const FUNDAMENTALS_LIST = [
  "Trap and Roll", "Americana", "Positional Control (Mount)", "Take the Back (Mount)", "Rear Naked Choke",
  "Leg Hook Takedown", "Clinch (Aggressive Opponent)", "Punch Block (1-4)", "Armbar (Mount)", "Triangle Choke",
  "Elevator Sweep", "Elbow Escape (Mount)", "Positional Control (Side Mount)", "Body Fold Takedown", "Clinch (Conservative Opponent)",
  "Headlock Counters", "Double Leg Takedown", "Armbar (Guard)", "Double Ankle Sweep", "Guillotine Choke",
  "Shrimp Escape", "Kimura Armlock", "Standing Headlock Defense", "Punch Block (5)", "Hook Sweep",
  "Rear Takedown", "Haymaker Punch Defense", "Take the Back (Guard)", "Guillotine Defense (Standing)", "Elbow Escape (Side Mount)",
  "Standing Armbar", "Twisting Arm Control", "Double Underhook Pass", "Knee on Top", "Side Control Reversals", "Guard Get-up (Open Guard)"
];

const MASTER_1_LIST = [
  "Standard Mount (Mount Controls)", "High Mount (Mount Controls)", "Surprise Rolls (Mount Escapes)", "Surprise Elbows (Mount Escapes)",
  "Americana Armlock (Mount Submission Counters)", "Straight Armlock (Mount Submission Counters)", "Twisting Arm Control (Mount Submission Counters)",
  "Neck-hug Sequence (Mount Submissions)", "Cross Choke Sequence (Mount Submissions)", "Control Flow (Side Mount Controls)",
  "Knee on Stomach (Side Mount Controls)", "Bump and Shoot (Side Mount Escapes)", "High-low Guard (Side Mount Escapes)",
  "Americana Armlock (Side Mount Submissions)", "Elbow Cup Armbar (Side Mount Submissions)", "Safe Hands (Side Mount Submission Counters)",
  "Posture Prevention (Guard Controls)", "Pass Prevention (Guard Controls)", "Knee Split Pass (Guard Passes)", "Standing Pass (Guard Passes)",
  "Triangle Choke Counters (Guard Submission Counters)", "Straight Armlock Counters (Guard Submission Counters)", "Kimura Counters (Guard Submission Counters)",
  "Wrist Control Sequence (Guard Submissions)", "Triple Threat (Guard Submissions)", "Scissor Sweep (Guard Sweeps)", "Cross Sweep (Guard Sweeps)",
  "Butterfly Guard (Sport Guards)", "Spider Guard (Sport Guards)", "Guard Recovery (Half Guard Bottom)", "Take the Back (Half Guard Bottom)",
  "Elevator Sweep (Half Guard Bottom)", "Tripod Pass (Half Guard Top)", "Sitting Pass (Half Guard Top)", "Three-Quarter Guard Pass (Half Guard Top)",
  "Crossover Control (Back Mount Controls)", "Triple Threat (Back Mount Controls)", "Choke Sequence (Back Mount Submissions)",
  "Double Threat (Back Mount Submissions)", "Early Escape (Back Mount Submission Counters)", "Frame Escape (Back Mount Submission Counters)",
  "Open Guard Setup (Straight Foot Locks)", "Primary Counter (Straight Foot Locks)", "Standard Toe Hold (Toe Hold Foot Locks)",
  "Primary Counter (Toe Hold Foot Locks)", "Reverse Drop (Knee Locks)", "Primary Counter (Knee Locks)", "Standard Heel Hook (Heel Hooks)",
  "Primary Counter (Heel Hooks)", "Sucker Punch Defense (Front Attack Defenses)", "Standing Headlock Defense (Front Attack Defenses)",
  "Standard Rear Choke Defense (Rear Attack Defenses)", "Pullback Rear Choke Defense (Rear Attack Defenses)", "Close Range Club Defense (Weapon Defenses)",
  "Overhand Knife Defense (Weapon Defenses)", "Front Gun Defense (Weapon Defenses)", "Over-under Clinch Control (Clinch/Takedowns)",
  "Pisão Front Kick (Clinch/Takedowns)", "Takedown Chain (Clinch/Takedowns)", "Double Leg Counter (Clinch/Takedowns)"
];

const MASTER_2_LIST = [
  "Low Mount Positioning (Mount Controls)", "Explosive Roll Counters (Mount Controls)", "Modified Mount Escapes (Mount Escapes)",
  "Hip Thrust Escape (Mount Escapes)", "Neck-hug Counters (Mount Submission Counters)", "Cross Choke Counters (Mount Submission Counters)",
  "High Mount Armlock (Mount Submissions)", "Arm Triangle (Mount Submissions)", "Shrimp Escape Prevention (Side Mount Controls)",
  "Mount Transitions (Side Mount Controls)", "Headlock Escapes 3 & 4 (Side Mount Escapes)", "Turtle Get-up (Side Mount Escapes)",
  "Split Series (Side Mount Submissions)", "Lapel Chokes (Side Mount Submissions)", "Knee on Stomach (Side Mount Submissions)",
  "Armlock Counters (SM Submission Counters)", "Lapel Choke Counters (SM Submission Counters)", "Hazel Counters (Guard Controls)",
  "Open Guard Connections (Guard Controls)", "Standing Knee Split (Guard Passes)", "Same Side Control (Guard Passes)",
  "Butterfly Guard (Guard Passes)", "Spider Guard (Guard Passes)", "Triangle Choke Counters (Guard Submissions Counters)",
  "Lapel Choke Counters (Guard Submission Counters)", "Omoplata (Guard Submissions)", "Triangle Mastery (Guard Submissions)",
  "Sit-up Sweep (Guard Sweeps)", "Overhead Sweep (Guard Sweeps)", "X-Guard (Sport Guards)", "Basic Sweep Chain (Half Guard Bottom)",
  "Butterfly Half Guard (Half Guard Bottom)", "Tripod Pass Extras (Half Guard Top)", "Reverse Half Guard Pass (Half Guard Top)",
  "Turtle Control (Back Mount Controls)", "Modified Back Mount (Back Mount Controls)", "Reverse Triangle (Back Mount Submissions)",
  "Clock Choke (Back Mount Submissions)", "Lapel Choke Counters (Back Mount Submission Counters)", "Turtle Escapes (Back Mount Submission Counters)",
  "Butterfly Guard Setup (Straight Foot Locks)", "Standing Counter (Straight Foot Locks)", "Diving Toe Hold (Toe Hold Foot Locks)",
  "Diving Toe Hold Counters (Toe Hold Foot Locks)", "Reverse Cross Chest (RCC) Knee Lock (Knee Locks)", "RCC Knee Lock Counters (Knee Locks)",
  "Inverted Heel Hook (Heel Hooks)", "Inverted Heel Hook Counters (Heel Hooks)", "Single-hand Collar Grab Defense (Front Attack Defenses)",
  "Front Choke Defense (Front Attack Defenses)", "Bear Hug Defense (Front Attack Defenses)", "Over Arm Bear Hug Defense (Rear Attack Defenses)",
  "Under Arm Bear Hug Defense (Rear Attack Defenses)", "Long Range Club Defense (Weapon Defenses)", "Underhand Knife Defense (Weapon Defenses)",
  "Tucked Gun Defense (Weapon Defenses)", "Single Leg Takedowns (Clinch/Takedowns)"
];

const MASTER_3_LIST = [
  "Modified Mount Control (Mount Controls)", "Hip Thrust Counters (Mount Controls)", "Back Door Escape (Mount Escapes)",
  "Shadow Counters (Mount Escapes)", "High Mount Armlock Counters (Mount Submission Counters)", "Arm Triangle Counters (Mount Submission Counters)",
  "Gi Choke Extras (Mount Submissions)", "Neck-Hug Extras (Mount Submissions)", "Split Control (Side Mount Controls)",
  "High-low Escape Counters (Side Mount Controls)", "Back Door Escape (Side Mount Escapes)", "Knee on Stomach Escapes (Side Mount Escapes)",
  "Outside Arm Attacks (Side Mount Submissions)", "D'Arce Chokes (Side Mount Submissions)", "Armlock Counters (Side Mount Submission Counters)",
  "D'Arce Choke Counters (Side Mount Submission Counters)", "Advanced Punch Block Series (Guard Controls)", "Arm Drags (Guard Controls)",
  "Over-Under Pass (Guard Passes)", "Leg Drags (Guard Passes)", "X-Guard Passes (Guard Passes)", "Guillotine Counters (Guard Submission Counters)",
  "Omoplata Counters (Guard Submission Counters)", "Arm Crush (Guard Submissions)", "Overhook Series (Guard Submissions)",
  "Omoplata Sweep (Guard Sweeps)", "Pendulum Sweep (Guard Sweeps)", "De La Riva Guard (Sport Guards)", "Deep Half Guard (Half Guard Bottom)",
  "Z-Half Guard (Half Guard Bottom)", "Deep Half Passes (Half Guard Top)", "Z-Half Passes (Half Guard Top)", "Double Weak Side (Back Mount Controls)",
  "Belly Down Back Mount (Back Mount Controls)", "No-gi Turtle Chokes (Back Mount Submissions)", "The Twister (Back Mount Submissions)",
  "Triple Threat Counters (Back Mount Submission Counters)", "Belly Down Escape (Back Mount Submission Counters)", "Ankle Hook Entry (Straight Foot Locks)",
  "Belly Down Counters (Straight Foot Locks)", "Quick Catches (Toe Hold Foot Locks)", "Quick Catch Counters (Toe Hold Foot Locks)",
  "Top Half Setups (Knee Locks)", "Top Half Counters (Knee Locks)", "Heel Hook Connections (Heel Hooks)", "Donkey Kick (Heel Hooks)",
  "One-handed Attack Defense (Front Attack Defenses)", "Two-handed Collar Grab Defense (Front Attack Defenses)", "Headlock Defense (Front Attack Defenses)",
  "Kick Defense (Front Attack Defenses)", "Guillotine Defense (Front Attack Defenses)", "Rear Grab Defense (Rear Attack Defenses)",
  "Rear Choke Defense (Rear Attack Defenses)", "Hostage Knife Defense (Weapon Defenses)", "Holstered Gun Defense (Weapon Defenses)",
  "Hostage Gun Defense (Weapon Defenses)", "Arm Drags (Clinch/Takedowns)", "Throwing Techniques (Clinch/Takedowns)",
  "Wall Takedowns (Clinch/Takedowns)", "Wall Takedown Counters (Clinch/Takedowns)"
];

const MASTER_4_LIST = [
  "Back Door Control (Mount Controls)", "Heel Drag Counters (Mount Controls)", "Forced Heel Drag (Mount Escapes)",
  "Pressure Prevention (Mount Escapes)", "Gi Choke Counters (Mount Submission Counters)", "Emergency Escapes (Mount Submission Counters)",
  "Lapel Choke Series (Mount Submissions)", "Triangle Choke (Mount Submissions)", "Back Door Control (Side Mount Controls)",
  "Ultimate Underhooks (Side Mount Controls)", "Cross Chest Counters (Side Mount Escapes)", "Top Shoulder Roll (Side Mount Escapes)",
  "Guillotine Mastery (Side Mount Submissions)", "Quick Step Armlocks (Side Mount Submissions)", "Crucifix Counters (Side Mount Submission Counters)",
  "Safe Hug (Side Mount Submission Counters)", "Quick Step Counters (Side Mount Submission Counters)", "Guard Get-up (Guard Controls)",
  "Smash Pass (Guard Passes)", "De La Riva Passes (Guard Passes)", "Three-Quarter Drop (Guard Passes)", "Pressure Pass (Guard Passes)",
  "Overhook Counters (Submission Counters)", "Arm Crush Counters (Submission Counters)", "Loop Choke (Guard Submissions)",
  "Guillotine Mastery (Guard Submissions)", "Ankle Pick Sweep (Guard Sweeps)", "Shin Sweep (Guard Sweeps)", "Sit-up Guard (Sport Guards)",
  "Waiter Sweep (Half Guard Bottom)", "Sitting Pass Counters (Half Guard Bottom)", "Sneaky Passes (Half Guard Top)", "Guillotine Mastery (Half Guard Top)",
  "Sneaky Back Takes (Back Mount Controls)", "The Crucifix (Back Mount Controls)", "Exit Chokes (Back Mount Submissions)",
  "Turtle Choke Counters (Back Mount Submission Counters)", "Emergency Escapes (Back Mount Submission Counters)", "Leg Knot (Straight Foot Locks)",
  "Leg Knot Counters (Straight Foot Locks)", "Estima Lock (Toe Hold Foot Locks)", "Estima Lock Counters (Toe Hold Foot Locks)",
  "Inverted Knee Lock (Knee Locks)", "Inverted Knee Lock Counters (Knee Locks)", "411 Attacks (Heel Hooks)", "411 Counters (Heel Hooks)",
  "Striking Techniques (Front Attack Defenses)", "Intimidation Approach (Front Attack Defenses)", "Wrist Releases (Front Attack Defenses)",
  "Handcuffing Techniques (Front Attack Defenses)", "Tactical Intervention (Front Attack Defenses)", "Dynamic Knife Defense (Weapon Defenses)",
  "Escort Gun Defense (Weapon Defenses)", "Dynamic Gun Defense (Weapon Defenses)", "Active Shooter Defense (Weapon Defenses)",
  "Rear Takedowns (Clinch/Takedowns)", "Front Headlock (Clinch/Takedowns)", "Throwing Techniques (Clinch/Takedowns)",
  "Takedown Reversals (Clinch/Takedowns)", "Guillotine Mastery (Clinch/Takedowns)"
];

export const INITIAL_TECHNIQUES: Technique[] = [
  ...FUNDAMENTALS_LIST.map((title, idx) => ({
    id: `fund-${idx + 1}`,
    title,
    category: inferCategory(title),
    beltLevel: 'White' as const,
    curriculumLevel: 'Fundamentals' as CurriculumLevel,
    description: `Official WTX Combatives Fundamental Combatives curriculum technique #${idx + 1}. Focuses on core leverage, posture, and self-defense mechanics.`,
    keyDetails: [
      'Maintain strong posture and base at all times',
      'Control opponent wrists, elbows, or collar before initiating movement',
      'Execute leverage mechanics smoothly with correct hip engagement'
    ],
    videoDuration: '4:30',
    isBookmarked: idx < 3,
  })),
  ...MASTER_1_LIST.map((title, idx) => ({
    id: `m1-${idx + 1}`,
    title,
    category: inferCategory(title),
    beltLevel: 'Blue' as const,
    curriculumLevel: 'Master Class 1' as CurriculumLevel,
    description: `Master Class Stripe 1 curriculum technique #${idx + 1}. Advanced positional control and submission sequences.`,
    keyDetails: [
      'Isolate target joint or control point with precision grip',
      'Apply heavy body weight distribution across opponent center of gravity',
      'Transition fluidly when opponent attempts counter-defenses'
    ],
    videoDuration: '5:15',
    isBookmarked: false,
  })),
  ...MASTER_2_LIST.map((title, idx) => ({
    id: `m2-${idx + 1}`,
    title,
    category: inferCategory(title),
    beltLevel: 'Blue' as const,
    curriculumLevel: 'Master Class 2' as CurriculumLevel,
    description: `Master Class Stripe 2 curriculum technique #${idx + 1}. Intermediate chains and counter-offense.`,
    keyDetails: [
      'Recognize opponent defensive frames and react immediately',
      'Use explosive hip movement and leverage to break posture',
      'Secure dominant grips prior to submission application'
    ],
    videoDuration: '5:45',
    isBookmarked: false,
  })),
  ...MASTER_3_LIST.map((title, idx) => ({
    id: `m3-${idx + 1}`,
    title,
    category: inferCategory(title),
    beltLevel: 'Blue' as const,
    curriculumLevel: 'Master Class 3' as CurriculumLevel,
    description: `Master Class Stripe 3 curriculum technique #${idx + 1}. Advanced guards, leg locks, and wall/clinch mastery.`,
    keyDetails: [
      'Maintain tight connection during transitions',
      'Protect your own centerline while breaking opponent alignment',
      'Finish with maximum mechanical advantage'
    ],
    videoDuration: '6:10',
    isBookmarked: false,
  })),
  ...MASTER_4_LIST.map((title, idx) => ({
    id: `m4-${idx + 1}`,
    title,
    category: inferCategory(title),
    beltLevel: 'Blue' as const,
    curriculumLevel: 'Master Class 4' as CurriculumLevel,
    description: `Master Class Stripe 4 curriculum technique #${idx + 1}. Elite master class curriculum and tactical intervention.`,
    keyDetails: [
      'Flawless execution under live sparring pressure',
      'Seamless multi-step chaining of takedowns, passes, and submissions',
      'Complete mastery of defensive and offensive transitions'
    ],
    videoDuration: '6:50',
    isBookmarked: false,
  })),
];

export const INITIAL_CLASSES: ClassSession[] = [];

export const INITIAL_REQUIREMENTS: BeltRequirementItem[] = [
  // White Belt -> Blue Belt Path (Stripes 1 - 4 & Belt Exam)
  { id: 'req-w1-1', belt: 'White', stripe: '1', requirement: '20 Recorded training sessions since start date', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-w1-2', belt: 'White', stripe: '1', requirement: 'Trap & roll escape (upa) and elbow-knee escape from mount', category: 'Technique', completed: true },
  { id: 'req-w1-3', belt: 'White', stripe: '1', requirement: 'Fundamentals posture, framing and base defense in closed guard', category: 'Technique', completed: true },
  { id: 'req-w2-1', belt: 'White', stripe: '2', requirement: '20 Training sessions after Stripe 1 evaluation', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-w2-2', belt: 'White', stripe: '2', requirement: 'Scissor sweep, flower sweep, and hip bump sweep from closed guard', category: 'Technique', completed: true },
  { id: 'req-w2-3', belt: 'White', stripe: '2', requirement: 'Cross collar choke, straight armlock, and triangle setup from guard', category: 'Technique', completed: false },
  { id: 'req-w3-1', belt: 'White', stripe: '3', requirement: '20 Training sessions after Stripe 2 evaluation', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-w3-2', belt: 'White', stripe: '3', requirement: 'Side control frame recovery, underhook turn-in, and guard replacement', category: 'Technique', completed: false },
  { id: 'req-w3-3', belt: 'White', stripe: '3', requirement: 'Double underhook stack pass and toreando open guard passes', category: 'Technique', completed: false },
  { id: 'req-w4-1', belt: 'White', stripe: '4', requirement: '20 Training sessions after Stripe 3 evaluation', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-w4-2', belt: 'White', stripe: '4', requirement: 'Back control escapes: two-on-one hand fight, scoop escape, bridge over hook', category: 'Technique', completed: false },
  { id: 'req-w4-3', belt: 'White', stripe: '4', requirement: 'Standup base: collar & sleeve tie, sprawl against double leg, osoto gari', category: 'Technique', completed: false },
  { id: 'req-wb-1', belt: 'White', stripe: 'Belt Promotion', requirement: 'Blue Belt Evaluation: 10-minute continuous sparring session with upper belts', category: 'Sparring', completed: false },
  { id: 'req-wb-2', belt: 'White', stripe: 'Belt Promotion', requirement: 'Demonstrate fundamental combatives curriculum flow review', category: 'Technique', completed: false },

  // Blue Belt -> Purple Belt Path
  { id: 'req-b1-1', belt: 'Blue', stripe: '1', requirement: '20 Recorded training sessions since Blue Belt promotion', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-b1-2', belt: 'Blue', stripe: '1', requirement: 'Half guard retention, knee shield recovery, and dog-fight underhook sweep', category: 'Technique', completed: true },
  { id: 'req-b2-1', belt: 'Blue', stripe: '2', requirement: '20 Recorded sessions after Blue Stripe 1', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-b2-2', belt: 'Blue', stripe: '2', requirement: 'Pressure passing suite: over-under pass, folding pass, and knee slice pass', category: 'Technique', completed: false },
  { id: 'req-b3-1', belt: 'Blue', stripe: '3', requirement: '20 Recorded sessions after Blue Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-b3-2', belt: 'Blue', stripe: '3', requirement: 'High-level submission combination chains: Kimura to Guillotine to Triangle', category: 'Technique', completed: false },
  { id: 'req-b4-1', belt: 'Blue', stripe: '4', requirement: '20 Recorded sessions after Blue Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-b4-2', belt: 'Blue', stripe: '4', requirement: 'Straight ankle lock defense, boot defense, and turning escape mechanics', category: 'Technique', completed: false },
  { id: 'req-bp-1', belt: 'Blue', stripe: 'Belt Promotion', requirement: 'Purple Belt Grading: 15-minute continuous shark-tank sparring with fresh partners', category: 'Sparring', completed: false },

  // Purple Belt -> Brown Belt Path
  { id: 'req-p1-1', belt: 'Purple', stripe: '1', requirement: '20 Recorded training sessions since Purple Belt promotion', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-p1-2', belt: 'Purple', stripe: '1', requirement: 'Open guard mastery: De La Riva, Reverse De La Riva, and Spider-Collar control', category: 'Technique', completed: true },
  { id: 'req-p2-1', belt: 'Purple', stripe: '2', requirement: '20 Recorded sessions after Purple Stripe 1', category: 'Attendance', targetClasses: 20, completed: true },
  { id: 'req-p2-2', belt: 'Purple', stripe: '2', requirement: 'Berimbolo mechanics, crab ride transitions, and back takes from open guard', category: 'Technique', completed: true },
  { id: 'req-p3-1', belt: 'Purple', stripe: '3', requirement: '20 Recorded sessions after Purple Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-p3-2', belt: 'Purple', stripe: '3', requirement: 'Advanced front headlock series: Anacondas, D\'Arce chokes, and Japanese neckties', category: 'Technique', completed: false },
  { id: 'req-p4-1', belt: 'Purple', stripe: '4', requirement: '20 Recorded sessions after Purple Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-p4-2', belt: 'Purple', stripe: '4', requirement: 'Knee bar and toe hold attacks and defensive counters', category: 'Technique', completed: false },
  { id: 'req-pp-1', belt: 'Purple', stripe: 'Belt Promotion', requirement: 'Brown Belt Evaluation: 20-minute advanced sparring session & student coaching leadership', category: 'Mindset', completed: false },

  // Brown Belt -> Black Belt Path
  { id: 'req-br1-1', belt: 'Brown', stripe: '1', requirement: '20 Recorded training sessions since Brown Belt promotion', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-br1-2', belt: 'Brown', stripe: '1', requirement: 'Complete leg entanglements competency: Ashi Garami, Inside Sankaku, 50/50 controls', category: 'Technique', completed: false },
  { id: 'req-br2-1', belt: 'Brown', stripe: '2', requirement: '20 Recorded sessions after Brown Stripe 1', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-br3-1', belt: 'Brown', stripe: '3', requirement: '20 Recorded sessions after Brown Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-br4-1', belt: 'Brown', stripe: '4', requirement: '20 Recorded sessions after Brown Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-brp-1', belt: 'Brown', stripe: 'Belt Promotion', requirement: 'Black Belt Candidacy: Mastery evaluation with Professor Jerimie Fry and academy lineage review', category: 'Mindset', completed: false },

  // Grey Belt Path
  { id: 'req-g1-1', belt: 'Grey', stripe: '1', requirement: '20 Recorded training sessions since Grey Belt promotion', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-g1-2', belt: 'Grey', stripe: '1', requirement: 'Basic posture, breakfalls, and fundamental guard retention', category: 'Technique', completed: false },
  { id: 'req-g2-1', belt: 'Grey', stripe: '2', requirement: '20 Recorded sessions after Grey Stripe 1', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-g2-2', belt: 'Grey', stripe: '2', requirement: 'Trap and roll escape from mount and shrimp from side control', category: 'Technique', completed: false },
  { id: 'req-g3-1', belt: 'Grey', stripe: '3', requirement: '20 Recorded sessions after Grey Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-g4-1', belt: 'Grey', stripe: '4', requirement: '20 Recorded sessions after Grey Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-gp-1', belt: 'Grey', stripe: 'Belt Promotion', requirement: 'Yellow Belt Evaluation: Fundamental movement and positional control review', category: 'Technique', completed: false },

  // Yellow Belt Path
  { id: 'req-y1-1', belt: 'Yellow', stripe: '1', requirement: '20 Recorded training sessions since Yellow Belt promotion', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-y1-2', belt: 'Yellow', stripe: '1', requirement: 'Closed guard sweeps: scissor sweep and hip bump sweep', category: 'Technique', completed: false },
  { id: 'req-y2-1', belt: 'Yellow', stripe: '2', requirement: '20 Recorded sessions after Yellow Stripe 1', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-y2-2', belt: 'Yellow', stripe: '2', requirement: 'Submissions from closed guard: cross collar choke and armbar', category: 'Technique', completed: false },
  { id: 'req-y3-1', belt: 'Yellow', stripe: '3', requirement: '20 Recorded sessions after Yellow Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-y4-1', belt: 'Yellow', stripe: '4', requirement: '20 Recorded sessions after Yellow Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-yp-1', belt: 'Yellow', stripe: 'Belt Promotion', requirement: 'Orange Belt Evaluation: Live sparring flow and combatives proficiency', category: 'Sparring', completed: false },

  // Orange Belt Path
  { id: 'req-or1-1', belt: 'Orange', stripe: '1', requirement: '20 Recorded training sessions since Orange Belt promotion', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-or2-1', belt: 'Orange', stripe: '2', requirement: '20 Recorded sessions after Orange Stripe 1', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-or3-1', belt: 'Orange', stripe: '3', requirement: '20 Recorded sessions after Orange Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-or4-1', belt: 'Orange', stripe: '4', requirement: '20 Recorded sessions after Orange Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-orp-1', belt: 'Orange', stripe: 'Belt Promotion', requirement: 'Green Belt Evaluation: Advanced youth curriculum review', category: 'Technique', completed: false },

  // Green Belt Path
  { id: 'req-gr1-1', belt: 'Green', stripe: '1', requirement: '20 Recorded training sessions since Green Belt promotion', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-gr2-1', belt: 'Green', stripe: '2', requirement: '20 Recorded sessions after Green Stripe 1', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-gr3-1', belt: 'Green', stripe: '3', requirement: '20 Recorded sessions after Green Stripe 2', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-gr4-1', belt: 'Green', stripe: '4', requirement: '20 Recorded sessions after Green Stripe 3', category: 'Attendance', targetClasses: 20, completed: false },
  { id: 'req-grp-1', belt: 'Green', stripe: 'Belt Promotion', requirement: 'Junior Transition Evaluation to Adult Ranks', category: 'Mindset', completed: false },
];

export const INITIAL_TRAINING_LOGS: TrainingLog[] = [
  {
    id: 'log-1',
    date: '2026-11-28',
    partner: 'David R.',
    roundCount: 6,
    submissionsGot: 3,
    submissionsGiven: 1,
    notes: 'Worked heavily on guard retention and knee shield framing. Caught two triangles when partner overextended.',
    focusArea: 'Guard Retention',
  },
  {
    id: 'log-2',
    date: '2026-11-26',
    partner: 'Coach Jerimie Fry',
    roundCount: 4,
    submissionsGot: 0,
    submissionsGiven: 3,
    notes: 'Professor crushed me with cross face pressure in side control. Need to remember to frame early on hips.',
    focusArea: 'Side Control Escapes',
  },
];

export const INITIAL_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'ann-1',
    title: 'Winter Belt Promotion Ceremony & Seminar',
    date: 'Dec 14, 2026',
    author: 'Coach Jerimie Fry',
    content: 'Our end-of-year belt promotion ceremony and 3-hour seminar with guest black belt will take place on Saturday, Dec 14 at 10 AM. Gi required. All stripes and belt promotions announced following open mat.',
    priority: 'urgent',
  },
  {
    id: 'ann-2',
    title: 'Holiday Schedule Updates',
    date: 'Nov 29, 2026',
    author: 'Academy Management',
    content: 'Please note modified evening class times during Christmas week. Morning fundamentals will run as scheduled on Mon/Wed.',
    priority: 'normal',
  },
];

export const DEFAULT_LIABILITY_WAIVER_TEMPLATE: Omit<
  WaiverDocument,
  'id' | 'effectiveDate' | 'createdBy'
> = {
  title: 'Waiver of Liability',
  version: '2026.5',
  targetAudience: 'All Members',
  order: 1,
  logoUrl: '',
  intro:
    'Please read this Waiver and Release of Liability carefully before signing. Required for all participants engaging in activities with West Texas Combatives.',
  isActive: true,
  isArchived: false,
  requiredOnLogin: true,
  requireGuardianIfMinor: true,
  blocks: [
    {
      id: 'blk-ack',
      type: 'checklist',
      title: 'Confirmation of Acknowledgment',
      items: [
        {
          id: 'chk-legal-binding',
          text: 'I am entering into a legally binding agreement.',
          required: true,
        },
      ],
    },
    {
      id: 'blk-sec-1',
      type: 'text',
      title: 'Section 1 — Agreement, Assumption of Risk & Medical Authorization',
      requireInitials: true,
      body: `AGREEMENT
By signing this agreement, I acknowledge that I am voluntarily entering into an agreement with West Texas Combatives. I confirm that I have been given an opportunity to review this agreement, ask questions, and understand its provisions before signing.

ASSUMPTION OF RISK
In exchange for permission to participate in Brazilian Jiu-Jitsu, martial arts, combatives, self-defense instruction, physical conditioning, training exercises, and related activities provided by West Texas Combatives, I acknowledge and accept the inherent risks associated with these activities.

On behalf of myself, my heirs, executors, administrators, assigns, and personal representatives, I voluntarily enter into this Waiver and Release of Liability.

To the fullest extent permitted by Texas law, I release West Texas Combatives, its owners, instructors, coaches, employees, agents, volunteers, representatives, affiliates, successors, and assigns from liability arising from my participation in these activities, subject to the limitations established by applicable law.

I UNDERSTAND THAT PARTICIPATION IN BRAZILIAN JIU-JITSU, MARTIAL ARTS, AND SELF-DEFENSE TRAINING INVOLVES INHERENT RISKS THAT MAY RESULT IN SERIOUS BODILY INJURY, PHYSICAL OR EMOTIONAL DISTRESS, ILLNESS, DISFIGUREMENT, TEMPORARY OR PERMANENT DISABILITY, PARALYSIS, PROPERTY DAMAGE, OR DEATH.

I understand that injuries may result from physical contact, falls, takedowns, submissions, joint manipulation, training equipment, facility conditions, or the actions of myself or other participants.

I knowingly and voluntarily accept the inherent risks of participation, whether known or unknown.

INDEMNIFICATION
To the extent permitted by applicable law, I agree to indemnify and hold harmless West Texas Combatives and its representatives against claims, damages, expenses, and reasonable legal costs arising from my own wrongful conduct during participation.

EMERGENCY MEDICAL AUTHORIZATION
Should an injury or medical emergency occur, I authorize West Texas Combatives and its representatives to arrange or administer reasonable emergency assistance, including first aid, CPR, AED use, emergency medical transportation, and communication of relevant medical information to emergency personnel.

I accept financial responsibility for medical treatment and transportation expenses incurred on my behalf. I understand that maintaining appropriate personal medical insurance is my responsibility.

PHYSICAL FITNESS AND PARTICIPATION
I acknowledge that training may challenge my physical and mental abilities. I agree to participate only when medically capable and to notify an instructor of any condition that could affect my ability to train safely.

I agree to follow all safety instructions and acknowledge that West Texas Combatives may restrict or terminate my participation when necessary for safety.

SEVERABILITY
If any provision of this agreement is determined to be invalid or unenforceable, the remaining provisions shall continue in effect to the extent permitted by law.`,
    },
    {
      id: 'blk-participant-info',
      type: 'form',
      title: 'Participant / Parent / Guardian Information',
      fields: [
        { id: 'firstName', label: 'First Name', fieldType: 'text', required: true, halfWidth: true, placeholder: 'First name' },
        { id: 'lastName', label: 'Last Name', fieldType: 'text', required: true, halfWidth: true, placeholder: 'Last name' },
        { id: 'streetAddress', label: 'Street Address', fieldType: 'text', required: true, halfWidth: false, placeholder: 'Street address' },
        { id: 'city', label: 'City', fieldType: 'text', required: true, halfWidth: true, placeholder: 'San Angelo' },
        { id: 'state', label: 'State', fieldType: 'text', required: true, halfWidth: true, defaultValue: 'Texas', placeholder: 'Texas' },
        { id: 'zipCode', label: 'ZIP Code', fieldType: 'text', required: true, halfWidth: false, placeholder: '76904' },
        { id: 'contactEmail', label: 'Email', fieldType: 'email', required: true, halfWidth: false, placeholder: 'you@example.com' },
        { id: 'contactPhone', label: 'Phone', fieldType: 'tel', required: true, halfWidth: false, placeholder: '(325) 253-5170' },
      ],
    },
    {
      id: 'blk-sec-2',
      type: 'text',
      title: 'Section 2 — Release of Ordinary Negligence & Continuing Effect',
      requireCheckbox: true,
      checkboxLabel: 'I agree to the terms of this waiver.',
      body: `I ACKNOWLEDGE THAT I HAVE READ THIS WAIVER AND RELEASE OF LIABILITY, UNDERSTAND ITS CONTENTS, AND AM VOLUNTARILY SIGNING THIS AGREEMENT.

RELEASE OF ORDINARY NEGLIGENCE: TO THE FULLEST EXTENT PERMITTED BY TEXAS LAW, I EXPRESSLY AGREE TO RELEASE WEST TEXAS COMBATIVES, ITS OWNERS, INSTRUCTORS, COACHES, EMPLOYEES, AGENTS, AND REPRESENTATIVES FROM CLAIMS ARISING FROM THEIR OWN ORDINARY NEGLIGENCE IN CONNECTION WITH MY PARTICIPATION.

Nothing in this agreement shall release liability that cannot lawfully be waived under Texas law.

This agreement shall be governed by the laws of the State of Texas and supersedes prior agreements concerning the subject matter of this waiver.

I accept responsibility for damage to academy equipment or facilities caused by my intentional misconduct, negligence, or reckless behavior, or that of individuals for whom I am legally responsible.

CONTINUING EFFECT
Unless replaced or lawfully terminated, this agreement applies to my initial participation and subsequent training sessions, classes, events, and related activities conducted by West Texas Combatives.`,
    },
    {
      id: 'blk-emergency-contact',
      type: 'form',
      title: 'Emergency Contact Information',
      fields: [
        { id: 'ecFirstName', label: 'First Name', fieldType: 'text', required: true, halfWidth: true, placeholder: 'Emergency contact first name' },
        { id: 'ecLastName', label: 'Last Name', fieldType: 'text', required: true, halfWidth: true, placeholder: 'Emergency contact last name' },
        { id: 'ecRelationship', label: 'Relationship', fieldType: 'text', required: true, halfWidth: false, placeholder: 'Spouse, Parent, Sibling, etc.' },
        { id: 'ecPhone', label: 'Phone', fieldType: 'tel', required: true, halfWidth: false, placeholder: '(806) 555-0100' },
        { id: 'medicalInfo', label: 'Important Medical Information (Optional)', fieldType: 'textarea', required: false, halfWidth: false, placeholder: 'Allergies, medical conditions, medications, etc.' },
      ],
    },
  ],
  content: `Section 1 - AGREEMENT
By signing this agreement, I acknowledge that I am voluntarily entering into an agreement with West Texas Combatives. I confirm that I have been given an opportunity to review this agreement, ask questions, and understand its provisions before signing.

ASSUMPTION OF RISK
In exchange for permission to participate in Brazilian Jiu-Jitsu, martial arts, combatives, self-defense instruction, physical conditioning, training exercises, and related activities provided by West Texas Combatives, I acknowledge and accept the inherent risks associated with these activities.
On behalf of myself, my heirs, executors, administrators, assigns, and personal representatives, I voluntarily enter into this Waiver and Release of Liability.
To the fullest extent permitted by Texas law, I release West Texas Combatives, its owners, instructors, coaches, employees, agents, volunteers, representatives, affiliates, successors, and assigns from liability arising from my participation in these activities, subject to the limitations established by applicable law.
I UNDERSTAND THAT PARTICIPATION IN BRAZILIAN JIU-JITSU, MARTIAL ARTS, AND SELF-DEFENSE TRAINING INVOLVES INHERENT RISKS THAT MAY RESULT IN SERIOUS BODILY INJURY, PHYSICAL OR EMOTIONAL DISTRESS, ILLNESS, DISFIGUREMENT, TEMPORARY OR PERMANENT DISABILITY, PARALYSIS, PROPERTY DAMAGE, OR DEATH.
I understand that injuries may result from physical contact, falls, takedowns, submissions, joint manipulation, training equipment, facility conditions, or the actions of myself or other participants.
I knowingly and voluntarily accept the inherent risks of participation, whether known or unknown.

INDEMNIFICATION
To the extent permitted by applicable law, I agree to indemnify and hold harmless West Texas Combatives and its representatives against claims, damages, expenses, and reasonable legal costs arising from my own wrongful conduct during participation.

EMERGENCY MEDICAL AUTHORIZATION
Should an injury or medical emergency occur, I authorize West Texas Combatives and its representatives to arrange or administer reasonable emergency assistance, including first aid, CPR, AED use, emergency medical transportation, and communication of relevant medical information to emergency personnel.
I accept financial responsibility for medical treatment and transportation expenses incurred on my behalf. I understand that maintaining appropriate personal medical insurance is my responsibility.

PHYSICAL FITNESS AND PARTICIPATION
I acknowledge that training may challenge my physical and mental abilities. I agree to participate only when medically capable and to notify an instructor of any condition that could affect my ability to train safely.
I agree to follow all safety instructions and acknowledge that West Texas Combatives may restrict or terminate my participation when necessary for safety.

SEVERABILITY
If any provision of this agreement is determined to be invalid or unenforceable, the remaining provisions shall continue in effect to the extent permitted by law.

Section 2 -
I ACKNOWLEDGE THAT I HAVE READ THIS WAIVER AND RELEASE OF LIABILITY, UNDERSTAND ITS CONTENTS, AND AM VOLUNTARILY SIGNING THIS AGREEMENT.
RELEASE OF ORDINARY NEGLIGENCE: TO THE FULLEST EXTENT PERMITTED BY TEXAS LAW, I EXPRESSLY AGREE TO RELEASE WEST TEXAS COMBATIVES, ITS OWNERS, INSTRUCTORS, COACHES, EMPLOYEES, AGENTS, AND REPRESENTATIVES FROM CLAIMS ARISING FROM THEIR OWN ORDINARY NEGLIGENCE IN CONNECTION WITH MY PARTICIPATION.
Nothing in this agreement shall release liability that cannot lawfully be waived under Texas law.
This agreement shall be governed by the laws of the State of Texas and supersedes prior agreements concerning the subject matter of this waiver.
I accept responsibility for damage to academy equipment or facilities caused by my intentional misconduct, negligence, or reckless behavior, or that of individuals for whom I am legally responsible.

CONTINUING EFFECT
Unless replaced or lawfully terminated, this agreement applies to my initial participation and subsequent training sessions, classes, events, and related activities conducted by West Texas Combatives.`,
};

export const INITIAL_WAIVERS: WaiverDocument[] = [
  {
    id: 'waiver-1',
    effectiveDate: 'Dec 1, 2026',
    createdBy: 'Coach Jerimie Fry',
    ...DEFAULT_LIABILITY_WAIVER_TEMPLATE,
  },
];

export const INITIAL_SIGNATURES: WaiverSignatureRecord[] = [];

export const INITIAL_MEMBERSHIP_CONFIGS: MembershipTierConfig[] = [
  {
    type: 'Administrator',
    monthlyTuition: 0,
    color: '#2563eb',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Adult (enforcer) Month-to-Month',
    monthlyTuition: 155,
    color: '#dc2626',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Adult - Punch Card',
    monthlyTuition: 120,
    color: '#06b6d4',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Adult Punch Card',
    monthlyTuition: 120,
    color: '#06b6d4',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Adult (guardian) - 1 yr Commitment',
    monthlyTuition: 180,
    color: '#9333ea',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Coach',
    monthlyTuition: 0,
    color: '#10b981',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'College student',
    monthlyTuition: 115,
    color: '#d97706',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Day Pass',
    monthlyTuition: 25,
    color: '#3b82f6',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
  },
  {
    type: 'Day Pass Visitor',
    monthlyTuition: 25,
    color: '#3b82f6',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
  },
  {
    type: 'Responder / Military service member',
    monthlyTuition: 160,
    color: '#ef4444',
    defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'None',
    description: 'Guardian-only profile access (Profile, Schedule, News, Family) with no membership fee.',
    monthlyTuition: 0,
    color: '#64748b',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
    allowedMenus: ['profile', 'schedule', 'news', 'family'],
    isAvailableInStore: false,
  },
  {
    type: 'Trial Member',
    monthlyTuition: 0,
    color: '#14b8a6',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
  },
  {
    type: 'Youth - Punch card',
    monthlyTuition: 95,
    color: '#a855f7',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
  },
  {
    type: 'Youth Punch Card',
    monthlyTuition: 95,
    color: '#a855f7',
    defaultPermissions: { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
  },
  {
    type: 'Youth (enforcer) Month-to-Month',
    monthlyTuition: 125,
    color: '#22c55e',
    defaultPermissions: { videoLibrary: true, aiCoach: false, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
  {
    type: 'Youth (guardian) - 1 yr Commitment',
    monthlyTuition: 105,
    color: '#f59e0b',
    defaultPermissions: { videoLibrary: true, aiCoach: false, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
  },
];

export const INITIAL_GEAR_ITEMS: GearItem[] = [
  {
    id: 'gear-1',
    name: 'WTX Combatives Competition Kimono (Black)',
    category: 'Gi / Kimono',
    description: '450gsm pearl weave competition kimono with reinforced ripstop pants and official WTX patches.',
    price: 145,
    stock: 18,
    colors: ['Black', 'White', 'Royal Blue'],
    sizes: ['A1', 'A1L', 'A2', 'A2L', 'A3', 'A4'],
    stripePriceId: 'price_wtx_gi_blk',
    isActive: true,
  },
  {
    id: 'gear-2',
    name: 'WTX Enforcer Ranked Rashguard (LS)',
    category: 'Rashguard',
    description: 'IBJJF-compliant compression long-sleeve rashguard with sublimated academy crest.',
    price: 55,
    stock: 34,
    colors: ['Black', 'Blue', 'Purple', 'Brown', 'White'],
    sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    stripePriceId: 'price_wtx_rash_ls',
    isActive: true,
  },
  {
    id: 'gear-3',
    name: 'WTX No-Gi Grappling Shorts',
    category: 'Shorts',
    description: 'Four-way stretch combat shorts with internal drawstring and velcro-free flex waistband.',
    price: 52,
    stock: 22,
    colors: ['Black', 'Charcoal', 'Red'],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    stripePriceId: 'price_wtx_shorts',
    isActive: true,
  },
  {
    id: 'gear-4',
    name: 'WTX Heavyweight Jiu-Jitsu Belt',
    category: 'Accessories',
    description: '100% heavy cotton pearl-weave BJJ rank belt with black ranking bar.',
    price: 24,
    stock: 45,
    colors: ['White', 'Blue', 'Purple', 'Brown', 'Black'],
    sizes: ['A1', 'A2', 'A3', 'A4'],
    stripePriceId: 'price_wtx_belt',
    isActive: true,
  },
];

