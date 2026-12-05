'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// Eski manzil — yangi davomat sahifasiga yo'naltiriladi
export default function LegacyDirectorAttendance() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/dashboard/attendance')
  }, [router])
  return null
}
