import { useMemo, useState } from 'react'
import Dialog from '@/components/Dialog'
import ReportNotice from '@/components/ReportNotice'
import { EmptyState, ListItem } from '@/components/shared'
import { type ErrorKind, type LoggedError, recentErrors, shortTime } from '@/lib/errorLog'
import { APP } from '@i360/locales'

const T = APP.ar
const KIND: Record<ErrorKind, string> = { rollback: T.errorRollback, dataLoad: T.errorDataLoad, crash: T.errorCrash, unexpected: T.errorUnexpected }

// «الأخطاء الأخيرة», from the bar's ⋮ (OSRow.tsx): the errors this device kept (lib/errorLog.ts),
// newest first, each a two-line row — what happened, then when and on which version, small and muted
// (`yyyy-mm-dd hh:mm · version`: its date and time in the numerals chosen, its version as written).
// A tap opens that error's report as it was kept, with the report button; none, one line saying so.
export default function RecentErrors({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Read each time it opens.
  const errors = useMemo(() => (open ? recentErrors() : []), [open])
  const [shown, setShown] = useState<LoggedError | null>(null)
  return (
    <>
      <Dialog open={open} title={T.recentErrors} onClose={onClose}>
        {errors.length === 0 ? <EmptyState>{T.noRecentErrors}</EmptyState> : errors.map((e, i) => (
          <ListItem key={i} onClick={() => { onClose(); setShown(e) }}>
            <span className="flex flex-col items-start">
              <span>{KIND[e.kind]}</span>
              <span className="text-sm text-brand-muted" dir="ltr">
                {shortTime(e.time)} · <span data-i360-digits="keep">{e.version}</span>
              </span>
            </span>
          </ListItem>
        ))}
      </Dialog>
      <ReportNotice
        open={!!shown}
        title={shown ? KIND[shown.kind] : ''}
        message={shown && shown.message !== KIND[shown.kind] ? shown.message : ''}   // not its title again
        subject={shown?.subject ?? ''}
        details=""
        report={shown?.report}
        onClose={() => setShown(null)}
      >
        {/* The app's own font (a monospace one parts the Arabic letters), its lines as kept; selectable,
            so it can be copied by hand where there's no report button (no feedback address known). */}
        {shown && <div dir="ltr" className="select-text whitespace-pre-wrap break-words text-start text-sm" data-i360-digits="keep">{shown.report}</div>}
      </ReportNotice>
    </>
  )
}
