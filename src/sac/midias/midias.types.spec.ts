import { classificarTipo, extensaoPorMime, tipoPermitido } from './midias.types';

describe('midias.types', () => {
  it('PDF pelo mime é aceito', () => {
    expect(classificarTipo('application/pdf', 'nota')).toBe('pdf');
    expect(tipoPermitido('pdf')).toBe(true);
  });

  it('PDF pela extensão (mime genérico) é aceito', () => {
    const tipo = classificarTipo('application/octet-stream', 'Nota Fiscal.PDF');
    expect(tipo).toBe('pdf');
    expect(tipoPermitido(tipo)).toBe(true);
  });

  it('.exe é recusado', () => {
    const tipo = classificarTipo('application/x-msdownload', 'setup.exe');
    expect(tipo).toBe('arquivo');
    expect(tipoPermitido(tipo)).toBe(false);
  });

  it.each([
    ['image/jpeg', 'foto.jpg', 'imagem'],
    ['audio/ogg', 'audio.ogg', 'audio'],
    ['video/mp4', 'video.mp4', 'video'],
    ['', 'foto.png', 'imagem'],
    ['', 'clip.mov', 'video'],
  ])('%s %s continua %s', (mime, nome, esperado) => {
    const tipo = classificarTipo(mime, nome);
    expect(tipo).toBe(esperado);
    expect(tipoPermitido(tipo)).toBe(true);
  });

  it('extensão padrão do PDF', () => {
    expect(extensaoPorMime('application/pdf')).toBe('pdf');
  });
});
