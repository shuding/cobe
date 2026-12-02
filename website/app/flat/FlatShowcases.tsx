'use client'

import { useState } from 'react'
import { Showcases } from '../components'

export function FlatShowcases() {
  const [flatten, setFlatten] = useState(0)
  const [arcProgress, setArcProgress] = useState(1)

  return (
    <div className='page'>
      <Showcases
        flatten={flatten}
        arcProgress={arcProgress}
        wide
        autoplay={false}
      />
      <div className='flat-sliders'>
        <div className='playground-control'>
          <label>
            flatten <code>{flatten.toFixed(2)}</code>
          </label>
          <input
            type='range'
            min='0'
            max='1'
            step='0.01'
            value={flatten}
            onChange={(e) => setFlatten(parseFloat(e.target.value))}
          />
        </div>
        <div className='playground-control'>
          <label>
            arc progress <code>{arcProgress.toFixed(2)}</code>
          </label>
          <input
            type='range'
            min='0'
            max='1'
            step='0.01'
            value={arcProgress}
            onChange={(e) => setArcProgress(parseFloat(e.target.value))}
          />
        </div>
      </div>
    </div>
  )
}
