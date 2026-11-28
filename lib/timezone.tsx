"use client"

import { useState, useEffect } from "react"
import { safeSetInterval } from "@/hooks/use-safe-interval"

const BRT = "America/Sao_Paulo"

export function fmtDateTimeBRT(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: BRT,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function fmtDateBRT(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: BRT })
}

export function fmtTimeBRT(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { timeZone: BRT, hour: "2-digit", minute: "2-digit", second: "2-digit" })
}

export function nowBRT() {
  return new Date().toLocaleString("pt-BR", { timeZone: BRT })
}

export function nowBRTHour() {
  return Number(
    new Date().toLocaleString("en-US", { timeZone: BRT, hour: "numeric", hour12: false })
  )
}

export function BRTClock() {
  const [time, setTime] = useState("")

  useEffect(() => {
    const update = () => {
      setTime(
        new Date().toLocaleString("pt-BR", {
          timeZone: BRT,
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      )
    }
    update()
    const stopInterval = safeSetInterval(update, 15000)
    return () => stopInterval()
  }, [])

  return (
    <div className="hidden items-center gap-1.5 text-xs text-muted-foreground tabular-nums md:flex" title="Horário de Brasília">
      <span>{time}</span>
      <span className="text-muted-foreground/70">Brasília</span>
    </div>
  )
}
