import type { FoundationalQuestion } from '../../services/foundational-programme/types'
import DynamicQuestionField from './DynamicQuestionField'

interface Props {
  questions: FoundationalQuestion[]
  answers: Record<string, unknown>
  onChange: (questionKey: string, value: unknown) => void
  disabled?: boolean
  fieldErrors?: Record<string, string>
  key?: string | number
}

export default function ActivityRenderer({
  questions,
  answers,
  onChange,
  disabled,
  fieldErrors = {},
}: Props) {
  const visibleQuestions = questions
    .filter((question) => question.visible !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder)

  if (visibleQuestions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-5 text-center text-sm text-gray-500">
        This activity has no questions to complete — use the submission or evidence section below.
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {visibleQuestions.map((question) => (
        <DynamicQuestionField
          key={question.id}
          question={question}
          value={answers[question.questionKey]}
          onChange={(value) => onChange(question.questionKey, value)}
          disabled={disabled}
          error={fieldErrors[question.questionKey] ?? null}
        />
      ))}
    </div>
  )
}
