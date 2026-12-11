import React, { useMemo, useRef, useState } from 'react';
import {
  BroadcastEmailRecord,
  BroadcastRecipientOutcome,
  MembershipTierConfig,
  UserProfile,
} from '../types';
import {
  compressNewsImageFile,
  retryAdminBroadcastApi,
  saveBroadcastEmailInDb,
  sendAdminBroadcastApi,
  updateBroadcastRetryInDb,
} from '../services/firestoreSheets';
import {
  AlertTriangle,
  Bold,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Italic,
  List,
  Mail,
  Pilcrow,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

const BOOTSTRAPPED_ADMIN_EMAIL = 'wtxcombatives@gmail.com';

export interface BroadcastTargetCandidate {
  userId: string;
  name: string;
  membershipType: string;
  status: UserProfile['status'];
  role: UserProfile['role'];
  guardianIds?: string[];
  isGuardianRouted: boolean;
}

export function isDependentEmailRoutedToGuardian(user: UserProfile): boolean {
  const emailLower = String(user.email || '').trim().toLowerCase();
  const hasGuardians = Array.isArray(user.guardianIds) && user.guardianIds.length > 0;
  if (emailLower.endsWith('@guardian-managed.local')) return true;
  if ((!emailLower || emailLower.endsWith('@stripe-import.local')) && hasGuardians) return true;
  return false;
}

export function filterBroadcastAudience(
  users: UserProfile[],
  filters: {
    membershipFilter: string;
    statusFilter: string;
    roleFilter: string;
    nameSearch: string;
    selectedMemberIds: string[];
  }
): BroadcastTargetCandidate[] {
  const eligibleUsers = users.filter((u) => {
    const emailLower = String(u.email || '').trim().toLowerCase();
    if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) return false;
    return Boolean(u.id && u.name);
  });

  const toCandidate = (u: UserProfile): BroadcastTargetCandidate => ({
    userId: u.id,
    name: u.name,
    membershipType: String(u.membershipType || 'None'),
    status: u.status,
    role: u.role,
    ...(Array.isArray(u.guardianIds) && u.guardianIds.length > 0
      ? { guardianIds: u.guardianIds }
      : {}),
    isGuardianRouted: isDependentEmailRoutedToGuardian(u),
  });

  if (filters.selectedMemberIds.length > 0) {
    const selectedSet = new Set(filters.selectedMemberIds);
    return eligibleUsers
      .filter((u) => selectedSet.has(u.id))
      .map(toCandidate)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const q = filters.nameSearch.trim().toLowerCase();
  const memF = filters.membershipFilter.trim().toLowerCase();
  const statF = filters.statusFilter.trim().toLowerCase();
  const roleF = filters.roleFilter.trim().toLowerCase();

  return eligibleUsers
    .filter((u) => {
      if (memF && memF !== 'all') {
        const tier = String(u.membershipType || '').trim().toLowerCase();
        if (tier !== memF) return false;
      }
      if (statF && statF !== 'all') {
        if (String(u.status || '').toLowerCase() !== statF) return false;
      }
      if (roleF && roleF !== 'all') {
        if (String(u.role || '').toLowerCase() !== roleF) return false;
      }
      if (q) {
        const hay = `${u.name} ${u.membershipType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(toCandidate)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function renderFormattedInlineTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx++}`} className="font-bold text-zinc-950">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${partIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

const EmailBodyRichPreview: React.FC<{ body: string }> = ({ body }) => {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const key = `ul-${blockKey++}`;
    blocks.push(
      <ul key={key} className="list-disc pl-5 space-y-1 my-2 text-sm text-zinc-800">
        {listItems.map((item, idx) => (
          <li key={`${key}-li-${idx}`}>
            {renderFormattedInlineTokens(item, `${key}-${idx}`)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      blocks.push(<div key={`sp-${idx}`} className="h-2.5" />);
      return;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
      return;
    }
    flushList();
    blocks.push(
      <p key={`p-${idx}`} className="text-sm leading-relaxed text-zinc-800 mb-2">
        {renderFormattedInlineTokens(trimmed, `p-${idx}`)}
      </p>
    );
  });

  flushList();

  if (blocks.length === 0) {
    return (
      <p className="text-sm italic text-zinc-400">
        Your formatted message preview will appear here...
      </p>
    );
  }

  return <>{blocks}</>;
};

export const AdminBroadcastSection: React.FC<{
  users: UserProfile[];
  membershipConfigs: MembershipTierConfig[];
  broadcastEmails: BroadcastEmailRecord[];
}> = ({ users, membershipConfigs, broadcastEmails }) => {
  const [membershipFilter, setMembershipFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [nameSearch, setNameSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageBusy, setImageBusy] = useState(false);

  const [sending, setSending] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const availableMembershipOptions = useMemo(() => {
    const set = new Set<string>();
    membershipConfigs.forEach((c) => {
      if (c.type && c.type.toLowerCase() !== 'administrator') set.add(c.type);
    });
    users.forEach((u) => {
      const emailLower = String(u.email || '').trim().toLowerCase();
      if (emailLower !== BOOTSTRAPPED_ADMIN_EMAIL && u.membershipType) {
        set.add(u.membershipType);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [membershipConfigs, users]);

  const matchedRecipients = useMemo(
    () =>
      filterBroadcastAudience(users, {
        membershipFilter,
        statusFilter,
        roleFilter,
        nameSearch,
        selectedMemberIds,
      }),
    [users, membershipFilter, statusFilter, roleFilter, nameSearch, selectedMemberIds]
  );

  const nameSearchSuggestions = useMemo(() => {
    const q = nameSearch.trim().toLowerCase();
    if (!q) return [];
    return users
      .filter((u) => String(u.email || '').trim().toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL)
      .filter((u) => u.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((u) => ({
        userId: u.id,
        name: u.name,
        membershipType: String(u.membershipType || 'None'),
        isGuardianRouted: isDependentEmailRoutedToGuardian(u),
      }));
  }, [users, nameSearch]);

  const filterSummaryText = useMemo(() => {
    if (selectedMemberIds.length > 0) {
      return `Specific Members (${matchedRecipients.length})`;
    }
    const parts: string[] = [];
    if (membershipFilter !== 'All') parts.push(`Tier: ${membershipFilter}`);
    if (statusFilter !== 'All') parts.push(`Status: ${statusFilter}`);
    if (roleFilter !== 'All') parts.push(`Role: ${roleFilter}`);
    if (nameSearch.trim()) parts.push(`Name match: "${nameSearch.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : 'All Members';
  }, [
    selectedMemberIds.length,
    matchedRecipients.length,
    membershipFilter,
    statusFilter,
    roleFilter,
    nameSearch,
  ]);

  const previewSampleName = matchedRecipients[0]?.name || 'Academy Member';

  const insertFormatting = (mode: 'bold' | 'italic' | 'bullet' | 'paragraph') => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : body.length;
    const end = el ? el.selectionEnd : body.length;
    const selected = body.slice(start, end);

    let replacement = '';
    if (mode === 'bold') {
      replacement = `**${selected || 'bold text'}**`;
    } else if (mode === 'italic') {
      replacement = `*${selected || 'italic text'}*`;
    } else if (mode === 'bullet') {
      const lines = (selected || 'List item').split('\n').map((l) => (l.startsWith('- ') ? l : `- ${l}`));
      replacement = `${start > 0 && body[start - 1] !== '\n' ? '\n' : ''}${lines.join('\n')}`;
    } else {
      replacement = '\n\n';
    }

    const nextBody = `${body.slice(0, start)}${replacement}${body.slice(end)}`;
    setBody(nextBody);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const cursor = start + replacement.length;
        textareaRef.current.setSelectionRange(cursor, cursor);
      }
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageBusy(true);
    try {
      const compressed = await compressNewsImageFile(file);
      setImageUrl(compressed);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to process selected image.',
      });
    } finally {
      setImageBusy(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);

    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (!cleanSubject || !cleanBody) {
      setStatusBanner({
        type: 'error',
        text: 'Please enter both an email subject and message body.',
      });
      return;
    }
    if (matchedRecipients.length === 0) {
      setStatusBanner({
        type: 'error',
        text: 'No members match your current audience filters.',
      });
      return;
    }

    setSending(true);
    try {
      const result = await sendAdminBroadcastApi({
        subject: cleanSubject,
        body: cleanBody,
        ...(imageUrl ? { imageUrl } : {}),
        recipients: matchedRecipients.map((r) => ({
          userId: r.userId,
          name: r.name,
          membershipType: r.membershipType,
          ...(r.guardianIds ? { guardianIds: r.guardianIds } : {}),
        })),
      });

      const fallbackOutcomes: BroadcastRecipientOutcome[] =
        result.outcomes.length > 0
          ? result.outcomes
          : matchedRecipients.map((r) => ({
              userId: r.userId,
              name: r.name,
              membershipType: r.membershipType,
              status: 'failed' as const,
              error: result.error || 'Delivery did not complete',
            }));

      const sentAtIso = new Date().toISOString();
      await saveBroadcastEmailInDb({
        id: `bcast-${Date.now()}`,
        subject: cleanSubject,
        body: cleanBody,
        ...(imageUrl ? { imageUrl } : {}),
        filterSummary: filterSummaryText,
        membershipFilter: selectedMemberIds.length > 0 ? 'Specific Members' : membershipFilter,
        statusFilter: selectedMemberIds.length > 0 ? 'All' : statusFilter,
        roleFilter: selectedMemberIds.length > 0 ? 'All' : roleFilter,
        recipientCount: fallbackOutcomes.length,
        sentCount: result.sentCount,
        failedCount: result.failedCount,
        recipients: fallbackOutcomes,
        sentAtIso,
      });

      if (result.failedCount === 0 && result.sentCount > 0) {
        setStatusBanner({
          type: 'success',
          text: `Sent ${result.sentCount} individual email${result.sentCount === 1 ? '' : 's'} with no group CC.`,
        });
        setSubject('');
        setBody('');
        setImageUrl('');
      } else if (result.sentCount > 0) {
        setStatusBanner({
          type: 'warning',
          text: `Sent ${result.sentCount} email(s), ${result.failedCount} failed. Check Sent History below to Retry Failed Only.`,
        });
      } else {
        setStatusBanner({
          type: 'error',
          text:
            result.error ||
            `Delivery recorded 0 sent, ${result.failedCount} failed. Use Retry Failed Only once server email transport is active.`,
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to send email broadcast.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailedOnly = async (record: BroadcastEmailRecord) => {
    const failedList = record.recipients.filter((r) => r.status === 'failed');
    if (failedList.length === 0) return;

    setRetryingId(record.id);
    setStatusBanner(null);

    try {
      const userById = new Map(users.map((u) => [u.id, u]));
      const retryRes = await retryAdminBroadcastApi({
        subject: record.subject,
        body: record.body,
        ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}),
        failedRecipients: failedList.map((f) => {
          const usr = userById.get(f.userId);
          return {
            userId: f.userId,
            name: f.name,
            membershipType: f.membershipType,
            ...(usr?.guardianIds ? { guardianIds: usr.guardianIds } : {}),
          };
        }),
      });

      const outcomeByUid = new Map<string, BroadcastRecipientOutcome>();
      retryRes.outcomes.forEach((o) => outcomeByUid.set(o.userId, o));

      const mergedRecipients: BroadcastRecipientOutcome[] = record.recipients.map((existing) => {
        if (existing.status === 'sent') return existing;
        return outcomeByUid.get(existing.userId) || {
          ...existing,
          status: 'failed',
          error: retryRes.error || existing.error || 'Retry failed',
        };
      });

      const nextSent = mergedRecipients.filter((r) => r.status === 'sent').length;
      const nextFailed = mergedRecipients.filter((r) => r.status === 'failed').length;

      await updateBroadcastRetryInDb(record.id, mergedRecipients, nextSent, nextFailed);

      setStatusBanner({
        type: nextFailed === 0 ? 'success' : retryRes.sentCount > 0 ? 'warning' : 'error',
        text:
          nextFailed === 0
            ? `Retry complete — all ${retryRes.sentCount} previously failed recipient(s) succeeded.`
            : retryRes.error ||
              `Retry processed ${failedList.length} failed recipient(s): ${retryRes.sentCount} sent, ${nextFailed} remaining failed.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to retry failed deliveries.',
      });
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-black uppercase tracking-wide text-white">
                Email Members Broadcast
              </h2>
              <p className="text-xs text-zinc-400">
                Send individual formatted emails (no CC) with strict member email privacy and guardian routing.
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Individual To: Delivery · Zero Email PII Exposed</span>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : statusBanner.type === 'warning'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : 'bg-red-600/15 border-red-600/40 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* AUDIENCE FILTERING + SPECIFIC MEMBER SEARCH */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-200">
              <Users className="w-4 h-4 text-red-400" />
              <span>1. Audience Filters &amp; Live Recipient Preview</span>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-red-600/20 border border-red-500/30 text-xs font-mono font-bold text-red-200">
              {matchedRecipients.length} Recipient{matchedRecipients.length === 1 ? '' : 's'} Matched
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Membership Type
              </label>
              <select
                value={membershipFilter}
                disabled={selectedMemberIds.length > 0}
                onChange={(e) => setMembershipFilter(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-500 disabled:opacity-45"
              >
                <option value="All">All Membership Types</option>
                {availableMembershipOptions.map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                disabled={selectedMemberIds.length > 0}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-500 disabled:opacity-45"
              >
                <option value="All">All Statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="suspended">Suspended</option>
                <option value="pending">Pending</option>
                <option value="expired">Expired</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Role
              </label>
              <select
                value={roleFilter}
                disabled={selectedMemberIds.length > 0}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-500 disabled:opacity-45"
              >
                <option value="All">All Roles</option>
                <option value="member">Member</option>
                <option value="guardian">Guardian</option>
                <option value="coach">Coach</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                Search / Pick Specific Member
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="e.g. Amy Oates"
                  value={nameSearch}
                  onChange={(e) => setNameSearch(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500"
                />
                {nameSearch && (
                  <button
                    type="button"
                    onClick={() => setNameSearch('')}
                    aria-label="Clear name search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Clickable Search Suggestions to Pin Specific Members */}
          {nameSearch.trim() && nameSearchSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[10px] font-mono uppercase text-zinc-400">
                Pin Specific Recipient:
              </span>
              {nameSearchSuggestions.map((cand) => {
                const pinned = selectedMemberIds.includes(cand.userId);
                return (
                  <button
                    key={cand.userId}
                    type="button"
                    onClick={() =>
                      setSelectedMemberIds((prev) =>
                        prev.includes(cand.userId)
                          ? prev.filter((id) => id !== cand.userId)
                          : [...prev, cand.userId]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                      pinned
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-200'
                        : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-red-500/50'
                    }`}
                  >
                    <UserCheck className="w-3 h-3" />
                    <span>{cand.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      ({cand.membershipType})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {selectedMemberIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-600/10 border border-blue-500/30 text-xs">
              <span className="text-blue-200 font-bold">
                Targeting {selectedMemberIds.length} pinned member(s) only
              </span>
              <button
                type="button"
                onClick={() => setSelectedMemberIds([])}
                className="text-xs font-bold text-blue-300 hover:text-white underline"
              >
                Clear Specific Selection (Use Group Filters)
              </button>
            </div>
          )}

          {/* Privacy-Safe Recipient Preview (Name + Membership Type ONLY — Zero Email PII) */}
          <div className="border-t border-zinc-800 pt-3 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              Recipient Preview ({filterSummaryText}) — Name &amp; Membership Only:
            </div>
            {matchedRecipients.length === 0 ? (
              <div className="text-xs text-zinc-500 py-2">
                No members match the selected filters.
              </div>
            ) : (
              <div className="max-h-40 overflow-y-auto flex flex-wrap gap-2 pr-1">
                {matchedRecipients.map((r) => (
                  <div
                    key={r.userId}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs flex items-center gap-2"
                  >
                    <span className="font-bold text-white">{r.name}</span>
                    <span className="text-[10px] font-mono text-zinc-400">
                      · {r.membershipType}
                    </span>
                    {r.isGuardianRouted && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-600/20 border border-purple-500/30 text-[9px] font-mono text-purple-200">
                        Via Guardian
                      </span>
                    )}
                    {selectedMemberIds.includes(r.userId) && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMemberIds((prev) => prev.filter((id) => id !== r.userId))
                        }
                        aria-label={`Remove ${r.name}`}
                        className="text-zinc-500 hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* COMPOSE + LIVE EXACT EMAIL PREVIEW */}
        <form onSubmit={handleSendBroadcast} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Compose & Formatting */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="text-xs font-black uppercase tracking-wider text-zinc-200">
              2. Compose Formatted Message
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                Email Subject *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Saturday Belt Promotion & Schedule Update"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Message Body *
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertFormatting('bold')}
                    title="Bold (**text**)"
                    className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs flex items-center gap-1"
                  >
                    <Bold className="w-3.5 h-3.5" />
                    <span>Bold</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('italic')}
                    title="Italic (*text*)"
                    className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs flex items-center gap-1"
                  >
                    <Italic className="w-3.5 h-3.5" />
                    <span>Italic</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('bullet')}
                    title="Bullet List (- item)"
                    className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs flex items-center gap-1"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('paragraph')}
                    title="Insert Paragraph Break"
                    className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs flex items-center gap-1"
                  >
                    <Pilcrow className="w-3.5 h-3.5" />
                    <span>Para</span>
                  </button>
                </div>
              </div>

              <textarea
                ref={textareaRef}
                required
                rows={7}
                placeholder="Write your announcement using **bold**, *italic*, or - bullet lists..."
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600 resize-y"
              />
            </div>

            {/* Inline Image Attachment */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Optional Image Attachment (Compressed)
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="text-xs font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Image</span>
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-200 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-red-400" />
                <span>{imageBusy ? 'Compressing Image...' : imageUrl ? 'Replace Image' : 'Attach Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>

              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Attached email preview"
                  className="max-h-36 rounded-xl border border-zinc-800 object-cover"
                />
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={sending || matchedRecipients.length === 0}
                className="px-6 py-3 bg-red-600 hover:bg-red-500 text-white font-black uppercase tracking-wider rounded-xl text-xs transition-colors shadow-lg shadow-red-600/30 flex items-center gap-2 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {sending
                    ? 'Sending Individual Emails...'
                    : `Send Individual Emails (${matchedRecipients.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Right: Live Exact Email Preview */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col">
            <div className="flex items-center justify-between text-xs font-black uppercase tracking-wider text-zinc-200">
              <span>3. Live Exact Email Preview</span>
              <span className="text-[10px] font-mono text-zinc-400">Rendered as Member Receives</span>
            </div>

            <div className="bg-zinc-100 rounded-xl overflow-hidden border border-zinc-300 shadow-inner flex-1 text-zinc-900">
              {/* Envelope Headers */}
              <div className="bg-zinc-200/80 border-b border-zinc-300 px-4 py-2.5 text-xs space-y-1 font-mono text-zinc-700">
                <div>
                  <span className="text-zinc-500">From:</span>{' '}
                  <strong className="text-zinc-900">West Texas Combatives &lt;wtxcombatives@gmail.com&gt;</strong>
                </div>
                <div>
                  <span className="text-zinc-500">To:</span>{' '}
                  <strong className="text-zinc-900">{previewSampleName}</strong>{' '}
                  <span className="text-[10px] text-zinc-500">(individual recipient address resolved server-side)</span>
                </div>
                <div>
                  <span className="text-zinc-500">Subject:</span>{' '}
                  <strong className="text-zinc-900">{subject.trim() || '(No subject)'}</strong>
                </div>
              </div>

              {/* Email HTML Card Preview */}
              <div className="p-4">
                <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="bg-zinc-950 text-white px-5 py-4 border-b-2 border-red-600">
                    <div className="text-[10px] font-black uppercase tracking-widest text-red-500">
                      West Texas Combatives
                    </div>
                    <div className="text-base font-black mt-0.5">
                      {subject.trim() || 'Announcement Subject'}
                    </div>
                  </div>
                  <div className="p-5">
                    <p className="text-sm text-zinc-800 mb-3">
                      Hi <strong>{previewSampleName}</strong>,
                    </p>
                    <EmailBodyRichPreview body={body} />
                    {imageUrl && (
                      <div className="mt-4">
                        <img
                          src={imageUrl}
                          alt="Email visual attachment"
                          className="max-w-full max-h-64 rounded-lg border border-zinc-200 object-contain"
                        />
                      </div>
                    )}
                  </div>
                  <div className="bg-zinc-50 border-t border-zinc-200 px-5 py-3 text-[11px] text-zinc-500">
                    Sent by West Texas Combatives · Reply directly to wtxcombatives@gmail.com with any questions.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* SENT HISTORY & RETRY FAILED ONLY */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-wider text-white">
            Sent Broadcast History ({broadcastEmails.length})
          </h3>
          <span className="text-[11px] font-mono text-zinc-400">
            Stored in Firestore without recipient email addresses
          </span>
        </div>

        {broadcastEmails.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-500">
            No member broadcasts recorded yet.
          </div>
        ) : (
          <div className="space-y-3">
            {broadcastEmails.map((msg) => {
              const isExpanded = expandedHistoryId === msg.id;
              const isRetrying = retryingId === msg.id;
              const hasFailures =
                msg.failedCount > 0 || msg.recipients.some((r) => r.status === 'failed');

              return (
                <div
                  key={msg.id}
                  className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-black text-white truncate">{msg.subject}</div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {msg.sentAtIso.replace('T', ' ').slice(0, 16)} · {msg.filterSummary}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-mono font-bold text-emerald-300">
                        Sent {msg.sentCount}/{msg.recipientCount}
                      </span>
                      {hasFailures && (
                        <>
                          <span className="px-2.5 py-1 rounded-lg bg-red-600/15 border border-red-500/35 text-[11px] font-mono font-bold text-red-300">
                            Failed {msg.failedCount}
                          </span>
                          <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => handleRetryFailedOnly(msg)}
                            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`}
                            />
                            <span>{isRetrying ? 'Retrying...' : 'Retry Failed Only'}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedHistoryId(isExpanded ? null : msg.id)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-300 inline-flex items-center gap-1"
                      >
                        <span>Details</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-zinc-800 space-y-2.5">
                      <div className="text-xs text-zinc-300 whitespace-pre-wrap bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
                        {msg.body}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                        {msg.recipients.map((rec, idx) => (
                          <div
                            key={`${msg.id}-${rec.userId}-${idx}`}
                            className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate">{rec.name}</div>
                              <div className="text-[10px] font-mono text-zinc-400 truncate">
                                {rec.membershipType}
                                {rec.routedViaGuardian
                                  ? ` · Via Guardian (${rec.routedViaGuardian})`
                                  : ''}
                              </div>
                              {rec.error && (
                                <div className="text-[10px] text-red-400 truncate mt-0.5">
                                  {rec.error}
                                </div>
                              )}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase shrink-0 ${
                                rec.status === 'sent'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-red-600/20 text-red-300 border border-red-500/30'
                              }`}
                            >
                              {rec.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
