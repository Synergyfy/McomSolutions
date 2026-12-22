import { motion } from 'motion/react';
import {
  Lock, ArrowRight, Sparkles, Clock,
  Users, User, HeadphonesIcon, Briefcase,
  Shield, Globe, Gift, Dices, FileSearch,
} from 'lucide-react';
import { formatMembership } from '../lib/membership';
import { resolveProgrammeDay } from '../lib/programmeTimeline';
import { useProfile, useMyTasks, useMyProgramme, useProgrammePhases } from '../services/business/hooks';

const PHASE_ICONS = [Shield, Globe, Gift, Dices, Users, FileSearch];

/**
 * Profile relations such as sector/category may arrive either as plain strings
 * or as `{ id, name }` objects. Rendering the object directly crashes React,
 * so normalise every label before it reaches JSX.
 */
function displayLabel(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const candidate = record.name ?? record.label ?? record.title;
    if (typeof candidate === 'string') return candidate;
  }
  return '';
}

export default function FirstDashboardWelcome({ onDismiss }: { onDismiss: () => void }) {
  const { data: profile } = useProfile();
  const { data: myTasksRes } = useMyTasks();
  const { data: myProgrammeRes } = useMyProgramme();
  const { data: phasesRes } = useProgrammePhases();

  const programmeData = (myProgrammeRes as any)?.data;
  const tasks: any[] = Array.isArray(myTasksRes?.data) ? myTasksRes.data : [];
  const configuredProgrammeDays = Number((myTasksRes as any)?.meta?.totalProgrammeDays);
  const hasConfiguredProgramme = Number.isFinite(configuredProgrammeDays) && configuredProgrammeDays > 0;
  const hasProgramme = tasks.length > 0 || hasConfiguredProgramme;
  const programmeDays = hasConfiguredProgramme ? configuredProgrammeDays : 90;

  let businessName = profile?.businessName || '';
  let sector = displayLabel(profile?.sector);
  let category = displayLabel(profile?.category);
  let membership = profile?.membershipPlanName || profile?.membershipLevel || '';
  let membershipSub = profile?.membershipTier || '';
  const membershipStatus = profile?.membershipStatus || 'Active';

  if (!businessName) {
    const userRaw = localStorage.getItem('business_user');
    if (userRaw) {
      try {
        const user = JSON.parse(userRaw);
        businessName = user.businessName || (user.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : '');
        if (!sector) sector = displayLabel(user.sector);
        if (!category) category = displayLabel(user.category);
        if (!membership) membership = user.membershipPlanName || user.membershipLevel || '';
        if (!membershipSub) membershipSub = user.membershipTier || '';
      } catch {}
    }
  }

  const onboardingData = localStorage.getItem('businessOnboarding');
  if (onboardingData) {
    try {
      const data = JSON.parse(onboardingData);
      if (!businessName && data.businessName) businessName = data.businessName;
      if (!sector) sector = displayLabel(data.sector);
      if (!category) category = displayLabel(data.category);
    } catch {}
  }

  if (!businessName) businessName = 'Your Business';
  if (!membership) membership = 'Bronze';
  if (!membershipSub) membershipSub = 'Standard';

  const programmePaused =
    programmeData?.paused === true || programmeData?.status === 'paused';
  const currentDay = hasProgramme
    ? resolveProgrammeDay({
        currentDay: programmeData?.currentDay,
        startedAt: programmeData?.startedAt,
        pausedAt: programmePaused ? programmeData?.pausedAt : undefined,
        totalDays: programmeDays,
      })
    : 1;

  const totalTasks = tasks.length;
  const completedCount = tasks.filter((task: any) => String(task.status || '').toUpperCase() === 'COMPLETED').length;
  const progress = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  const outstandingTasks = tasks
    .filter((task: any) => !['COMPLETED', 'EXPIRED'].includes(String(task.status || '').toUpperCase()))
    .sort((a: any, b: any) => new Date(a.deadlineAt || 0).getTime() - new Date(b.deadlineAt || 0).getTime());
  const firstTask = outstandingTasks[0] ?? null;
  const todayTasks = outstandingTasks.slice(0, 3);

  const dbPhases = (phasesRes as any)?.data;
  const phases: any[] = Array.isArray(dbPhases) ? dbPhases : [];

  const taskTiming = (task: any): string => {
    if (task.daysRemaining !== undefined && task.daysRemaining !== null) {
      return `${task.daysRemaining} day${Number(task.daysRemaining) === 1 ? '' : 's'} left`;
    }
    if (task.deadlineAt) {
      return new Date(task.deadlineAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }
    return 'Assigned';
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ═══ Programme summary ═══ */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm sm:rounded-3xl"
      >
        <div className="h-1.5 bg-orange-500" />
        <div className="p-4 sm:p-6 md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-orange-600">Business success programme</p>
              <h2 className="mt-1 text-xl font-bold leading-tight text-gray-900 sm:text-2xl">Welcome, {businessName}</h2>
              {(sector || category) && <p className="mt-1 text-sm text-gray-500">{sector}{sector && category ? ' · ' : ''}{category}</p>}
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
              <span className="h-2 w-2 rounded-full bg-green-500" />
              {membershipStatus.charAt(0).toUpperCase() + membershipStatus.slice(1).toLowerCase()}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-gray-50 px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Membership</p>
              <p className="mt-1 truncate text-sm font-bold text-gray-900">{formatMembership(membership, membershipSub)}</p>
            </div>
            <div className="rounded-xl bg-gray-50 px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Programme day</p>
              <p className="mt-1 text-sm font-bold text-gray-900">
                {hasProgramme
                  ? <>Day {currentDay} <span className="font-medium text-gray-500">of {programmeDays}</span></>
                  : <span className="font-medium text-gray-500">Not configured</span>}
              </p>
            </div>
            <div className="col-span-2 rounded-xl bg-gray-50 px-3 py-2.5 sm:col-span-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Tasks completed</p>
              <p className="mt-1 text-sm font-bold text-gray-900">{completedCount} <span className="font-medium text-gray-500">of {totalTasks}</span></p>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-600">Programme progress</span>
              <span className="font-bold text-orange-600">{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-100">
              <motion.div initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ delay: 0.3, duration: 0.7 }} className="h-full rounded-full bg-orange-500" />
            </div>
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-3">
        {/* ═══ Your Next Mission ═══ */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="lg:col-span-2 bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-7 border border-gray-200 shadow-sm"
        >
          <div className="flex items-start gap-3 sm:gap-4 mb-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 bg-gradient-to-br from-amber-400 to-orange-500 rounded-xl sm:rounded-2xl flex items-center justify-center shadow-lg shrink-0">
              <Sparkles className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-lg sm:text-xl font-bold text-gray-900 leading-tight">Your Next Mission</h3>
              <p className="text-xs sm:text-sm text-gray-500 mt-1 leading-tight break-words">
                {firstTask ? firstTask.title : (totalTasks > 0 ? 'You are all caught up' : 'No tasks assigned yet')}
              </p>
            </div>
          </div>

          <p className="mb-4 text-sm leading-6 text-gray-600">
            {firstTask
              ? firstTask.description
              : totalTasks > 0
                ? 'You have completed every task currently assigned to your programme.'
                : 'Your programme manager has not assigned any tasks yet. New tasks will appear here as soon as they are assigned.'}
          </p>

          {firstTask && (
            <div className="flex items-center gap-3 sm:gap-4 mb-4 p-3 sm:p-4 bg-gray-50 rounded-xl sm:rounded-2xl">
              <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-gray-500">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="font-bold text-gray-900 whitespace-nowrap">{taskTiming(firstTask)}</span>
              </div>
            </div>
          )}

          <button
            onClick={onDismiss}
            className="w-full py-3.5 sm:py-4 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-xl sm:rounded-2xl font-bold text-sm sm:text-base hover:from-orange-600 hover:to-red-600 transition-all shadow-lg shadow-orange-500/20 active:scale-95 flex items-center justify-center gap-2"
          >
            {firstTask ? 'Go to Dashboard' : 'Continue to Dashboard'}
            <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </motion.div>

        {/* ═══ Programme Overview ═══ */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 border border-gray-200 shadow-sm"
        >
          <h3 className="font-bold text-gray-900 mb-4">Programme Overview</h3>
          <div className="space-y-2">
            {!hasProgramme && (
              <p className="p-3 rounded-xl bg-gray-50 text-xs text-gray-400 text-center">
                No programme tasks configured.
              </p>
            )}
            {hasProgramme && phases.length === 0 && (
              <p className="p-3 rounded-xl bg-gray-50 text-xs text-gray-400 text-center">
                No programme phases configured.
              </p>
            )}
            {hasProgramme && phases.map((phase: any, i: number) => {
              const Icon = PHASE_ICONS[i % PHASE_ICONS.length];
              const isActive = currentDay >= phase.dayStart && currentDay <= phase.dayEnd;
              const isLocked = currentDay < phase.dayStart;
              return (
                <div key={phase.id ?? i} className={`flex items-center gap-3 p-3 rounded-xl ${
                  isActive ? 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' :
                  'bg-gray-50 text-gray-400'
                }`}>
                  <Icon className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-orange-500' : ''
                  }`} />
                  <div className="flex-1 min-w-0">
                    <span className={`text-sm font-semibold block ${isLocked ? 'text-gray-400' : ''}`}>{phase.name}</span>
                    <span className="text-[10px] font-medium text-gray-400">
                      Days {phase.dayStart}–{phase.dayEnd}
                    </span>
                  </div>
                  {isLocked && <Lock className="w-3 h-3 shrink-0" />}
                  {isActive && <ArrowRight className="w-3 h-3 shrink-0 text-orange-500" />}
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-2">
        {/* ═══ Today's Tasks ═══ */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 border border-gray-200 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5">
            <h3 className="font-bold text-gray-900 text-sm sm:text-base">Today's Tasks</h3>
            {hasProgramme && (
              <span className="text-[11px] sm:text-xs font-bold text-gray-400 whitespace-nowrap shrink-0">Day {currentDay}</span>
            )}
          </div>
          {todayTasks.length === 0 ? (
            <p className="p-3 bg-gray-50 rounded-xl text-xs text-gray-400">
              No outstanding tasks right now.
            </p>
          ) : (
            <div className="space-y-3">
              {todayTasks.map((task: any, i: number) => (
                <div key={task.id ?? i} className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 bg-gray-50 rounded-xl sm:rounded-2xl">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    i === 0 ? 'bg-orange-500 text-white' : 'bg-gray-200 text-gray-500'
                  }`}>
                    <span className="text-sm font-bold">{i + 1}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-900 text-sm leading-tight break-words">{task.title}</p>
                    <p className="text-xs text-gray-400 mt-0.5 leading-tight">{taskTiming(task)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* ═══ Support ═══ */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 border border-gray-200 shadow-sm"
        >
          <h3 className="font-bold text-gray-900 text-sm sm:text-base mb-4 sm:mb-5">Support</h3>
          <div className="grid grid-cols-1 gap-3">
            <button className="flex items-center gap-3 p-3 sm:p-4 bg-orange-50 rounded-xl sm:rounded-2xl hover:bg-orange-100 transition-colors text-left group">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center shrink-0">
                <User className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 text-sm leading-tight">Assigned Agent</p>
                <p className="text-xs text-gray-400 leading-tight">Your dedicated agent</p>
              </div>
            </button>
            <button className="flex items-center gap-3 p-3 sm:p-4 bg-orange-50 rounded-xl sm:rounded-2xl hover:bg-orange-100 transition-colors text-left group">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center shrink-0">
                <HeadphonesIcon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 text-sm leading-tight">Account Manager</p>
                <p className="text-xs text-gray-400 leading-tight">Book a session</p>
              </div>
            </button>
            <button className="flex items-center gap-3 p-3 sm:p-4 bg-orange-50 rounded-xl sm:rounded-2xl hover:bg-orange-100 transition-colors text-left group">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center shrink-0">
                <Briefcase className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 text-sm leading-tight">Consultant</p>
                <p className="text-xs text-gray-400 leading-tight">Specialist advice</p>
              </div>
            </button>
            <button className="flex items-center gap-3 p-3 sm:p-4 bg-orange-50 rounded-xl sm:rounded-2xl hover:bg-orange-100 transition-colors text-left group">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-gray-900 text-sm leading-tight">Invite Accountant</p>
                <p className="text-xs text-gray-400 leading-tight">For financial sections</p>
              </div>
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
