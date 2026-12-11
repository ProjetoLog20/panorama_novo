import { describe, expect, it } from 'vitest'
import { negocioPorPrefixo, normalizarNomeUnidade, resolverUnidade, unidadeDivergenteNoArquivo } from './unidade-resolver'
import type { Unidade } from '@/types'

describe('normalizarNomeUnidade', () => {
  it('maiúsculas, sem acento, espaços colapsados', () => {
    expect(normalizarNomeUnidade('  Camaçari  ')).toBe('CAMACARI')
    expect(normalizarNomeUnidade('CDL   AS Camaçari')).toBe('CDL AS CAMACARI')
  })
})

describe('negocioPorPrefixo', () => {
  it('CDL vira ROTA, CDR vira ARM, o resto vira CONS', () => {
    expect(negocioPorPrefixo('CDL AS Camaçari')).toBe('ROTA')
    expect(negocioPorPrefixo('CDR Bahia')).toBe('ARM')
    expect(negocioPorPrefixo('Foz do Iguaçu')).toBe('CONS')
  })

  it('descarta um código numérico antes do prefixo (ex: "346 - CDL AS Camaçari", visto na planilha DEV PDV/DEV HL) — sem isso a linha caía em CONS e sumia da tela pra Camaçari', () => {
    expect(negocioPorPrefixo('346 - CDL AS Camaçari')).toBe('ROTA')
    expect(negocioPorPrefixo('346 CDL AS Camaçari')).toBe('ROTA')
    expect(negocioPorPrefixo('12 - CDR Bahia')).toBe('ARM')
  })
})

describe('resolverUnidade', () => {
  const unidades: Unidade[] = [
    { codigo: 'CAM', nome: 'Camaçari', nome_ginfo: null, apelidos: ['346 - CDL AS Camaçari', 'CDR Bahia'] } as Unidade,
  ]

  it('resolve por apelido cadastrado, mesmo com prefixo numérico', () => {
    expect(resolverUnidade('346 - CDL AS Camaçari', unidades)?.codigo).toBe('CAM')
  })

  it('não resolve nome fora da lista de apelidos/nome/código', () => {
    expect(resolverUnidade('Unidade Desconhecida', unidades)).toBeUndefined()
  })
})

describe('unidadeDivergenteNoArquivo', () => {
  const unidades: Unidade[] = [
    { id: '1', codigo: 'SALVADOR', nome: 'Salvador', nome_ginfo: null, data_entrada: null, apelidos: [] },
    { id: '2', codigo: 'ARACAJU', nome: 'Aracaju', nome_ginfo: null, data_entrada: null, apelidos: [] },
    { id: '3', codigo: 'FOZ', nome: 'Foz', nome_ginfo: null, data_entrada: null, apelidos: [] },
    { id: '4', codigo: 'DIADEMA', nome: 'Diadema', nome_ginfo: null, data_entrada: null, apelidos: [] },
    { id: '5', codigo: 'LONDRINA', nome: 'Londrina', nome_ginfo: null, data_entrada: null, apelidos: [] },
  ]

  it('acusa divergência quando o arquivo é de uma única outra unidade (automação renomeou errado)', () => {
    expect(unidadeDivergenteNoArquivo('ARACAJU ROTA', 'SALVADOR', unidades)).toBe('ARACAJU ROTA')
  })

  it('não acusa quando a unidade do arquivo bate com a do nome, mesmo com vários negócios da mesma unidade', () => {
    expect(unidadeDivergenteNoArquivo('FOZ ROTA, FOZ ARMAZEM, FOZ AS', 'FOZ', unidades)).toBeUndefined()
  })

  it('não acusa num consolidado de grupo/cliente que lista várias unidades físicas diferentes de propósito (ex: AMBEV)', () => {
    expect(unidadeDivergenteNoArquivo('DIADEMA ROTA, DIADEMA AS, LONDRINA ROTA, SALVADOR AS', 'AMBEV', unidades)).toBeUndefined()
  })

  it('não acusa quando nenhum item da lista resolve pra unidade nenhuma cadastrada', () => {
    expect(unidadeDivergenteNoArquivo('UNIDADE DESCONHECIDA', 'SALVADOR', unidades)).toBeUndefined()
  })
})
