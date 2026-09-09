import type { Catalogo } from './common/avisos/avisos-client';

/**
 * O QUE O SAC-SERVICE EMITE — catálogo sincronizado no boot com o
 * avisos-service (regra nova nasce inativa; liga-se em /avisos/config).
 * Seed com as regras já ativas: avisos-service/sql/003_seed_regras_sac.sql.
 *
 * Dois fatos do quadro Kanban (sac_kanban):
 *  - kanban.criado      → setor Sac (quem atende) sabe que chegou solicitação nova.
 *  - kanban.finalizado  → quem abriu o card (`quemCriou` = nome do usuário logado,
 *                         resolvido para os ids em sis_usuarios) sabe que concluiu.
 *
 * Régua: só sino + mural. Nada aqui exige ação imediata a ponto de balão no
 * Windows (desktop); o link já abre o quadro.
 */
export const CATALOGO_SAC: Catalogo = {
  'kanban.criado': {
    descricao: 'Nova solicitação aberta no quadro do SAC.',
    titulo: 'Nova solicitação SAC: {titulo}',
    corpo: 'Cliente: {cliente} · aberta por {quemCriou}',
    link: '/sac/kanban',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'setor', valor: 'Sac' },
    agrupar: true,
  },
  'kanban.finalizado': {
    descricao: 'Solicitação do SAC concluída — avisa quem abriu o card.',
    titulo: 'Solicitação concluída: {titulo}',
    corpo: 'Cliente: {cliente} · Solução: {solucao}',
    link: '/sac/kanban',
    canais: ['badge', 'mural'],
    prioridade: 'normal',
    alvo: { tipo: 'usuario' },
    agrupar: true,
  },
};
