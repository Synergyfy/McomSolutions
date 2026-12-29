import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  Upload,
} from 'lucide-react'
import {
  useFoundationalActivity,
  useLaunchExternal,
  useSaveDraft,
  useStartActivity,
  useSubmitActivity,
  useSubmitEvidence,
} from '../../services/foundational-programme/hooks'
import { apiClient } from '../../services/api'
import ImageCropModal, { dataUrlToFile } from '../ImageCropModal'
import ActivityRenderer from './ActivityRenderer'
import type { FoundationalActivityStatus } from '../../services/foundational-programme/types'

const STATUS_LABEL: Record<string, string> = {
  LOCKED: 'Locked',
  AVAILABLE: 'Available',
  IN_PROGRESS: 'In progress',
  SUBMITTED: 'Submitted',
  AWAITING_VERIFICATION: 'Awaiting verification',
  CHANGES_REQUESTED: 'Changes requested',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  OVERDUE: 'Overdue',
  EXEMPTED: 'Exempted',
  CANCELLED: 'Cancelled',
}

interface Props {
  activityId: string
}

export default function FoundationalActivityDetail({ activityId }: Props) {
  const queryClient = useQueryClient()
  const { data: res, isLoading, error, refetch } = useFoundationalActivity(activityId)
  const detail = res?.data
  const startActivity = useStartActivity()
  const saveDraft = useSaveDraft(activityId)
  const submitActivity = useSubmitActivity(activityId)
  const submitEvidence = useSubmitEvidence(activityId)
  const launchExternal = useLaunchExternal(activityId)

  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const answersRef = useRef<Record<string, unknown>>({})
  const [initializedId, setInitializedId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([])
  const [textResponse, setTextResponse] = useState('')
  const [externalReference, setExternalReference] = useState('')
  const [uploading, setUploading] = useState(false)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [cropFiles, setCropFiles] = useState<File[]>([])
  const [cropIndex, setCropIndex] = useState(0)
  const [cropResults, setCropResults] = useState<File[]>([])
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!detail || initializedId === detail.activity.id) return
    const source =
      detail.draftAnswers && Object.keys(detail.draftAnswers).length > 0
        ? detail.draftAnswers
        : detail.latestSubmission?.answers &&
            ['CHANGES_REQUESTED', 'REJECTED'].includes(detail.progress.status)
          ? (detail.latestSubmission.answers as Record<string, unknown>)
          : {}
    answersRef.current = source ?? {}
    setAnswers(source ?? {})
    const latest = detail.latestSubmission
    const resubmitting = ['CHANGES_REQUESTED', 'REJECTED'].includes(detail.progress.status)
    setEvidenceUrls(latest && resubmitting && Array.isArray(latest.evidenceUrls) ? latest.evidenceUrls : [])
    setTextResponse(latest && resubmitting ? latest.textResponse ?? '' : '')
    setExternalReference(latest && resubmitting ? latest.externalReference ?? '' : '')
    setInitializedId(detail.activity.id)
    setDirty(false)
    setErrorMessage(null)
    setFieldErrors({})
  }, [detail, initializedId])

  const status: FoundationalActivityStatus | undefined = detail?.progress.status
  const canEdit = Boolean(detail?.allowedActions.canSubmit && !detail.isLocked)
  const hasQuestions = (detail?.questions?.length ?? 0) > 0
  const config = (detail?.activity.config ?? {}) as Record<string, unknown>
  const externalUrl =
    (typeof config.externalUrl === 'string' && config.externalUrl) ||
    (typeof config.url === 'string' && config.url) ||
    null
  const evidenceRequired =
    detail?.activity.completionMethod === 'EVIDENCE' || config.evidenceRequired === true
  const activityResources = useMemo(() => {
    const raw = config.resources
    if (!Array.isArray(raw)) return [] as Array<{ label: string; url: string }>
    return raw
      .map((item: any) => {
        if (typeof item === 'string') return { label: item, url: item }
        const url = typeof item?.url === 'string' ? item.url : ''
        const label = typeof item?.label === 'string' && item.label ? item.label : url
        return { label, url }
      })
      .filter((item) => /^https?:\/\//i.test(item.url))
  }, [config.resources])
  const hasFileUploadQuestion = (detail?.questions ?? []).some(
    (question) => question.questionType === 'FILE_UPLOAD',
  )
  const isDocumentSubmission = detail?.activity.activityType === 'DOCUMENT_SUBMISSION'
  const showEvidenceSection = Boolean(
    detail &&
      (detail.activity.deliveryLocation !== 'CHS' ||
        isDocumentSubmission ||
        evidenceRequired ||
        hasFileUploadQuestion ||
        evidenceUrls.length > 0),
  )
  const isLateSubmissionBlocked = Boolean(
    detail &&
      detail.progress.dueAt &&
      new Date(detail.progress.dueAt).getTime() < Date.now() &&
      detail.activity.allowLateSubmission === false &&
      !['COMPLETED', 'EXEMPTED', 'CANCELLED', 'AWAITING_VERIFICATION', 'SUBMITTED'].includes(
        detail.progress.status,
      ),
  )

  const parseServerError = (err: any, fallback: string) => {
    const body = err?.response?.data
    if (Array.isArray(body?.errors)) {
      const map: Record<string, string> = {}
      for (const item of body.errors) {
        const text = String(item)
        const idx = text.indexOf(':')
        if (idx > 0) {
          const key = text.slice(0, idx).trim()
          map[key] = text.slice(idx + 1).trim()
        } else {
          map._form = map._form ? `${map._form}; ${text}` : text
        }
      }
      setFieldErrors(map)
      return map._form || body?.message || fallback
    }
    const raw = body?.message
    return Array.isArray(raw) ? raw.join(', ') : raw || err?.message || fallback
  }

  const updateAnswer = (questionKey: string, value: unknown) => {
    const next = { ...answersRef.current, [questionKey]: value }
    if (value === undefined || value === null || value === '') delete next[questionKey]
    answersRef.current = next
    setAnswers(next)
    setDirty(true)
    setSuccessMessage(null)
    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      const latest = { ...answersRef.current }
      if (!detail?.allowedActions.canSaveDraft) return
      saveDraft.mutate(latest, {
        onSuccess: () => {
          setDirty(false)
          setLastSavedAt(new Date().toLocaleTimeString())
        },
      })
    }, 900)
  }

  const handleStart = async () => {
    setErrorMessage(null)
    try {
      await startActivity.mutateAsync(activityId)
      await refetch()
    } catch (err: any) {
      setErrorMessage(parseServerError(err, 'Could not start this activity.'))
    }
  }

  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc)
    }
  }, [cropSrc])

  const isCroppableImage = (file: File) =>
    file.type.startsWith('image/') && !['image/gif', 'image/svg+xml'].includes(file.type)

  const uploadResolvedEvidenceFiles = async (files: File[]) => {
    if (files.length === 0) return
    setUploading(true)
    setErrorMessage(null)
    try {
      const uploaded: string[] = []
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        const uploadRes = await apiClient.post('/upload/document', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        const payload = uploadRes.data?.data ?? uploadRes.data
        const url = payload?.url ?? payload?.secure_url ?? payload?.fileUrl ?? payload?.data?.url
        if (!url) throw new Error('Upload did not return a URL')
        uploaded.push(String(url))
      }
      setEvidenceUrls((prev) => [...prev, ...uploaded].slice(0, 10))
    } catch (err: any) {
      setErrorMessage(err?.response?.data?.message || err?.message || 'Could not upload evidence.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const openCropAt = (files: File[], index: number, results: File[]) => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    let cursor = index
    const nextResults = [...results]
    while (cursor < files.length && !isCroppableImage(files[cursor])) {
      nextResults.push(files[cursor])
      cursor += 1
    }
    if (cursor >= files.length) {
      setCropSrc(null)
      setCropFiles([])
      setCropIndex(0)
      setCropResults([])
      void uploadResolvedEvidenceFiles(nextResults)
      return
    }
    setCropFiles(files)
    setCropIndex(cursor)
    setCropResults(nextResults)
    setCropSrc(URL.createObjectURL(files[cursor]))
  }

  const uploadEvidenceFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const list = Array.from(files)
    if (fileRef.current) fileRef.current.value = ''
    if (!list.some(isCroppableImage)) {
      void uploadResolvedEvidenceFiles(list)
      return
    }
    openCropAt(list, 0, [])
  }

  const cancelCropQueue = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropSrc(null)
    setCropFiles([])
    setCropIndex(0)
    setCropResults([])
    if (fileRef.current) fileRef.current.value = ''
  }

  const croppableCount = cropFiles.filter(isCroppableImage).length
  const currentCroppableNumber =
    cropFiles.slice(0, cropIndex + 1).filter(isCroppableImage).length

  const handleSubmit = async () => {
    setErrorMessage(null)
    setFieldErrors({})
    setSuccessMessage(null)
    setSubmitting(true)
    try {
      const isEvidenceFlow =
        evidenceRequired || (detail?.activity.deliveryLocation !== 'CHS' && !hasQuestions)
      const payload = {
        ...(hasQuestions ? { answers } : {}),
        ...(evidenceUrls.length > 0 ? { evidenceUrls } : {}),
        ...(textResponse.trim() ? { textResponse: textResponse.trim() } : {}),
        ...(externalReference.trim() ? { externalReference: externalReference.trim() } : {}),
      }
      const result: any = isEvidenceFlow && !hasQuestions
        ? await submitEvidence.mutateAsync(payload)
        : await submitActivity.mutateAsync(payload)
      const data = result?.data ?? {}
      if (data.status === 'COMPLETED') {
        setSuccessMessage('Activity completed!')
      } else if (data.status === 'CHANGES_REQUESTED' && data.passed === false) {
        setErrorMessage(data.feedback || 'Your score was below the pass mark. You can try again.')
      } else if (data.awaitingReview) {
        setSuccessMessage('Submitted — awaiting verification.')
      } else {
        setSuccessMessage('Submitted successfully.')
      }
      setDirty(false)
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ['foundational'] }),
      ])
    } catch (err: any) {
      setErrorMessage(parseServerError(err, 'Could not submit this activity.'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleLaunchExternal = async () => {
    setErrorMessage(null)
    try {
      const result: any = await launchExternal.mutateAsync()
      const url = result?.data?.url ?? result?.url
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
      await refetch()
    } catch (err: any) {
      setErrorMessage(parseServerError(err, 'Could not open the external activity.'))
    }
  }

  const latestFeedback = useMemo(() => {
    if (!detail?.latestSubmission?.reviewerNotes) return null
    if (!['CHANGES_REQUESTED', 'REJECTED'].includes(detail.progress.status)) return null
    return detail.latestSubmission.reviewerNotes
  }, [detail])

  if (isLoading) {
    return (
      <div className="py-16 flex items-center justify-center text-gray-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading activity…
      </div>
    )
  }
  if (error || !detail) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="text-sm font-semibold text-red-700">Activity not found or unavailable.</p>
        <Link to="/dashboard/foundational" className="mt-2 inline-block text-xs font-bold text-orange-600">
          Back to programme
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <Link
        to="/dashboard/foundational"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-gray-900"
      >
        <ArrowLeft className="w-4 h-4" /> Back to programme
      </Link>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
              {detail.activity.section.title} · {detail.activity.activityType.replace(/_/g, ' ')}
            </p>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 mt-1">{detail.activity.title}</h1>
            {detail.activity.description && (
              <p className="text-sm text-gray-500 mt-1">{detail.activity.description}</p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 shrink-0">
            {STATUS_LABEL[detail.progress.status] || detail.progress.status}
          </span>
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-gray-500">
          {detail.activity.estimatedMinutes ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> ~{detail.activity.estimatedMinutes} min
            </span>
          ) : null}
          {detail.progress.dueAt && (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Due {new Date(detail.progress.dueAt).toLocaleDateString()}
            </span>
          )}
          {detail.activity.isMandatory ? (
            <span className="text-red-600 font-semibold">Mandatory</span>
          ) : (
            <span>Optional</span>
          )}
          {detail.activity.allowLateSubmission === false && <span>No late submissions</span>}
        </div>

        {detail.activity.instructions && (
          <div className="rounded-xl bg-orange-50/60 border border-orange-100 p-4 text-sm text-gray-700 whitespace-pre-line">
            {detail.activity.instructions}
          </div>
        )}

        {activityResources.length > 0 && (
          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Resources
            </p>
            <ul className="space-y-1.5">
              {activityResources.map((resource) => (
                <li key={resource.url}>
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    {resource.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {detail.isLocked && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            This activity is locked. Complete the prerequisite activities to unlock it.
          </div>
        )}

        {isLateSubmissionBlocked && !detail.isLocked && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            The deadline for this activity has passed and late submissions are not allowed.
          </div>
        )}

        {latestFeedback && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
            <strong className="block text-xs uppercase tracking-wider mb-1">Reviewer feedback</strong>
            {latestFeedback}
          </div>
        )}

        {detail.progress.status === 'AWAITING_VERIFICATION' && (
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 text-sm text-sky-800 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Your submission is awaiting verification. You’ll be notified when it’s reviewed.
          </div>
        )}

        {detail.progress.status === 'COMPLETED' && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Completed{detail.progress.completedAt ? ` on ${new Date(detail.progress.completedAt).toLocaleDateString()}` : ''}.
            {detail.progress.score !== null && detail.progress.maxScore ? (
              <span className="font-bold">Score: {detail.progress.score}/{detail.progress.maxScore}</span>
            ) : null}
          </div>
        )}

        {detail.progress.status === 'EXEMPTED' && (
          <div className="rounded-xl bg-violet-50 border border-violet-200 p-4 text-sm text-violet-800">
            This activity was exempted{detail.progress.exemptReason ? `: ${detail.progress.exemptReason}` : ''}.
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            {successMessage}
          </div>
        )}

        {detail.allowedActions.canStart && (
          <button
            type="button"
            onClick={handleStart}
            disabled={startActivity.isPending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold disabled:opacity-60"
          >
            {startActivity.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Start activity
          </button>
        )}
      </div>

      {externalUrl && (detail.activity.deliveryLocation !== 'CHS' || detail.activity.activityType === 'LINK_ACTIVITY') && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-3">
          <h2 className="font-bold text-gray-900 text-sm">External activity</h2>
          <p className="text-xs text-gray-500">
            Opening the external link is logged for your record but never completes the activity — submit evidence or wait for verification to complete it.
          </p>
          <button
            type="button"
            onClick={handleLaunchExternal}
            disabled={!detail.allowedActions.canLaunchExternal || launchExternal.isPending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
          >
            {launchExternal.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
            Continue to external activity
          </button>
        </div>
      )}

      {(hasQuestions || detail.allowedActions.canSubmit) && !detail.isLocked && !['AWAITING_VERIFICATION', 'SUBMITTED'].includes(detail.progress.status) && detail.progress.status !== 'COMPLETED' && detail.progress.status !== 'EXEMPTED' && detail.progress.status !== 'CANCELLED' && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6 space-y-5">
          {hasQuestions ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-gray-900 text-sm">Your answers</h2>
                <span className="text-[11px] text-gray-400">
                  {dirty ? 'Saving draft…' : lastSavedAt ? `Draft saved ${lastSavedAt}` : ''}
                </span>
              </div>
              <ActivityRenderer
                questions={detail.questions}
                answers={answers}
                onChange={updateAnswer}
                disabled={!canEdit}
                fieldErrors={fieldErrors}
              />
            </>
          ) : (
            <div className="space-y-2">
              <label className="block text-sm font-bold text-gray-900">Your response</label>
              <textarea
                rows={4}
                value={textResponse}
                disabled={!canEdit}
                onChange={(e) => setTextResponse(e.target.value)}
                placeholder="Describe what you completed or add context for the reviewer…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 disabled:bg-gray-50"
              />
            </div>
          )}

          {showEvidenceSection && (
            <div className="space-y-3 border-t border-gray-100 pt-5">
              <h3 className="text-sm font-bold text-gray-900">
                Evidence {evidenceRequired && <span className="text-red-500">*</span>}
              </h3>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => uploadEvidenceFiles(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || !canEdit}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploading ? 'Uploading…' : 'Upload evidence'}
              </button>
              {evidenceUrls.length > 0 && (
                <div className="space-y-1.5">
                  {evidenceUrls.map((url) => (
                    <div key={url} className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-xs">
                      <a href={url} target="_blank" rel="noreferrer" className="truncate text-blue-600 hover:underline">
                        {url.split('/').pop() || url}
                      </a>
                      <button
                        type="button"
                        onClick={() => setEvidenceUrls((prev) => prev.filter((item) => item !== url))}
                        className="text-gray-400 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <input
                value={externalReference}
                onChange={(e) => setExternalReference(e.target.value)}
                placeholder="Reference number / certificate ID (optional)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-gray-100 pt-5">
            <p className="text-[11px] text-gray-400 flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Drafts save automatically.
            </p>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !canEdit}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {detail.progress.status === 'CHANGES_REQUESTED' || detail.progress.status === 'REJECTED'
                ? 'Resubmit'
                : 'Submit'}
            </button>
          </div>
        </div>
      )}

      {!detail.isLocked && detail.progress.status === 'AVAILABLE' && (
        <div className="text-center text-xs text-gray-400">
          You can start working now — draft answers save automatically.
        </div>
      )}

      <ImageCropModal
        open={Boolean(cropSrc)}
        imageSrc={cropSrc ?? ''}
        title={
          croppableCount > 1
            ? `Crop evidence image (${currentCroppableNumber} of ${croppableCount})`
            : 'Crop evidence image'
        }
        onCancel={cancelCropQueue}
        onSkip={() => {
          const original = cropFiles[cropIndex]
          if (original) openCropAt(cropFiles, cropIndex + 1, [...cropResults, original])
        }}
        onApply={(dataUrl) => {
          const cropped = dataUrlToFile(dataUrl)
          openCropAt(cropFiles, cropIndex + 1, [...cropResults, cropped])
        }}
      />
    </div>
  )
}
