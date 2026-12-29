import { useEffect, useRef, useState } from 'react'
import { Loader2, Upload, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { apiClient } from '../../services/api'
import ImageCropModal, { dataUrlToFile } from '../ImageCropModal'
import type { FoundationalQuestion } from '../../services/foundational-programme/types'

interface Props {
  question: FoundationalQuestion
  value: unknown
  onChange: (value: unknown) => void
  disabled?: boolean
  error?: string | null
  key?: string | number
}

const inputClass =
  'w-full px-3.5 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 disabled:bg-gray-50 disabled:text-gray-500'

export default function DynamicQuestionField({ question, value, onChange, disabled, error }: Props) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const [cropFiles, setCropFiles] = useState<File[]>([])
  const [cropIndex, setCropIndex] = useState(0)
  const [cropResults, setCropResults] = useState<File[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const validation = (question.validation ?? {}) as Record<string, unknown>
  const options = question.options ?? []

  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc)
    }
  }, [cropSrc])

  const isCroppableImage = (file: File) =>
    file.type.startsWith('image/') && !['image/gif', 'image/svg+xml'].includes(file.type)

  const uploadResolvedFiles = async (files: File[]) => {
    if (files.length === 0) return
    setUploading(true)
    setUploadError(null)
    try {
      const existing = Array.isArray(value)
        ? (value as string[])
        : typeof value === 'string' && value
          ? [value]
          : []
      const uploaded: string[] = []
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        const res = await apiClient.post('/upload/document', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        const payload = res.data?.data ?? res.data
        const url = payload?.url ?? payload?.secure_url ?? payload?.fileUrl ?? payload?.data?.url
        if (!url) throw new Error('Upload did not return a file URL')
        uploaded.push(String(url))
      }
      const maxFiles = typeof validation.maxFiles === 'number' ? validation.maxFiles : 5
      onChange([...existing, ...uploaded].slice(0, maxFiles))
    } catch (err: any) {
      setUploadError(
        err?.response?.data?.message || err?.message || 'Could not upload the file. Try again.',
      )
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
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
      void uploadResolvedFiles(nextResults)
      return
    }
    setCropFiles(files)
    setCropIndex(cursor)
    setCropResults(nextResults)
    setCropSrc(URL.createObjectURL(files[cursor]))
  }

  const uploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const list = Array.from(files)
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!list.some(isCroppableImage)) {
      void uploadResolvedFiles(list)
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
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const croppableCount = cropFiles.filter(isCroppableImage).length
  const currentCroppableNumber =
    cropFiles.slice(0, cropIndex + 1).filter(isCroppableImage).length

  const ratingMin = typeof validation.min === 'number' ? validation.min : 1
  const ratingMax = typeof validation.max === 'number' ? validation.max : 5
  const ratingSteps = Array.from({ length: Math.max(0, ratingMax - ratingMin + 1) }, (_, i) => ratingMin + i)

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-bold text-gray-900">
        {question.label}
        {question.requiredEffective && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {question.helpText && <p className="text-xs text-gray-500">{question.helpText}</p>}

      {(question.questionType === 'SHORT_TEXT' || question.questionType === 'URL' || question.questionType === 'DATE' || question.questionType === 'NUMBER') && (
        <input
          type={
            question.questionType === 'DATE'
              ? 'date'
              : question.questionType === 'NUMBER'
                ? 'number'
                : question.questionType === 'URL'
                  ? 'url'
                  : 'text'
          }
          disabled={disabled}
          placeholder={question.placeholder ?? (question.questionType === 'URL' ? 'https://…' : undefined)}
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(e) => {
            if (question.questionType === 'NUMBER') {
              const raw = e.target.value
              onChange(raw === '' ? undefined : Number(raw))
            } else {
              onChange(e.target.value)
            }
          }}
          className={inputClass}
        />
      )}

      {question.questionType === 'LONG_TEXT' && (
        <textarea
          rows={4}
          disabled={disabled}
          placeholder={question.placeholder ?? undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass}
        />
      )}

      {question.questionType === 'YES_NO' && (
        <div className="flex gap-2">
          {[true, false].map((optionValue) => (
            <button
              key={String(optionValue)}
              type="button"
              disabled={disabled}
              onClick={() => onChange(optionValue)}
              className={cn(
                'flex-1 py-2.5 rounded-xl border text-sm font-bold transition-all',
                value === optionValue
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
              )}
            >
              {optionValue ? 'Yes' : 'No'}
            </button>
          ))}
        </div>
      )}

      {question.questionType === 'DROPDOWN' && (
        <select
          disabled={disabled}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || undefined)}
          className={inputClass}
        >
          <option value="">Select an option…</option>
          {options.map((option) => (
            <option key={option.id} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}

      {(question.questionType === 'SINGLE_CHOICE' || question.questionType === 'CONDITIONAL_CHOICE') && (
        <div className="space-y-2">
          {options.map((option) => {
            const selected = value === option.value
            return (
              <button
                key={option.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(option.value)}
                className={cn(
                  'w-full flex items-center gap-3 p-3 rounded-xl border text-left text-sm font-medium transition-all',
                  selected
                    ? 'border-orange-500 bg-orange-50 text-orange-900'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
                )}
              >
                <span
                  className={cn(
                    'w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0',
                    selected ? 'border-orange-600' : 'border-gray-300',
                  )}
                >
                  {selected && <span className="w-2 h-2 rounded-full bg-orange-600" />}
                </span>
                {option.label}
              </button>
            )
          })}
        </div>
      )}

      {question.questionType === 'MULTI_CHOICE' && (
        <div className="space-y-2">
          {options.map((option) => {
            const current = Array.isArray(value) ? (value as string[]) : []
            const selected = current.includes(option.value)
            return (
              <button
                key={option.id}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onChange(
                    selected
                      ? current.filter((item) => item !== option.value)
                      : [...current, option.value],
                  )
                }
                className={cn(
                  'w-full flex items-center gap-3 p-3 rounded-xl border text-left text-sm font-medium transition-all',
                  selected
                    ? 'border-orange-500 bg-orange-50 text-orange-900'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300',
                )}
              >
                <span
                  className={cn(
                    'w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 text-[10px] font-black',
                    selected ? 'border-orange-600 bg-orange-600 text-white' : 'border-gray-300',
                  )}
                >
                  {selected ? '✓' : ''}
                </span>
                {option.label}
              </button>
            )
          })}
        </div>
      )}

      {question.questionType === 'RATING' && (
        <div className="flex flex-wrap gap-2">
          {ratingSteps.map((step) => {
            const selected = Number(value) === step
            return (
              <button
                key={step}
                type="button"
                disabled={disabled}
                onClick={() => onChange(step)}
                className={cn(
                  'w-10 h-10 rounded-xl border text-sm font-bold transition-all',
                  selected
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
                )}
              >
                {step}
              </button>
            )
          })}
        </div>
      )}

      {question.questionType === 'FILE_UPLOAD' && (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            disabled={disabled || uploading}
            onChange={(e) => uploadFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 disabled:opacity-60"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Uploading…' : 'Upload file(s)'}
          </button>
          {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
          {Array.isArray(value) && value.length > 0 && (
            <div className="space-y-1">
              {(value as string[]).map((url) => (
                <div
                  key={url}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 border border-gray-200 text-xs"
                >
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-blue-600 hover:underline"
                  >
                    {url.split('/').pop() || url}
                  </a>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange((value as string[]).filter((item) => item !== url))
                      }
                      className="text-gray-400 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

      <ImageCropModal
        open={Boolean(cropSrc)}
        imageSrc={cropSrc ?? ''}
        title={
          croppableCount > 1
            ? `Crop image (${currentCroppableNumber} of ${croppableCount})`
            : 'Crop image'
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
