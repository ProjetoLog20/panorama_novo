import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { RvLideranca } from '@/types'

/**
 * Busca `rv_liderancas` uma única vez — tabela que `useRvApuracao` buscava
 * sozinho, sem guarda nenhuma (é o único fetch incondicional do hook, todos
 * os outros ~60 são ligados por flag `incluirX`). Páginas que montam
 * `useRvApuracao` várias vezes pro mesmo mês (Painel Geral da RV e Matriz da
 * RV, 7 setores cada) buscavam essa mesma tabela 7 vezes seguidas — busque
 * aqui uma vez e repasse via `liderancasPreCarregadas`.
 */
export function useRvLiderancas() {
  const [liderancas, setLiderancas] = useState<RvLideranca[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let ativo = true
    supabase.from('rv_liderancas').select('*').then(({ data }) => {
      if (!ativo) return
      setLiderancas((data as RvLideranca[]) ?? [])
      setLoading(false)
    })
    return () => { ativo = false }
  }, [])

  return { liderancas, loading }
}
