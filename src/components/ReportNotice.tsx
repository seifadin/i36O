import { type ReactNode, useMemo } from 'react'
import Dialog from '@/components/Dialog'
import { copyAndEmailReport, copyAndEmailText, resolveFeedbackMailto } from '@/lib/feedbackReport'
import { APP } from '@i360/locales'

interface Props {
  open: boolean
  title: string
  message: string
  subject: string
  details: string
  // A report written earlier, its context included (an error kept in lib/errorLog.ts): sent as it is.
  report?: string
  // More under the message, scrolling when long (an error's full report, RecentErrors.tsx).
  children?: ReactNode
  onClose: () => void
}

// A Dialog with an optional "report this problem" action — shared by the OTA
// rollback notice (App.tsx) and the data-loading error (LoadFailureNotice, below). The
// action appears only when a feedback address exists; it copies + opens the
// pre-filled email synchronously inside the tap (ARCHITECTURE.md §6), then closes.
export default function ReportNotice({ open, title, message, subject, details, report, children, onClose }: Props) {
  // Resolved only while open: it reads storage and may parse the full cache.
  const canReport = useMemo(() => open && resolveFeedbackMailto() !== null, [open])
  return (
    <Dialog
      open={open}
      title={title}
      message={message}
      onClose={onClose}
      secondaryAction={
        canReport
          ? { label: APP.ar.report, onClick: () => { if (report) copyAndEmailText(subject, report); else copyAndEmailReport(subject, details); onClose() } }
          : undefined
      }
    >
      {children}
    </Dialog>
  )
}

// The data-loading failure's details, with the report action: opened from the grid's notice
// (ScienceGrid.tsx) and from the bottom bar's data sign while the saved copy is shown (OSRow.tsx).
export function LoadFailureNotice({ failure, open, onClose }: { failure: { message: string; detail: string }; open: boolean; onClose: () => void }) {
  return (
    <ReportNotice
      open={open}
      title={APP.ar.loadError}
      message={failure.message}
      subject={APP.ar.reportDataLoad}
      details={`${failure.message}\n\n${failure.detail}`}
      onClose={onClose}
    />
  )
}
