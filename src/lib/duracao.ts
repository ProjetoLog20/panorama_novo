/**
 * Acima disso, um número não pode ser fração de dia válida pra nenhuma
 * duração deste app (seriam mais de 10 dias) — só pode ser um número "puro"
 * já em minutos (ver `parseDuracaoParaMinutos`). TMV e Tempo de Rendição
 * (RV de Empurrada) passam rotineiramente de 24h — ex: TMV de 42:18 vem do
 * Excel como serial 1,7625 (1,7625 dia) — então o limite não pode ser 1
 * (24h), só bem acima de qualquer duração real esperada aqui.
 */
const LIMITE_DIAS_FRACAO_VALIDA = 10

/**
 * Duração no formato "HH:MM" ou "HH:MM:SS" (ex: "01:40" = 1h40min) → minutos
 * totais (100). Célula Excel formatada como hora vem como fração do dia
 * (serial: 1 = 24h, ex: 0,05625 = 01:21; 1,7625 = 42:18), também convertida
 * pra minutos. Compartilhado entre o parser de resultado do BI
 * (armazem-resultado-parser) e os cards de meta (TMA).
 *
 * Algumas planilhas (import da Reunião Resultados) vêm com a célula de
 * RESULT sem formatação de hora — um número "puro" já em minutos (ex: 141 =
 * 02:21), não a fração do dia. Um valor acima de `LIMITE_DIAS_FRACAO_VALIDA`
 * nunca é uma fração de dia válida (seriam mais de 10 dias de duração), então
 * nesse caso já está em minutos — sem multiplicar por 1440. Sem essa
 * distinção, esse número puro virava uma duração absurda (141 → "3384:00" em
 * vez de "02:21"). O limite não é 1 (24h) de propósito: TMV/Tempo de
 * Rendição são durações reais que passam de 24h (ex: 1,7625 = 42:18) e
 * continuam sendo fração de dia válida — só um valor bem maior (dezenas a
 * centenas, como 141 ou 130) é implausível como duração e aí sim é número
 * puro.
 */
export function parseDuracaoParaMinutos(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return raw < LIMITE_DIAS_FRACAO_VALIDA ? Math.round(raw * 24 * 60 * 100) / 100 : Math.round(raw * 100) / 100
  }
  const str = String(raw ?? '').trim()
  if (str === '') return null
  const partes = str.split(':').map(p => p.trim())
  if (partes.length < 2 || partes.some(p => p === '' || Number.isNaN(Number(p)))) return null
  const [h, m, s = '0'] = partes
  return Math.round((Number(h) * 60 + Number(m) + Number(s) / 60) * 100) / 100
}

/** Minutos totais (100) → "HH:MM" (ou "HH:MM:SS" se sobrar fração de segundo). */
export function formatarMinutosComoDuracao(totalMinutos: number): string {
  const totalSegundos = Math.round(totalMinutos * 60)
  const horas = Math.floor(totalSegundos / 3600)
  const minutos = Math.floor((totalSegundos % 3600) / 60)
  const segundos = totalSegundos % 60
  const hh = String(horas).padStart(2, '0')
  const mm = String(minutos).padStart(2, '0')
  return segundos === 0 ? `${hh}:${mm}` : `${hh}:${mm}:${String(segundos).padStart(2, '0')}`
}
