import type { Metadata } from 'next'
import { FlatShowcases } from './FlatShowcases'

export const metadata: Metadata = { title: 'Flat' }

export default function FlatPage() {
  return <FlatShowcases />
}
