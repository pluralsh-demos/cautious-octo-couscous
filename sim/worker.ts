import { runBatchInline, type Batch } from './pool'

process.on('message', (batch: Batch) => {
  try {
    process.send!({ logs: runBatchInline(batch) })
  } catch (err) {
    process.send!({ error: err instanceof Error ? err.stack ?? err.message : String(err) })
  }
})
