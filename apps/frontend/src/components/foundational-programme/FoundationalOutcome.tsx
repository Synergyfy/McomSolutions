import { Link } from 'react-router-dom'
import { ArrowRight, Award, BookOpen, CheckCircle2, Clock, GraduationCap, LifeBuoy, Sparkles } from 'lucide-react'
import {
  useFoundationalRecommendations,
  useFoundationalResults,
} from '../../services/foundational-programme/hooks'
import { cn } from '../../lib/utils'

export default function FoundationalOutcome() {
  const { data: resultsRes, isLoading: resultsLoading } = useFoundationalResults()
  const { data: recsRes, isLoading: recsLoading } = useFoundationalRecommendations()
  const results = resultsRes?.data
  const recommendations = recsRes?.data

  if (resultsLoading || recsLoading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-gray-400">
        <Clock className="w-5 h-5 animate-pulse" /> Loading your outcome…
      </div>
    )
  }
  if (!results) {
    return (
      <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center">
        <GraduationCap className="w-10 h-10 text-orange-500 mx-auto" />
        <h2 className="mt-3 text-lg font-bold text-gray-900">No programme outcome yet</h2>
        <p className="text-sm text-gray-500 mt-1">Your assessment results and recommendations will appear here.</p>
        <Link to="/dashboard/foundational" className="mt-3 inline-block text-sm font-bold text-orange-600">
          Back to programme
        </Link>
      </div>
    )
  }

  const completed = results.enrolment.status === 'COMPLETED'
  const primary = recommendations?.recommendations.find((rec) => rec.isPrimary) ?? recommendations?.recommendations[0]

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-br from-orange-600 via-amber-600 to-orange-700 text-white p-6 sm:p-8 shadow-xl">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" /> Programme outcome
        </span>
        <h1 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight">
          {completed ? 'Congratulations — programme complete' : 'Your progress and results'}
        </h1>
        <p className="mt-1.5 text-sm text-orange-50/90 max-w-2xl">
          {completed
            ? `You completed the ${results.enrolment.programmeName} (${results.enrolment.optionName})${
                results.enrolment.earlyCompletion ? ' ahead of schedule' : ''
              }. Your history and recommendations stay available here.`
            : `${results.enrolment.programmeName} · ${results.enrolment.progressPercent}% complete. Complete the remaining activities to unlock your final outcome.`}
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-xs font-semibold">
          <span className="px-2.5 py-1 rounded-full bg-white/15">
            Progress {results.enrolment.progressPercent}%
          </span>
          {results.enrolment.completedAt && (
            <span className="px-2.5 py-1 rounded-full bg-white/15">
              Completed {new Date(results.enrolment.completedAt).toLocaleDateString()}
            </span>
          )}
          {results.enrolment.finalReviewStatus && (
            <span className="px-2.5 py-1 rounded-full bg-white/15">
              Final review: {results.enrolment.finalReviewStatus.replace(/_/g, ' ')}
            </span>
          )}
        </div>
      </div>

      {results.assessmentResults.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
          <h2 className="font-bold text-gray-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-orange-600" /> Assessment results
          </h2>
          {results.assessmentResults.map((assessment) => (
            <div key={assessment.id} className="rounded-xl border border-gray-100 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-gray-900">{assessment.activityTitle || 'Assessment'}</p>
                  <p className="text-[11px] text-gray-400">
                    Computed {new Date(assessment.computedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-black text-gray-900">{assessment.percent ?? 0}%</p>
                  {assessment.resultCategory && (
                    <p className="text-[11px] font-bold text-orange-600">{assessment.resultCategory}</p>
                  )}
                </div>
              </div>
              {assessment.categories && (
                <div className="space-y-2.5">
                  {Object.entries(assessment.categories).map(([key, category]) => (
                    <div key={key}>
                      <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
                        <span className="font-semibold capitalize">{key.replace(/_/g, ' ')}</span>
                        <span className="font-bold">
                          {category.percent}%{category.band ? ` · ${category.band}` : ''}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-orange-500"
                          style={{ width: `${Math.min(100, category.percent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-gray-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-orange-600" /> Your recommended next steps
          </h2>
          {primary && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">Primary</span>
          )}
        </div>
        {(!recommendations || recommendations.recommendations.length === 0) && (
          <p className="text-sm text-gray-500">
            Recommendations are generated once you complete the final assessment or programme. You can also view your progress while you continue.
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recommendations?.recommendations.map((rec) => (
            <div
              key={rec.id}
              className={cn(
                'rounded-2xl border p-4 space-y-2',
                rec.isPrimary ? 'border-orange-300 bg-orange-50/50' : 'border-gray-200',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {rec.outcomeType.replace(/_/g, ' ')}
                </span>
                {rec.isPrimary && <CheckCircle2 className="w-4 h-4 text-orange-600" />}
              </div>
              {rec.targetAccessPlan && (
                <>
                  <h3 className="font-bold text-gray-900">{rec.targetAccessPlan.name}</h3>
                  <p className="text-xs text-gray-500">{rec.targetAccessPlan.description}</p>
                  <p className="text-sm font-black text-gray-900">
                    £{Number(rec.targetAccessPlan.price).toFixed(2)} · {rec.targetAccessPlan.durationDays} days
                  </p>
                </>
              )}
              {rec.targetMembershipPlan && (
                <>
                  <h3 className="font-bold text-gray-900">
                    {rec.targetMembershipPlan.name}
                    {rec.targetMembershipPlan.tier ? ` · ${rec.targetMembershipPlan.tier.replace('ProPlus', 'Pro+')}` : ''}
                  </h3>
                  <p className="text-xs text-gray-500">{rec.targetMembershipPlan.description}</p>
                  <p className="text-sm font-black text-gray-900">
                    £{Number(rec.targetMembershipPlan.price).toFixed(2)}
                    {rec.targetMembershipPlan.durationDays ? ` · ${rec.targetMembershipPlan.durationDays} days` : ''}
                  </p>
                </>
              )}
              {rec.message && <p className="text-xs text-gray-600">{rec.message}</p>}
              <div className="pt-1">
                {rec.targetAccessPlan && (
                  <Link
                    to="/dashboard/access-passes"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-700 hover:underline"
                  >
                    View access pass <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                {rec.targetMembershipPlan && (
                  <Link
                    to="/dashboard/memberships"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-700 hover:underline"
                  >
                    View membership <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                {['REFER_REVIEW', 'TRAINING_SUPPORT'].includes(rec.outcomeType) && (
                  <Link
                    to="/dashboard/support"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-700 hover:underline"
                  >
                    <LifeBuoy className="w-3.5 h-3.5" /> Contact support
                  </Link>
                )}
              </div>
              <p className="text-[10px] text-gray-400">
                Recommendations are suggestions only — purchase through the existing checkout to activate access.
              </p>
            </div>
          ))}
        </div>
      </div>

      <Link
        to="/dashboard/foundational"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900"
      >
        Back to programme overview
      </Link>
    </div>
  )
}
