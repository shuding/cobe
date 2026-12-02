'use client'

import { useState } from 'react'
import { Showcases } from '../components'

export function FlatShowcases() {
  const [flatten, setFlatten] = useState(0)

  return (
    <div className='page'>
      <Showcases flatten={flatten} wide />
      <div className='playground-control flat-slider'>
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
    </div>
  )
}
