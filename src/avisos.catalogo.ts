import type { Catalogo } from './common/avisos/avisos-client';

/**
 * O QUE O SAC-SERVICE EMITE — catálogo sincronizado no boot com o
 * avisos-service (regra nova nasce inativa; liga-se em /avisos/config).
 * Seed com as regras já ativas: avisos-service/sql/003_seed_regras_sac.sql.
 *
 * Fatos dos atendimentos do SAC (sac_kanban):
 *  - kanban.criado      → setor Sac (quem atende) sabe que chegou atendimento novo.
 *  - kanban.finalizado  → quem abriu o atendimento (`quemCriou` = nome do usuário logado,
 *                         resolvido para os ids em sis_usuarios) sabe que concluiu.
 *  - kanban.postagem.quem_abriu → postagem na linha do tempo feita por outra pessoa
 *                         avisa quem abriu o atendimento.
 *  - kanban.postagem.sac → postagem de quem abriu avisa o setor Sac.
 *  Movimento de etapa na linha do tempo não avisa.
 *
 * Régua: só sino + mural. Nada aqui exige ação imediata a ponto de balão no
 * Windows (desktop); o link já abre a lista de atendimentos.
 */
export const CATALOGO_SAC: Catalogo = {
  'kanban.criado': {
    descricao: 'Novo atendimento aberto no SAC.',
    titulo: 'Novo atendimento SAC: {titulo}',
    corpo: 'Cliente: {cliente} · aberto por {quemCriou}',
    link: '/sac/atendimentos',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'setor', valor: 'Sac' },
    agrupar: true,
  },
  'kanban.finalizado': {
    descricao: 'Atendimento do SAC concluído — avisa quem abriu o atendimento.',
    titulo: 'Atendimento concluído: {titulo}',
    corpo: 'Cliente: {cliente} · Solução: {solucao}',
    link: '/sac/atendimentos',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'usuario' },
    agrupar: true,
  },
  'kanban.postagem.quem_abriu': {
    descricao: 'Nova postagem na linha do tempo — avisa quem abriu o atendimento.',
    titulo: 'Nova atualização: {titulo}',
    corpo: '{autor}: {texto}',
    link: '/sac/atendimentos',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'usuario' },
  },
  'kanban.postagem.sac': {
    descricao: 'Quem abriu o atendimento postou na linha do tempo — avisa o setor Sac.',
    titulo: 'Nova atualização: {titulo}',
    corpo: '{autor}: {texto}',
    link: '/sac/atendimentos',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'setor', valor: 'Sac' },
  },
};
