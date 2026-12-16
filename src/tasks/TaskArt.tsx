import { memo } from 'react'
import { drawTask } from '../print/blocks'
import { contentWidth } from '../print/duplex'
import { Marks } from '../print/Preview'
import type { Task } from './schema'

export const TaskArt = memo(function TaskArt({ task }: { task: Task }) {
  const width = contentWidth(false)
  const { drawing, height } = drawTask(task, width, (text, size) => text.length * size * .58)
  return <svg className="task-art" viewBox={[-2, -2, width + 4, height + 4].join(' ')}
    role="img" aria-label={task.prompt}><Marks sheet={drawing} /></svg>
})
