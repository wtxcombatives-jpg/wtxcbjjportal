import React, { useState } from 'react';
import {
  Announcement,
  BeltRequirementItem,
  ClassSession,
  CurriculumLevel,
  CurriculumProgram,
  GearItem,
  MembershipTierConfig,
  MembershipType,
  Technique,
  TechniqueCategory,
  UserProfile,
  UserRole,
  VideoEntry,
  WaiverDocument,
} from '../types';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  backfillRosterEmailsAndDedupeAmyInDb,
  repairUsersAndVerifyStripeMembershipsInDb,
} from '../services/firestoreSheets';
import { pullAndSyncStripeCustomersToSupabase } from '../services/supabaseClient';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import { isYouthAthlete } from '../utils/familyPricing';
import { sanitizeFriendlyErrorMessage } from '../firebase';

export type SheetKey =
  | 'curriculum'
  | 'athletes'
  | 'classes'
  | 'videos'
  | 'news'
  | 'waivers'
  | 'memberships'
  | 'gear';

interface BackendDataSheetsProps {
  users: UserProfile[];
  rosterSource?: 'firebase' | 'supabase';
  onRefreshSupabaseAthletes?: () => Promise<void>;
  onImportRosterToSupabase?: () => Promise<{ inserted: number; updated: number; error?: string }>;
  requirements: BeltRequirementItem[];
  classes: ClassSession[];
  techniques: Technique[];
  announcements: Announcement[];
  waivers: WaiverDocument[];
  membershipConfigs: MembershipTierConfig[];
  gearItems: GearItem[];
  onAddRequirement: (req: BeltRequirementItem) => Promise<void>;
  onUpdateRequirement: (
    id: string,
    patch: Partial<
      Pick<
        BeltRequirementItem,
        'belt' | 'requirement' | 'category' | 'completed' | 'stripe' | 'targetClasses'
      >
    >
  ) => Promise<void>;
  onDeleteRequirement: (id: string) => Promise<void>;
  onUpdateMember: (
    userId: string,
    patch: {
      displayName?: string;
      role?: UserRole;
      membershipType?: MembershipType;
      belt?: UserProfile['belt'];
      stripes?: number;
      status?: UserProfile['status'];
    }
  ) => Promise<void>;
  onAddClass: (cls: ClassSession) => Promise<void>;
  onUpdateClass: (
    id: string,
    patch: Partial<Omit<ClassSession, 'id' | 'isBooked'>>
  ) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  onDeleteAllClasses?: () => Promise<number | void>;
  onAddTechnique: (tech: Technique) => Promise<void>;
  onUpdateTechnique: (
    id: string,
    patch: Partial<Omit<Technique, 'id' | 'isBookmarked'>>
  ) => Promise<void>;
  onDeleteTechnique: (id: string) => Promise<void>;
  onAddAnnouncement: (ann: Announcement) => Promise<void>;
  onUpdateAnnouncement: (
    id: string,
    patch: Partial<Omit<Announcement, 'id'>>
  ) => Promise<void>;
  onDeleteAnnouncement: (id: string) => Promise<void>;
  onDeleteAllAnnouncements?: () => Promise<number | void>;
  onAddWaiver: (waiver: WaiverDocument) => Promise<void>;
  onUpdateWaiver: (
    id: string,
    patch: Partial<Omit<WaiverDocument, 'id' | 'createdBy'>>
  ) => Promise<void>;
  onDeleteWaiver: (id: string) => Promise<void>;
  onUpdateMembershipConfig: (cfg: MembershipTierConfig) => Promise<void>;
  onAddGearItem: (item: GearItem) => Promise<void>;
  onUpdateGearItem: (id: string, patch: Partial<Omit<GearItem, 'id'>>) => Promise<void>;
  onDeleteGearItem: (id: string) => Promise<void>;
  curriculumPrograms: CurriculumProgram[];
  videoEntries: VideoEntry[];
}

const YOUTH_BELTS: UserProfile['belt'][] = ['White', 'Grey', 'Yellow', 'Orange', 'Green'];
const ADULT_BELTS: UserProfile['belt'][] = ['White', 'Blue', 'Purple', 'Brown', 'Black'];
const BELTS: UserProfile['belt'][] = [
  'White',
  'Grey',
  'Yellow',
  'Orange',
  'Green',
  'Blue',
  'Purple',
  'Brown',
  'Black',
];
const REQ_CATEGORIES: BeltRequirementItem['category'][] = [
  'Technique',
  'Sparring',
  'Attendance',
  'Mindset',
];
const CLASS_TYPES: ClassSession['type'][] = ['Gi', 'No-Gi', 'Mixed'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TECH_CATEGORIES: TechniqueCategory[] = [
  'Submissions',
  'Guard Passes',
  'Sweeps',
  'Takedowns',
  'Escapes',
  'Controls',
  'Defense',
];
const CURRICULUM_LEVELS: CurriculumLevel[] = [
  'Fundamentals',
  'Master Class 1',
  'Master Class 2',
  'Master Class 3',
  'Master Class 4',
];

export const BackendDataSheets: React.FC<BackendDataSheetsProps> = ({
  users,
  rosterSource = 'firebase',
  onRefreshSupabaseAthletes,
  onImportRosterToSupabase,
  requirements,
  classes,
  techniques,
  announcements,
  waivers,
  membershipConfigs,
  gearItems,
  curriculumPrograms,
  videoEntries,
  onAddRequirement,
  onUpdateRequirement,
  onDeleteRequirement,
  onUpdateMember,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onDeleteAllClasses,
  onAddTechnique,
  onUpdateTechnique,
  onDeleteTechnique,
  onAddAnnouncement,
  onUpdateAnnouncement,
  onDeleteAnnouncement,
  onDeleteAllAnnouncements,
  onAddWaiver,
  onUpdateWaiver,
  onDeleteWaiver,
  onUpdateMembershipConfig,
  onAddGearItem,
  onUpdateGearItem,
  onDeleteGearItem,
}) => {
  const [activeSheet, setActiveSheet] = useState<SheetKey>('curriculum');
  const [filterText, setFilterText] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [verifyingMemberships, setVerifyingMemberships] = useState(false);
  const [runningRosterBackfill, setRunningRosterBackfill] = useState(false);

  // New Promotion Guild Row
  const [newReqText, setNewReqText] = useState('');
  const [newReqBelt, setNewReqBelt] = useState<UserProfile['belt']>('White');
  const [newReqStripe, setNewReqStripe] = useState<string>('1');
  const [newReqTargetClasses, setNewReqTargetClasses] = useState<string>('');
  const [newReqCategory, setNewReqCategory] = useState<BeltRequirementItem['category']>('Technique');
  const [guildBeltFilter, setGuildBeltFilter] = useState<string>('All');
  const [guildStripeFilter, setGuildStripeFilter] = useState<string>('All');

  // New Class Row
  const [newClsTitle, setNewClsTitle] = useState('');
  const [newClsType, setNewClsType] = useState<ClassSession['type']>('Gi');
  const [newClsDay, setNewClsDay] = useState('Monday');
  const [newClsTime, setNewClsTime] = useState('6:00 PM - 7:15 PM');
  const [newClsInstructor, setNewClsInstructor] = useState('Coach Jerimie Fry');
  const [newClsMats, setNewClsMats] = useState('Mat 1');
  const [newClsCapacity, setNewClsCapacity] = useState('30');
  const [confirmClearClasses, setConfirmClearClasses] = useState(false);

  // New Technique Row
  const [newTechTitle, setNewTechTitle] = useState('');
  const [newTechLevel, setNewTechLevel] = useState<CurriculumLevel>('Fundamentals');
  const [newTechCat, setNewTechCat] = useState<TechniqueCategory>('Submissions');
  const [newTechBelt, setNewTechBelt] = useState<UserProfile['belt']>('White');
  const [newTechDuration, setNewTechDuration] = useState('5:00');
  const [newTechDesc, setNewTechDesc] = useState('');

  // New News Row
  const [newNewsTitle, setNewNewsTitle] = useState('');
  const [newNewsPriority, setNewNewsPriority] = useState<'normal' | 'urgent'>('normal');
  const [newNewsAuthor, setNewNewsAuthor] = useState('Academy Management');
  const [newNewsContent, setNewNewsContent] = useState('');
  const [confirmClearNews, setConfirmClearNews] = useState(false);

  // New Waiver Row
  const [newWaiverTitle, setNewWaiverTitle] = useState('');
  const [newWaiverVersion, setNewWaiverVersion] = useState('2026.5');
  const [newWaiverAudience, setNewWaiverAudience] = useState<WaiverDocument['targetAudience']>('All Members');
  const [newWaiverContent, setNewWaiverContent] = useState('');

  // New Gear Row
  const [newGearName, setNewGearName] = useState('');
  const [newGearCat, setNewGearCat] = useState<GearItem['category']>('Rashguard');
  const [newGearPrice, setNewGearPrice] = useState('55');
  const [newGearStock, setNewGearStock] = useState('20');

  const notifySaved = (msg: string) => {
    setSheetError(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice((prev) => (prev === msg ? null : prev)), 2500);
  };

  const runSafe = async (msg: string, fn: () => Promise<void>) => {
    try {
      setSheetError(null);
      await fn();
      notifySaved(msg);
    } catch (err: any) {
      setSheetError(
        sanitizeFriendlyErrorMessage(err, 'Failed to save change to backend data sheet')
      );
    }
  };

  const downloadAsFile = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const getLinkedFamilyMembersForAthlete = (guardian: UserProfile): UserProfile[] => {
    const linked: UserProfile[] = [];
    if (Array.isArray(guardian.managedAthleteIds)) {
      for (const id of guardian.managedAthleteIds) {
        const found = users.find((u) => u.id === id);
        if (found && !linked.some((l) => l.id === found.id)) linked.push(found);
      }
    }
    if (Array.isArray(guardian.dependents)) {
      for (const dep of guardian.dependents) {
        const found = users.find((u) => u.id === dep.id || u.name.toLowerCase() === dep.firstName.toLowerCase());
        if (found && !linked.some((l) => l.id === found.id)) linked.push(found);
      }
    }
    return linked;
  };

  const exportVideosReport = () => {
    const wb = XLSX.utils.book_new();

    const sortedPrograms = [...(curriculumPrograms || [])].sort((a, b) => (a.order || 0) - (b.order || 0));

    for (const prog of sortedPrograms) {
      const sheetData: any[][] = [];

      sheetData.push([`West Texas Combatives - Video Curriculum & Techniques`]);
      sheetData.push([`Generated on ${new Date().toLocaleDateString()}`]);
      sheetData.push([]); // blank

      let lessonGlobalCounter = 1;
      const sortedCategories = [...(prog.categories || [])].sort((a, b) => (a.order || 0) - (b.order || 0));

      for (const cat of sortedCategories) {
        const sortedLessons = [...(cat.lessons || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
        for (const lesson of sortedLessons) {
          const lessonTitleClean = (lesson.title || '').toLowerCase().replace(/lesson\s*\d+\s*[:\-]?\s*/gi, '').trim();

          const matchingVideos = (videoEntries || []).filter((v) => {
            const vTech = (v.techniqueName || '').toLowerCase().replace(/lesson\s*\d+\s*[:\-]?\s*/gi, '').trim();
            const vTitle = (v.title || '').toLowerCase();
            return (
              vTech === lessonTitleClean ||
              (vTech.length >= 4 && lessonTitleClean.includes(vTech)) ||
              (lessonTitleClean.length >= 4 && vTech.includes(lessonTitleClean)) ||
              (lessonTitleClean.length >= 4 && vTitle.includes(lessonTitleClean))
            );
          });

          // Do not export a lesson section until it has its real videos (omit if 0 videos)
          if (matchingVideos.length === 0) {
            lessonGlobalCounter++;
            continue;
          }

          sheetData.push([`Lesson ${lessonGlobalCounter}: ${lesson.title}`]);
          sheetData.push(['Lesson / Item', 'Title', 'URL']);

          matchingVideos.forEach((vid, vIdx) => {
            let rawUrl = String(vid.videoUrl || '').trim();
            if (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://')) {
              if (rawUrl.startsWith('www.') || rawUrl.includes('youtube.com') || rawUrl.includes('youtu.be')) {
                rawUrl = `https://${rawUrl}`;
              } else if (!rawUrl) {
                rawUrl = 'https://www.youtube.com/watch?v=zcipi4Pr41k';
              } else {
                rawUrl = `https://${rawUrl}`;
              }
            }
            sheetData.push([`Video ${vIdx + 1}`, vid.title || lesson.title, rawUrl]);
          });

          sheetData.push([]); // blank row
          lessonGlobalCounter++;
        }
      }

      if (sheetData.length <= 3) {
        sheetData.push(['No lessons with videos recorded for this curriculum yet.']);
      }

      const ws = XLSX.utils.aoa_to_sheet(sheetData);

      ws['!cols'] = [
        { wch: 18 }, // Col A
        { wch: 48 }, // Col B
        { wch: 65 }, // Col C
      ];

      const safeName = (prog.name || 'Curriculum').slice(0, 31).replace(/[:\\\/?*\[\]]/g, '');
      XLSX.utils.book_append_sheet(wb, ws, safeName);
    }

    XLSX.writeFile(wb, 'West Texas Combatives - Video Curriculum & Techniques.xlsx');
    notifySaved('Video Curriculum Excel workbook downloaded successfully (.xlsx)');
  };

  const exportVideosReportWord = () => {
    let html = `<html><head><meta charset="utf-8"><title>WTX Combatives - Video Curriculum</title><style>
      body { font-family: Arial, sans-serif; color: #111; line-height: 1.5; padding: 20px; }
      h1 { color: #dc2626; text-align: center; font-size: 18px; font-weight: bold; margin-bottom: 4px; }
      .date-sub { font-size: 13px; margin-bottom: 20px; font-weight: normal; }
      h3 { background: #f3f4f6; padding: 6px 10px; margin-top: 18px; margin-bottom: 4px; border: 1px solid #d1d5db; font-size: 14px; font-weight: bold; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      th, td { border: 1px solid #000; padding: 6px 10px; text-align: left; font-size: 13px; vertical-align: middle; }
      th { background: #ffffff; color: #000; font-weight: bold; }
      a { color: #2563eb; text-decoration: underline; }
    </style></head><body>`;
    
    html += `<h1>West Texas Combatives - Video Curriculum &amp; Techniques</h1>`;
    html += `<div class="date-sub">Generated on ${new Date().toLocaleDateString()}</div>`;

    for (const prog of (curriculumPrograms || [])) {
      html += `<div style="margin-top: 24px; font-weight: bold; font-size: 15px; color: #dc2626; border-bottom: 2px solid #dc2626; padding-bottom: 4px; margin-bottom: 10px;">Curriculum: ${prog.name}</div>`;
      let lCount = 1;
      for (const cat of (prog.categories || [])) {
        for (const lesson of (cat.lessons || [])) {
          const cleanTarget = (lesson.title || '').toLowerCase().replace(/lesson\s*\d+\s*[:\-]?\s*/gi, '').trim();
          const matchingVideos = (videoEntries || []).filter((v) => {
            const vTech = (v.techniqueName || '').toLowerCase().replace(/lesson\s*\d+\s*[:\-]?\s*/gi, '').trim();
            const vTitle = (v.title || '').toLowerCase();
            return (
              vTech === cleanTarget ||
              (vTech.length >= 4 && cleanTarget.includes(vTech)) ||
              (cleanTarget.length >= 4 && vTech.includes(cleanTarget)) ||
              (cleanTarget.length >= 4 && vTitle.includes(cleanTarget))
            );
          });
          if (matchingVideos.length === 0) {
            lCount++;
            continue;
          }
          html += `<h3>Lesson ${lCount}: ${lesson.title}</h3>`;
          html += `<table><thead><tr><th>Lesson / Item</th><th>Title</th><th>URL</th></tr></thead><tbody>`;
          matchingVideos.forEach((vid, vIdx) => {
            let rawUrl = String(vid.videoUrl || '').trim();
            if (!rawUrl.startsWith('http')) rawUrl = `https://${rawUrl || 'www.youtube.com/watch?v=zcipi4Pr41k'}`;
            html += `<tr><td>Video ${vIdx + 1}</td><td>${vid.title || lesson.title}</td><td><a href="${rawUrl}" target="_blank">${rawUrl}</a></td></tr>`;
          });
          html += `</tbody></table>`;
          lCount++;
        }
      }
    }
    html += `</body></html>`;
    downloadAsFile(`wtx_combatives_video_curriculum.doc`, html, 'application/msword');
    notifySaved('Video curriculum exported successfully as Word (.doc)');
  };

  const exportAthletesReport = (format: 'excel' | 'word') => {
    let html = `<html><head><meta charset="utf-8"><title>WTX Combatives - Athletes Roster</title><style>
      body { font-family: Arial, sans-serif; color: #111; line-height: 1.5; padding: 20px; }
      h1 { color: #dc2626; border-bottom: 2px solid #dc2626; padding-bottom: 8px; }
      table { width: 100%; border-collapse: collapse; margin-top: 15px; }
      th, td { border: 1px solid #d1d5db; padding: 8px 12px; text-align: left; font-size: 13px; vertical-align: top; }
      th { background: #1f2937; color: #fff; }
      .guardian-badge { background: #fee2e2; color: #b91c1c; padding: 2px 6px; border-radius: 4px; font-weight: bold; font-size: 11px; }
      .family-list { margin-top: 6px; padding-left: 16px; border-left: 2px solid #dc2626; font-size: 12px; color: #374151; }
    </style></head><body>`;
    html += `<h1>West Texas Combatives - Athletes &amp; Roster Directory</h1><p>Generated on ${new Date().toLocaleDateString()} (${users.length} total athletes)</p>`;
    
    html += `<table><thead><tr><th>Athlete Name</th><th>DOB</th><th>Email</th><th>Address</th><th>Phone Number</th><th>Membership Tier</th></tr></thead><tbody>`;

    users.forEach((usr) => {
      const isGuardian = usr.role === 'guardian' || usr.membershipType?.toLowerCase().includes('guardian');
      const addressStr = [usr.streetNumber, usr.streetName, usr.city, usr.state, usr.zipCode].filter(Boolean).join(', ') || 'N/A';
      const linkedFamily = getLinkedFamilyMembersForAthlete(usr);

      html += `<tr>
        <td style="font-weight: bold;">
          ${usr.name} ${isGuardian ? '<br/><span class="guardian-badge">Guardian Account</span>' : ''}
          ${isGuardian && linkedFamily.length > 0 ? `
            <div class="family-list">
              <strong>Linked Family / Dependents below:</strong>
              <ul style="margin: 4px 0 0 0; padding-left: 16px;">
                ${linkedFamily.map((fam) => `<li>${fam.name} (${fam.membershipType || 'Member'}, Belt: ${fam.belt}, DOB: ${fam.dateOfBirth || 'N/A'})</li>`).join('')}
              </ul>
            </div>
          ` : ''}
        </td>
        <td>${usr.dateOfBirth || 'N/A'}</td>
        <td>${usr.email || 'N/A'}</td>
        <td>${addressStr}</td>
        <td>${usr.phone || 'N/A'}</td>
        <td>${usr.membershipType || 'None'}</td>
      </tr>`;
    });

    html += `</tbody></table></body></html>`;

    const ext = format === 'excel' ? 'xls' : 'doc';
    const mime = format === 'excel' ? 'application/vnd.ms-excel' : 'application/msword';
    downloadAsFile(`wtx_combatives_athletes_roster.${ext}`, html, mime);
    notifySaved(`Athletes roster exported successfully as ${ext.toUpperCase()}`);
  };

  const exportPromotionGuildReport = (format: 'excel' | 'word') => {
    let html = `<html><head><meta charset="utf-8"><title>WTX Combatives - Promotion Guild</title><style>
      body { font-family: Arial, sans-serif; color: #111; line-height: 1.5; padding: 20px; }
      h1 { color: #dc2626; border-bottom: 2px solid #dc2626; padding-bottom: 8px; }
      h2 { background: #f3f4f6; padding: 8px 12px; margin-top: 24px; border-left: 4px solid #d97706; }
      h3 { margin-top: 16px; color: #1f2937; font-size: 14px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
      ul { margin: 6px 0; padding-left: 20px; }
      li { font-size: 13px; margin-bottom: 4px; }
    </style></head><body>`;
    html += `<h1>West Texas Combatives - Promotion Guild &amp; Belt Standards</h1><p>Generated on ${new Date().toLocaleDateString()}</p>`;

    const stripeLevels = ['1', '2', '3', '4', 'Belt Promotion'];

    for (const belt of BELTS) {
      html += `<h2>${belt} Belt Promotion Guild</h2>`;
      for (const stripe of stripeLevels) {
        const stripeLabel = stripe === 'Belt Promotion' ? 'Belt Promotion Exam' : `Stripe ${stripe}`;
        const reqs = requirements.filter((r) => r.belt === belt && String(r.stripe || '') === stripe);
        html += `<h3>${stripeLabel} (${reqs.length} requirements)</h3>`;
        if (reqs.length === 0) {
          html += `<p style="color: #6b7280; font-size: 12px; font-style: italic;">No specific requirements listed for ${belt} Belt ${stripeLabel}.</p>`;
        } else {
          html += `<ul>`;
          reqs.forEach((r) => {
            html += `<li><strong>[${r.category}]</strong> ${r.requirement} ${r.targetClasses ? `<em>(Target: ${r.targetClasses} classes)</em>` : ''}</li>`;
          });
          html += `</ul>`;
        }
      }
    }

    html += `</body></html>`;

    const ext = format === 'excel' ? 'xls' : 'doc';
    const mime = format === 'excel' ? 'application/vnd.ms-excel' : 'application/msword';
    downloadAsFile(`wtx_combatives_promotion_guild.${ext}`, html, mime);
    notifySaved(`Promotion Guild exported successfully as ${ext.toUpperCase()}`);
  };

  const downloadUnfilledWaiver = (waiver: WaiverDocument) => {
    const html = `<html><head><meta charset="utf-8"><title>${waiver.title} - Unfilled Paper Copy</title><style>
      body { font-family: 'Times New Roman', Times, serif; color: #111; line-height: 1.6; padding: 40px; max-width: 800px; margin: 0 auto; }
      h1 { text-align: center; font-size: 20px; text-transform: uppercase; margin-bottom: 4px; }
      .subtitle { text-align: center; font-size: 13px; color: #555; margin-bottom: 24px; }
      .content { font-size: 13px; text-align: justify; white-space: pre-wrap; margin-bottom: 40px; border: 1px solid #ccc; padding: 20px; background: #fff; }
      .sig-section { margin-top: 40px; font-size: 13px; }
      .sig-line { border-bottom: 1px solid #000; width: 300px; display: inline-block; height: 20px; }
    </style></head><body>
      <h1>WEST TEXAS COMBATIVES</h1>
      <div class="subtitle">${waiver.title} (Version ${waiver.version}) — Target Audience: ${waiver.targetAudience}</div>
      <div class="content">${waiver.content}</div>
      <div class="sig-section">
        <p>By signing below, I acknowledge that I have read, understood, and agreed to all terms and conditions of this West Texas Combatives waiver agreement.</p>
        <br/><br/>
        <div style="margin-bottom: 20px;">
          Participant / Guardian Printed Name: <span class="sig-line"></span>
        </div>
        <div style="margin-bottom: 20px;">
          Participant / Guardian Signature: <span class="sig-line"></span> &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Date: <span style="border-bottom: 1px solid #000; width: 150px; display: inline-block;"></span>
        </div>
        <div style="margin-bottom: 20px;">
          Emergency Contact Name &amp; Phone: <span class="sig-line"></span>
        </div>
      </div>
    </body></html>`;

    downloadAsFile(`${waiver.title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_unfilled_paper_copy.doc`, html, 'application/msword');
    notifySaved(`Downloaded unfilled paper copy for "${waiver.title}"`);
  };

  const sheetTabs: { key: SheetKey; label: string; count: number }[] = [
    { key: 'curriculum', label: 'Promotion Guild', count: requirements.length },
    { key: 'athletes', label: 'Athletes', count: users.length },
    { key: 'classes', label: 'Classes', count: classes.length },
    { key: 'videos', label: 'Videos & Techniques', count: techniques.length },
    { key: 'news', label: 'News', count: announcements.length },
    { key: 'waivers', label: 'Waivers', count: waivers.length },
    { key: 'memberships', label: 'Memberships', count: membershipConfigs.length },
    { key: 'gear', label: 'Gear Store', count: gearItems.length },
  ];

  const q = filterText.trim().toLowerCase();

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-black uppercase tracking-wide text-white">
              Backend Data Sheets
            </h2>
            <p className="text-xs text-zinc-400">
              Add, edit, or delete academy records directly in your live Firestore database tables. Changes sync immediately across all users.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{savedNotice}</span>
            </span>
          )}
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter rows..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
            />
          </div>
        </div>
      </div>

      {sheetError && (
        <div className="bg-red-500/15 border border-red-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-red-400">
          {sheetError}
        </div>
      )}

      {/* Sheet Switcher Dropdown */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label
          htmlFor="backend-data-sheet-select"
          className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300"
        >
          <Table2 className="w-4 h-4 text-red-500 shrink-0" />
          <span>Select Data Sheet</span>
        </label>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <select
            id="backend-data-sheet-select"
            value={activeSheet}
            onChange={(e) => {
              setActiveSheet(e.target.value as SheetKey);
              setFilterText('');
            }}
            className="w-full sm:w-80 bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-xs font-mono font-bold text-white focus:outline-none focus:border-red-600 transition-colors cursor-pointer"
          >
            {sheetTabs.map((tab) => (
              <option key={tab.key} value={tab.key}>
                {tab.label} ({tab.count})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SHEET 1: PROMOTION GUILD (STRIPE 1-4 & BELT TESTING) */}
      {activeSheet === 'curriculum' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div>
              <h3 className="text-base font-black uppercase tracking-wide text-white flex items-center gap-2">
                <span>Promotion Guild</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  Stripes 1–4 &amp; Belt Testing
                </span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Configure stripe knowledge testing standards (Stripes 1, 2, 3, 4) and attendance session targets for White belts and Color belts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportPromotionGuildReport('excel')}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Download Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportPromotionGuildReport('word')}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Download Word</span>
              </button>
            </div>
          </div>

          {/* Add Requirement Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newReqText.trim()) return;
              const parsedTarget = parseInt(newReqTargetClasses, 10);
              const req: BeltRequirementItem = {
                id: `req-${Date.now()}`,
                belt: newReqBelt,
                stripe: newReqStripe,
                ...(isNaN(parsedTarget) || parsedTarget <= 0 ? {} : { targetClasses: parsedTarget }),
                requirement: newReqText.trim(),
                category: newReqCategory,
                completed: false,
              };
              setNewReqText('');
              setNewReqTargetClasses('');
              runSafe('Promotion requirement saved to backend sheet', () => onAddRequirement(req));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <div className="md:col-span-4">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Requirement Description
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Escape side control with knee-elbow frame..."
                value={newReqText}
                onChange={(e) => setNewReqText(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Belt Rank
              </label>
              <select
                value={newReqBelt}
                onChange={(e) => setNewReqBelt(e.target.value as UserProfile['belt'])}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-amber-400 font-bold"
              >
                {BELTS.map((b) => (
                  <option key={b} value={b}>
                    {b} Belt
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Stripe Level
              </label>
              <select
                value={newReqStripe}
                onChange={(e) => setNewReqStripe(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white font-bold"
              >
                <option value="1">Stripe 1</option>
                <option value="2">Stripe 2</option>
                <option value="3">Stripe 3</option>
                <option value="4">Stripe 4</option>
                <option value="Belt Promotion">Belt Promotion Exam</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Category
              </label>
              <select
                value={newReqCategory}
                onChange={(e) => setNewReqCategory(e.target.value as BeltRequirementItem['category'])}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
              >
                {REQ_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Classes Target
              </label>
              <input
                type="number"
                min={0}
                placeholder="20"
                value={newReqTargetClasses}
                onChange={(e) => setNewReqTargetClasses(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white font-mono"
                title="Optional session target (e.g. 20 classes)"
              />
            </div>

            <div className="md:col-span-1 flex items-end">
              <button
                type="submit"
                className="w-full px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-lg flex items-center justify-center gap-1 shadow h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          {/* Quick Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950 p-2.5 rounded-xl border border-zinc-800/80 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase text-zinc-400 mr-1 font-bold">Belt:</span>
              {['All', ...BELTS].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setGuildBeltFilter(b)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    guildBeltFilter === b
                      ? 'bg-red-600 text-white'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                  }`}
                >
                  {b === 'All' ? 'All Belts' : `${b} Belt`}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase text-zinc-400 mr-1 font-bold">Stripe:</span>
              {['All', '1', '2', '3', '4', 'Belt Promotion'].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setGuildStripeFilter(s)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    guildStripeFilter === s
                      ? 'bg-amber-500 text-black font-black'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                  }`}
                >
                  {s === 'All' ? 'All Stripes' : s === 'Belt Promotion' ? 'Belt Exam' : `Stripe ${s}`}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Requirement</th>
                  <th className="p-3 w-28">Belt</th>
                  <th className="p-3 w-32">Stripe Level</th>
                  <th className="p-3 w-28">Category</th>
                  <th className="p-3 w-24">Target Sessions</th>
                  <th className="p-3 w-24 text-center">Default Done</th>
                  <th className="p-3 w-16 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {requirements
                  .filter((r) => {
                    if (guildBeltFilter !== 'All' && r.belt !== guildBeltFilter) return false;
                    if (guildStripeFilter !== 'All' && String(r.stripe || '') !== guildStripeFilter) return false;
                    if (!q) return true;
                    return (
                      r.requirement.toLowerCase().includes(q) ||
                      r.belt.toLowerCase().includes(q) ||
                      r.category.toLowerCase().includes(q) ||
                      String(r.stripe || '').toLowerCase().includes(q)
                    );
                  })
                  .map((req) => (
                    <tr key={req.id} className="hover:bg-zinc-950/60">
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={req.requirement}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== req.requirement) {
                              runSafe('Saved requirement description', () =>
                                onUpdateRequirement(req.id, { requirement: val })
                              );
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          value={req.belt}
                          onChange={(e) =>
                            runSafe('Saved belt rank', () =>
                              onUpdateRequirement(req.id, {
                                belt: e.target.value as UserProfile['belt'],
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-amber-400 font-bold"
                        >
                          {BELTS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <select
                          value={req.stripe || '1'}
                          onChange={(e) =>
                            runSafe('Saved stripe level', () =>
                              onUpdateRequirement(req.id, {
                                stripe: e.target.value,
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-bold"
                        >
                          <option value="1">Stripe 1</option>
                          <option value="2">Stripe 2</option>
                          <option value="3">Stripe 3</option>
                          <option value="4">Stripe 4</option>
                          <option value="Belt Promotion">Belt Exam</option>
                        </select>
                      </td>
                      <td className="p-2.5">
                        <select
                          value={req.category}
                          onChange={(e) =>
                            runSafe('Saved category', () =>
                              onUpdateRequirement(req.id, {
                                category: e.target.value as BeltRequirementItem['category'],
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          {REQ_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          defaultValue={req.targetClasses ?? ''}
                          placeholder="e.g. 20"
                          onBlur={(e) => {
                            const val = parseInt(e.target.value, 10);
                            const finalVal = isNaN(val) || val <= 0 ? undefined : val;
                            if (finalVal !== req.targetClasses) {
                              runSafe('Saved target sessions', () =>
                                onUpdateRequirement(req.id, {
                                  targetClasses: finalVal,
                                })
                              );
                            }
                          }}
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono text-center"
                        />
                      </td>
                      <td className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={req.completed}
                          onChange={(e) =>
                            runSafe('Updated default completion flag', () =>
                              onUpdateRequirement(req.id, { completed: e.target.checked })
                            )
                          }
                          className="w-4 h-4 rounded bg-zinc-950 border-zinc-700 text-red-600"
                        />
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            runSafe('Deleted requirement', () => onDeleteRequirement(req.id))
                          }
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 2: ATHLETES */}
      {activeSheet === 'athletes' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {rosterSource === 'supabase' && (
                <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Supabase Preview Athletes
                </span>
              )}
              <p className="text-xs text-zinc-400">
                Only <span className="text-white font-bold">wtxcombatives@gmail.com</span> may hold Administrator privileges. Guardian-only profiles use the <span className="text-emerald-400 font-bold">None</span> tier ($0 fee).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exportAthletesReport('excel')}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Download Excel</span>
              </button>
              <button
                type="button"
                onClick={() => exportAthletesReport('word')}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Download Word</span>
              </button>
              {rosterSource === 'supabase' ? (
                <>
                  <button
                    type="button"
                    disabled={runningRosterBackfill || verifyingMemberships}
                    onClick={async () => {
                      setRunningRosterBackfill(true);
                      setSheetError(null);
                      try {
                        if (onImportRosterToSupabase) {
                          const res = await onImportRosterToSupabase();
                          if (res.error) {
                            setSheetError(res.error);
                          } else {
                            setSavedNotice(
                              `Supabase roster synced (${res.inserted} inserted, ${res.updated} updated)`
                            );
                            setTimeout(() => setSavedNotice(null), 5000);
                          }
                        } else {
                          await onRefreshSupabaseAthletes?.();
                          setSavedNotice('Refreshed Supabase Athletes sheet');
                        }
                      } catch (err: any) {
                        setSheetError(err?.message || 'Failed to sync Supabase athletes');
                      } finally {
                        setRunningRosterBackfill(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-500/40 text-emerald-200 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Database className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{runningRosterBackfill ? 'Syncing...' : 'Sync & Refresh Supabase'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={verifyingMemberships || runningRosterBackfill}
                    onClick={async () => {
                      setVerifyingMemberships(true);
                      setSheetError(null);
                      try {
                        const res = await pullAndSyncStripeCustomersToSupabase(users);
                        if (res.success) {
                          await onRefreshSupabaseAthletes?.();
                          setSavedNotice(
                            `Pulled ${res.totalCustomers} Stripe customer(s) (${res.createdCount} added, ${res.updatedCount} updated)`
                          );
                          setTimeout(() => setSavedNotice(null), 5000);
                        } else {
                          setSheetError(res.error || 'Failed to pull Stripe customers into Supabase');
                        }
                      } catch (err: any) {
                        setSheetError(err?.message || 'Failed to pull Stripe customers');
                      } finally {
                        setVerifyingMemberships(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 border border-amber-500/40 text-amber-200 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>{verifyingMemberships ? 'Pulling Stripe...' : 'Pull Stripe Customers'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={runningRosterBackfill || verifyingMemberships}
                    onClick={async () => {
                      setRunningRosterBackfill(true);
                      setSheetError(null);
                      try {
                        const res = await backfillRosterEmailsAndDedupeAmyInDb();
                        const summaryParts = [
                          `${res.backfilledEmailsCount} email(s) backfilled`,
                          res.linkedJerimieCoach
                            ? res.linkedJerimieCoachAuthUid
                              ? 'wtxcbjj@gmail.com linked to Jerimie Fry Coach (with Auth UID)'
                              : 'wtxcbjj@gmail.com set on Jerimie Fry Coach'
                            : null,
                          res.linkedAmyResponder
                            ? 'Amy Oates linked to Responder'
                            : null,
                          res.linkedGaryGuardian || res.linkedGaryAuthUid
                            ? 'Gary Fry linked to Guardian'
                            : null,
                          res.linkedEctorCollege || res.linkedEctorAuthUid
                            ? 'Ector Martinez linked to OG College'
                            : null,
                          res.amyStripeMoved ? 'Amy Stripe ID synced' : null,
                          res.amyReservationsMoved > 0
                            ? `${res.amyReservationsMoved} Amy reservation(s) synced`
                            : null,
                        ].filter(Boolean);
                        setSavedNotice(`Roster backfill complete (${summaryParts.join(' · ')})`);
                        setTimeout(() => setSavedNotice(null), 9000);
                        if (res.stripeLookupError) {
                          setSheetError(
                            sanitizeFriendlyErrorMessage(res.stripeLookupError, 'Stripe lookup notice')
                          );
                        }
                      } catch (err: any) {
                        console.error('Roster backfill failed:', err);
                        setSheetError(
                          sanitizeFriendlyErrorMessage(err, 'Failed to backfill roster emails')
                        );
                      } finally {
                        setRunningRosterBackfill(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 border border-emerald-500/40 text-emerald-200 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Database className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{runningRosterBackfill ? 'Backfilling...' : 'Backfill Roster & Fix Amy'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={verifyingMemberships || runningRosterBackfill}
                    onClick={async () => {
                      setVerifyingMemberships(true);
                      setSheetError(null);
                      try {
                        const res = await repairUsersAndVerifyStripeMembershipsInDb(
                          users,
                          membershipConfigs
                        );
                        if (res.error) {
                          setSheetError(res.error);
                        } else {
                          setSavedNotice(
                            `Verified Stripe memberships (${res.verifiedPaidCount} paid, ${res.resetToTrialCount} Trial Member, ${res.fixedAdminCount} non-admin fixed)`
                          );
                          setTimeout(() => setSavedNotice(null), 5000);
                        }
                      } catch (err: any) {
                        console.error('Verify Stripe & Roles failed:', err);
                        setSheetError(err?.message || 'Failed to verify Stripe memberships');
                      } finally {
                        setVerifyingMemberships(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 border border-amber-500/40 text-amber-200 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>{verifyingMemberships ? 'Verifying...' : 'Verify Stripe & Roles'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Athlete Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Membership Tier</th>
                  <th className="p-3 w-28">Belt</th>
                  <th className="p-3 w-20">Stripes</th>
                  <th className="p-3 w-36">Status</th>
                  <th className="p-3 w-32">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {users
                  .filter(
                    (u) =>
                      !q ||
                      u.name.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q) ||
                      u.membershipType.toLowerCase().includes(q)
                  )
                  .map((usr) => {
                    const isPrimaryAdmin =
                      (usr.email || '').trim().toLowerCase() === 'wtxcombatives@gmail.com';
                    const tierOptions = membershipConfigs
                      .map((m) => m.type)
                      .filter(
                        (t) =>
                          t.trim().toLowerCase() !== 'guardian' &&
                          (isPrimaryAdmin || t.trim().toLowerCase() !== 'administrator')
                      );
                    const safeTierValue =
                      !isPrimaryAdmin && usr.membershipType === 'Administrator'
                        ? usr.role === 'guardian'
                          ? 'None'
                          : 'Trial Member'
                        : usr.membershipType;

                    return (
                      <tr key={usr.id} className="hover:bg-zinc-950/60">
                        <td className="p-2.5">
                          <input
                            type="text"
                            defaultValue={usr.name}
                            onBlur={(e) => {
                              const val = e.target.value.trim();
                              if (val && val !== usr.name) {
                                runSafe('Updated athlete name', () =>
                                  onUpdateMember(usr.id, { displayName: val })
                                );
                              }
                            }}
                            className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white font-bold focus:outline-none"
                          />
                        </td>
                        <td className="p-2.5 font-mono text-zinc-400">
                          {usr.email || 'Protected'}
                        </td>
                        <td className="p-2.5">
                          <select
                            value={safeTierValue}
                            disabled={isPrimaryAdmin}
                            onChange={(e) => {
                              const nextTier = e.target.value as MembershipType;
                              if (!isPrimaryAdmin && nextTier === 'Administrator') return;
                              const nextRole: UserRole | undefined =
                                nextTier.trim().toLowerCase() === 'none'
                                  ? 'guardian'
                                  : nextTier === 'Coach'
                                  ? 'coach'
                                  : usr.role === 'admin'
                                  ? 'member'
                                  : undefined;
                              runSafe('Updated membership tier', () =>
                                onUpdateMember(usr.id, {
                                  membershipType: nextTier,
                                  ...(nextRole ? { role: nextRole } : {}),
                                })
                              );
                            }}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-red-400 font-bold disabled:opacity-75"
                          >
                            {!tierOptions.includes('None') && <option value="None">None</option>}
                            {isPrimaryAdmin && !tierOptions.includes('Administrator') && (
                              <option value="Administrator">Administrator</option>
                            )}
                            {tierOptions.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2.5">
                          {isNoBeltRankUser(usr) ? (
                            <span className="text-xs font-mono text-zinc-500">N/A (None)</span>
                          ) : (
                            <select
                              value={usr.belt}
                              onChange={(e) =>
                                runSafe('Updated belt rank', () =>
                                  onUpdateMember(usr.id, {
                                    belt: e.target.value as UserProfile['belt'],
                                  })
                                )
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-amber-400 font-bold"
                            >
                              {(isYouthAthlete(usr) ? YOUTH_BELTS : ADULT_BELTS).includes(usr.belt)
                                ? (isYouthAthlete(usr) ? YOUTH_BELTS : ADULT_BELTS).map((b) => (
                                    <option key={b} value={b}>
                                      {b}
                                    </option>
                                  ))
                                : [usr.belt, ...(isYouthAthlete(usr) ? YOUTH_BELTS : ADULT_BELTS)].map(
                                    (b) => (
                                      <option key={b} value={b}>
                                        {b}
                                      </option>
                                    )
                                  )}
                            </select>
                          )}
                        </td>
                        <td className="p-2.5">
                          {isNoBeltRankUser(usr) ? (
                            <span className="text-xs font-mono text-zinc-500">—</span>
                          ) : (
                            <select
                              value={usr.stripes}
                              onChange={(e) =>
                                runSafe('Updated stripes', () =>
                                  onUpdateMember(usr.id, { stripes: Number(e.target.value) })
                                )
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono"
                            >
                              {[0, 1, 2, 3, 4].map((n) => (
                                <option key={n} value={n}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={isPrimaryAdmin ? 'active' : usr.status}
                              disabled={isPrimaryAdmin}
                              onChange={(e) =>
                                runSafe('Updated approval status', () =>
                                  onUpdateMember(usr.id, {
                                    status: e.target.value as UserProfile['status'],
                                  })
                                )
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-emerald-400 font-bold disabled:opacity-75"
                            >
                              <option value="active">Active</option>
                              <option value="pending_approval">Pending Trial</option>
                              <option value="suspended">Suspended</option>
                            </select>
                            {!isPrimaryAdmin &&
                              (usr.status === 'pending_approval' ||
                                usr.linkStatus === 'pending_review') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    runSafe('Approved athlete profile', () =>
                                      onUpdateMember(usr.id, { status: 'active' })
                                    )
                                  }
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider shrink-0"
                                >
                                  Approve
                                </button>
                              )}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <select
                            value={
                              isPrimaryAdmin
                                ? 'admin'
                                : usr.role === 'admin'
                                ? 'member'
                                : usr.role
                            }
                            disabled={isPrimaryAdmin}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              if (!isPrimaryAdmin && nextRole === 'admin') return;
                              const shouldSetNone =
                                nextRole === 'guardian' &&
                                (usr.membershipType === 'Trial Member' ||
                                  usr.membershipType === 'Administrator' ||
                                  !usr.membershipType);
                              runSafe('Updated member role', () =>
                                onUpdateMember(usr.id, {
                                  role: nextRole,
                                  ...(shouldSetNone ? { membershipType: 'None' } : {}),
                                  ...(nextRole === 'coach' && usr.membershipType !== 'Coach'
                                    ? { membershipType: 'Coach' }
                                    : {}),
                                })
                              );
                            }}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200 uppercase font-mono disabled:opacity-75"
                          >
                            <option value="member">Member</option>
                            <option value="guardian">Guardian</option>
                            <option value="coach">Coach</option>
                            {isPrimaryAdmin && <option value="admin">Admin</option>}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 3: CLASSES */}
      {activeSheet === 'classes' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newClsTitle.trim()) return;
              const cls: ClassSession = {
                id: `cls-${Date.now()}`,
                title: newClsTitle.trim(),
                type: newClsType,
                day: newClsDay,
                time: newClsTime.trim(),
                instructor: newClsInstructor.trim(),
                mats: newClsMats.trim(),
                capacity: parseInt(newClsCapacity, 10) || 30,
                bookedCount: 0,
              };
              setNewClsTitle('');
              runSafe('Class saved to backend sheet', () => onAddClass(cls));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <input
              type="text"
              required
              placeholder="Class title..."
              value={newClsTitle}
              onChange={(e) => setNewClsTitle(e.target.value)}
              className="md:col-span-3 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <select
              value={newClsType}
              onChange={(e) => setNewClsType(e.target.value as ClassSession['type'])}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              {CLASS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={newClsDay}
              onChange={(e) => setNewClsDay(e.target.value)}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newClsTime}
              onChange={(e) => setNewClsTime(e.target.value)}
              placeholder="Time"
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={newClsInstructor}
              onChange={(e) => setNewClsInstructor(e.target.value)}
              placeholder="Instructor"
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <button
              type="submit"
              className="md:col-span-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-zinc-400">
              Total scheduled classes: <span className="font-mono font-bold text-white">{classes.length}</span>
            </div>
            {classes.length > 0 && (
              !confirmClearClasses ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearClasses(true)}
                  className="px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600/25 border border-red-600/40 text-red-400 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove All Classes ({classes.length})</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-red-950/40 border border-red-600/40 rounded-lg px-2.5 py-1">
                  <span className="text-xs font-bold text-red-300">Remove all classes?</span>
                  <button
                    type="button"
                    onClick={() =>
                      runSafe('Removed all scheduled classes', async () => {
                        if (onDeleteAllClasses) {
                          await onDeleteAllClasses();
                        } else {
                          await Promise.all(classes.map((c) => onDeleteClass(c.id)));
                        }
                        setConfirmClearClasses(false);
                      })
                    }
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearClasses(false)}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded"
                  >
                    Cancel
                  </button>
                </div>
              )
            )}
          </div>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Title</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Day</th>
                  <th className="p-3">Time</th>
                  <th className="p-3">Instructor</th>
                  <th className="p-3 w-20">Cap</th>
                  <th className="p-3 w-14 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {classes
                  .filter(
                    (c) =>
                      !q ||
                      c.title.toLowerCase().includes(q) ||
                      c.day.toLowerCase().includes(q) ||
                      c.instructor.toLowerCase().includes(q)
                  )
                  .map((cls) => (
                    <tr key={cls.id} className="hover:bg-zinc-950/60">
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={cls.title}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== cls.title) {
                              runSafe('Saved class title', () => onUpdateClass(cls.id, { title: val }));
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          value={cls.type}
                          onChange={(e) =>
                            runSafe('Saved class type', () =>
                              onUpdateClass(cls.id, { type: e.target.value as ClassSession['type'] })
                            )
                          }
                          className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          {CLASS_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <select
                          value={cls.day}
                          onChange={(e) =>
                            runSafe('Saved class day', () => onUpdateClass(cls.id, { day: e.target.value }))
                          }
                          className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          {DAYS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={cls.time}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== cls.time) {
                              runSafe('Saved class time', () => onUpdateClass(cls.id, { time: val }));
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-zinc-300 font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={cls.instructor}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== cls.instructor) {
                              runSafe('Saved instructor', () =>
                                onUpdateClass(cls.id, { instructor: val })
                              );
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-zinc-300"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          defaultValue={cls.capacity}
                          onBlur={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (!Number.isNaN(val) && val > 0 && val !== cls.capacity) {
                              runSafe('Saved capacity', () => onUpdateClass(cls.id, { capacity: val }));
                            }
                          }}
                          className="w-16 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono"
                        />
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => runSafe('Deleted class', () => onDeleteClass(cls.id))}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 4: VIDEOS & TECHNIQUES */}
      {activeSheet === 'videos' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3">
            <p className="text-xs text-zinc-400">
              Videos separated by Fundamental Combatives, MC 1 through MC 4 with titles, difficulty, and full URLs.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportVideosReport()}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Download Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => exportVideosReportWord()}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 border border-zinc-700"
              >
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                <span>Download Word</span>
              </button>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTechTitle.trim()) return;
              const tech: Technique = {
                id: `tech-${Date.now()}`,
                title: newTechTitle.trim(),
                curriculumLevel: newTechLevel,
                category: newTechCat,
                beltLevel: newTechBelt,
                videoDuration: newTechDuration.trim() || '5:00',
                description: newTechDesc.trim() || 'WTX Combatives technique breakdown.',
                keyDetails: ['Maintain inside position and leverage', 'Finish cleanly with control'],
                isBookmarked: false,
              };
              setNewTechTitle('');
              setNewTechDesc('');
              runSafe('Technique saved to backend sheet', () => onAddTechnique(tech));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <input
              type="text"
              required
              placeholder="Technique title..."
              value={newTechTitle}
              onChange={(e) => setNewTechTitle(e.target.value)}
              className="md:col-span-4 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <select
              value={newTechLevel}
              onChange={(e) => setNewTechLevel(e.target.value as CurriculumLevel)}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              {CURRICULUM_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              value={newTechCat}
              onChange={(e) => setNewTechCat(e.target.value as TechniqueCategory)}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              {TECH_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={newTechBelt}
              onChange={(e) => setNewTechBelt(e.target.value as UserProfile['belt'])}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-amber-400 font-bold"
            >
              {BELTS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newTechDuration}
              onChange={(e) => setNewTechDuration(e.target.value)}
              placeholder="5:00"
              className="md:col-span-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white font-mono"
            />
            <button
              type="submit"
              className="md:col-span-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl max-h-[520px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800 sticky top-0">
                <tr>
                  <th className="p-3">Title</th>
                  <th className="p-3 w-40">Curriculum Level</th>
                  <th className="p-3 w-36">Category</th>
                  <th className="p-3 w-28">Belt</th>
                  <th className="p-3 w-24">Duration</th>
                  <th className="p-3 w-14 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {techniques
                  .filter(
                    (t) =>
                      !q ||
                      t.title.toLowerCase().includes(q) ||
                      t.curriculumLevel.toLowerCase().includes(q) ||
                      t.category.toLowerCase().includes(q)
                  )
                  .slice(0, 120)
                  .map((tech) => (
                    <tr key={tech.id} className="hover:bg-zinc-950/60">
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={tech.title}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== tech.title) {
                              runSafe('Saved technique', () =>
                                onUpdateTechnique(tech.id, { title: val })
                              );
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          value={tech.curriculumLevel}
                          onChange={(e) =>
                            runSafe('Saved curriculum level', () =>
                              onUpdateTechnique(tech.id, {
                                curriculumLevel: e.target.value as CurriculumLevel,
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          {CURRICULUM_LEVELS.map((l) => (
                            <option key={l} value={l}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <select
                          value={tech.category}
                          onChange={(e) =>
                            runSafe('Saved category', () =>
                              onUpdateTechnique(tech.id, {
                                category: e.target.value as TechniqueCategory,
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          {TECH_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <select
                          value={tech.beltLevel}
                          onChange={(e) =>
                            runSafe('Saved belt level', () =>
                              onUpdateTechnique(tech.id, {
                                beltLevel: e.target.value as UserProfile['belt'],
                              })
                            )
                          }
                          className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-amber-400 font-bold"
                        >
                          {BELTS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5 font-mono text-zinc-400">{tech.videoDuration}</td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => runSafe('Deleted technique', () => onDeleteTechnique(tech.id))}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 5: NEWS */}
      {activeSheet === 'news' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newNewsTitle.trim()) return;
              const ann: Announcement = {
                id: `ann-${Date.now()}`,
                title: newNewsTitle.trim(),
                priority: newNewsPriority,
                author: newNewsAuthor.trim() || 'Academy Management',
                date: new Date().toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                }),
                content: newNewsContent.trim() || 'Academy announcement update.',
              };
              setNewNewsTitle('');
              setNewNewsContent('');
              runSafe('News saved to backend sheet', () => onAddAnnouncement(ann));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <input
              type="text"
              required
              placeholder="Headline..."
              value={newNewsTitle}
              onChange={(e) => setNewNewsTitle(e.target.value)}
              className="md:col-span-3 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Announcement body..."
              value={newNewsContent}
              onChange={(e) => setNewNewsContent(e.target.value)}
              className="md:col-span-5 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              placeholder="Author"
              value={newNewsAuthor}
              onChange={(e) => setNewNewsAuthor(e.target.value)}
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white"
            />
            <select
              value={newNewsPriority}
              onChange={(e) => setNewNewsPriority(e.target.value as 'normal' | 'urgent')}
              className="md:col-span-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
            </select>
            <button
              type="submit"
              className="md:col-span-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-zinc-400">
              {announcements.length} news post{announcements.length === 1 ? '' : 's'}
            </div>
            {announcements.length > 0 && (
              !confirmClearNews ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearNews(true)}
                  className="px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600/25 border border-red-600/40 text-red-400 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove All News ({announcements.length})</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-red-950/40 border border-red-600/40 rounded-lg px-2.5 py-1">
                  <span className="text-xs font-bold text-red-300">Remove all news?</span>
                  <button
                    type="button"
                    onClick={() =>
                      runSafe('Removed all news posts', async () => {
                        if (onDeleteAllAnnouncements) {
                          await onDeleteAllAnnouncements();
                        } else {
                          await Promise.all(announcements.map((a) => onDeleteAnnouncement(a.id)));
                        }
                        setConfirmClearNews(false);
                      })
                    }
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearNews(false)}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded"
                  >
                    Cancel
                  </button>
                </div>
              )
            )}
          </div>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Title</th>
                  <th className="p-3">Content</th>
                  <th className="p-3 w-36">Author</th>
                  <th className="p-3 w-28">Priority</th>
                  <th className="p-3 w-14 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {announcements
                  .filter(
                    (a) =>
                      !q ||
                      a.title.toLowerCase().includes(q) ||
                      a.content.toLowerCase().includes(q)
                  )
                  .map((ann) => (
                    <tr key={ann.id} className="hover:bg-zinc-950/60">
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={ann.title}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== ann.title) {
                              runSafe('Saved headline', () =>
                                onUpdateAnnouncement(ann.id, { title: val })
                              );
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white font-bold"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="text"
                          defaultValue={ann.content}
                          onBlur={(e) => {
                            const val = e.target.value.trim();
                            if (val && val !== ann.content) {
                              runSafe('Saved content', () =>
                                onUpdateAnnouncement(ann.id, { content: val })
                              );
                            }
                          }}
                          className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-zinc-300"
                        />
                      </td>
                      <td className="p-2.5 text-zinc-400">{ann.author}</td>
                      <td className="p-2.5">
                        <select
                          value={ann.priority}
                          onChange={(e) =>
                            runSafe('Updated priority', () =>
                              onUpdateAnnouncement(ann.id, {
                                priority: e.target.value as 'normal' | 'urgent',
                              })
                            )
                          }
                          className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-zinc-200"
                        >
                          <option value="normal">Normal</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            runSafe('Deleted announcement', () => onDeleteAnnouncement(ann.id))
                          }
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 6: WAIVERS */}
      {activeSheet === 'waivers' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newWaiverTitle.trim() || !newWaiverContent.trim()) return;
              const waiver: WaiverDocument = {
                id: `waiver-${Date.now()}`,
                title: newWaiverTitle.trim(),
                version: newWaiverVersion.trim() || '2026.5',
                targetAudience: newWaiverAudience,
                effectiveDate: new Date().toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                }),
                createdBy: 'Academy Admin',
                content: newWaiverContent.trim(),
              };
              setNewWaiverTitle('');
              setNewWaiverContent('');
              runSafe('Waiver saved to backend sheet', () => onAddWaiver(waiver));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <input
              type="text"
              required
              placeholder="Waiver title..."
              value={newWaiverTitle}
              onChange={(e) => setNewWaiverTitle(e.target.value)}
              className="md:col-span-3 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              placeholder="Legal terms text..."
              value={newWaiverContent}
              onChange={(e) => setNewWaiverContent(e.target.value)}
              className="md:col-span-5 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <select
              value={newWaiverAudience}
              onChange={(e) =>
                setNewWaiverAudience(e.target.value as WaiverDocument['targetAudience'])
              }
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="All Members">All Members</option>
              <option value="New Students">New Students</option>
              <option value="Tournament Competitors">Tournament Competitors</option>
            </select>
            <input
              type="text"
              value={newWaiverVersion}
              onChange={(e) => setNewWaiverVersion(e.target.value)}
              placeholder="Version"
              className="md:col-span-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white font-mono"
            />
            <button
              type="submit"
              className="md:col-span-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Title</th>
                  <th className="p-3 w-28">Version</th>
                  <th className="p-3 w-44">Audience</th>
                  <th className="p-3 w-36">Effective Date</th>
                  <th className="p-3 w-48 text-center">Unfilled Paper Copy</th>
                  <th className="p-3 w-14 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {waivers.map((w) => (
                  <tr key={w.id} className="hover:bg-zinc-950/60">
                    <td className="p-2.5">
                      <input
                        type="text"
                        defaultValue={w.title}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== w.title) {
                            runSafe('Saved waiver title', () =>
                              onUpdateWaiver(w.id, { title: val })
                            );
                          }
                        }}
                        className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white font-bold"
                      />
                    </td>
                    <td className="p-2.5 font-mono text-zinc-300">{w.version}</td>
                    <td className="p-2.5 text-zinc-300">{w.targetAudience}</td>
                    <td className="p-2.5 font-mono text-zinc-400">{w.effectiveDate}</td>
                    <td className="p-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => downloadUnfilledWaiver(w)}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-bold flex items-center gap-1 mx-auto border border-zinc-700"
                        title="Download clean unfilled copy for paper printing"
                      >
                        <Download className="w-3 h-3 text-red-400" />
                        <span>Download Paper Copy</span>
                      </button>
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => runSafe('Deleted waiver', () => onDeleteWaiver(w.id))}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 7: MEMBERSHIPS */}
      {activeSheet === 'memberships' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Membership Tier</th>
                  <th className="p-3 w-36">Monthly Tuition ($)</th>
                  <th className="p-3 w-24">Color</th>
                  <th className="p-3">Default Video / AI / Journal Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {membershipConfigs.map((cfg) => (
                  <tr key={cfg.type} className="hover:bg-zinc-950/60">
                    <td className="p-2.5 font-bold text-white">{cfg.type}</td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        defaultValue={cfg.monthlyTuition}
                        onBlur={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isNaN(val) && val !== cfg.monthlyTuition) {
                            runSafe('Saved tuition rate', () =>
                              onUpdateMembershipConfig({ ...cfg, monthlyTuition: val })
                            );
                          }
                        }}
                        className="w-28 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono"
                      />
                    </td>
                    <td className="p-2.5">
                      <span
                        className="inline-block w-5 h-5 rounded-full border border-zinc-700"
                        style={{ backgroundColor: cfg.color }}
                      />
                    </td>
                    <td className="p-2.5 flex flex-wrap gap-2 font-mono">
                      {(
                        [
                          { key: 'videoLibrary', label: 'Videos' },
                          { key: 'aiCoach', label: 'AI Coach' },
                          { key: 'scheduleBooking', label: 'Schedule' },
                          { key: 'trainingJournal', label: 'Journal' },
                          { key: 'digitalWaivers', label: 'Waivers' },
                        ] as const
                      ).map((perm) => (
                        <button
                          key={perm.key}
                          type="button"
                          onClick={() =>
                            runSafe('Updated tier default permission', () =>
                              onUpdateMembershipConfig({
                                ...cfg,
                                defaultPermissions: {
                                  ...cfg.defaultPermissions,
                                  [perm.key]: !cfg.defaultPermissions[perm.key],
                                },
                              })
                            )
                          }
                          className={`px-2 py-1 rounded border text-[11px] ${
                            cfg.defaultPermissions[perm.key]
                              ? 'bg-zinc-800 text-white border-zinc-700'
                              : 'bg-zinc-950 text-zinc-600 border-zinc-900'
                          }`}
                        >
                          {cfg.defaultPermissions[perm.key] ? '✓' : '✕'} {perm.label}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SHEET 8: GEAR STORE */}
      {activeSheet === 'gear' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newGearName.trim()) return;
              const item: GearItem = {
                id: `gear-${Date.now()}`,
                name: newGearName.trim(),
                category: newGearCat,
                price: parseFloat(newGearPrice) || 50,
                stock: parseInt(newGearStock, 10) || 10,
                stripePriceId: `price_wtx_${Date.now().toString().slice(-4)}`,
              };
              setNewGearName('');
              runSafe('Gear item saved to backend sheet', () => onAddGearItem(item));
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2.5 bg-zinc-950 p-3.5 rounded-xl border border-zinc-800"
          >
            <input
              type="text"
              required
              placeholder="Gear item name..."
              value={newGearName}
              onChange={(e) => setNewGearName(e.target.value)}
              className="md:col-span-5 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
            />
            <select
              value={newGearCat}
              onChange={(e) => setNewGearCat(e.target.value as GearItem['category'])}
              className="md:col-span-3 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="Gi / Kimono">Gi / Kimono</option>
              <option value="Rashguard">Rashguard</option>
              <option value="Shorts">Shorts</option>
              <option value="Spats">Spats</option>
              <option value="Accessories">Accessories</option>
            </select>
            <input
              type="number"
              value={newGearPrice}
              onChange={(e) => setNewGearPrice(e.target.value)}
              placeholder="Price $"
              className="md:col-span-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono"
            />
            <input
              type="number"
              value={newGearStock}
              onChange={(e) => setNewGearStock(e.target.value)}
              placeholder="Stock"
              className="md:col-span-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white font-mono"
            />
            <button
              type="submit"
              className="md:col-span-1 px-3 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="overflow-x-auto border border-zinc-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase border-b border-zinc-800">
                <tr>
                  <th className="p-3">Item Name</th>
                  <th className="p-3 w-36">Category</th>
                  <th className="p-3 w-28">Price ($)</th>
                  <th className="p-3 w-24">Stock</th>
                  <th className="p-3 w-40">Stripe Price ID</th>
                  <th className="p-3 w-14 text-right">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {gearItems.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-950/60">
                    <td className="p-2.5">
                      <input
                        type="text"
                        defaultValue={item.name}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== item.name) {
                            runSafe('Saved gear name', () => onUpdateGearItem(item.id, { name: val }));
                          }
                        }}
                        className="w-full bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-950 rounded px-2 py-1 text-white font-bold"
                      />
                    </td>
                    <td className="p-2.5 text-zinc-300">{item.category}</td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        defaultValue={item.price}
                        onBlur={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!Number.isNaN(val) && val !== item.price) {
                            runSafe('Saved price', () => onUpdateGearItem(item.id, { price: val }));
                          }
                        }}
                        className="w-24 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono"
                      />
                    </td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        defaultValue={item.stock}
                        onBlur={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val) && val !== item.stock) {
                            runSafe('Saved stock', () => onUpdateGearItem(item.id, { stock: val }));
                          }
                        }}
                        className="w-20 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-white font-mono"
                      />
                    </td>
                    <td className="p-2.5 font-mono text-zinc-400">{item.stripePriceId}</td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => runSafe('Deleted gear item', () => onDeleteGearItem(item.id))}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
