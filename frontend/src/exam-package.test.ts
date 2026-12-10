import { describe, expect, it } from 'vitest';
import { maxPackageBytes, packageSizeProblem, readPackage, readPackageFile } from './exam-package';
import { packageText } from '../test/exam-fixtures';

const bytes = (text: string) => new TextEncoder().encode(text).buffer;

describe('leitura local do pacote', () => {
  it('resume o pacote sem alterar o texto que será enviado', () => {
    const text = packageText();
    expect(readPackage(bytes(text))).toEqual({
      ok: true,
      text,
      preview: {
        title: 'Prova objetiva sintética de exemplo',
        contest: 'Concurso Exemplo 01/2026',
        board: 'Banca Fictícia',
        year: 2026,
        role: 'Auxiliar Administrativo',
        answerKeySource: 'UNOFFICIAL',
        answerKeyNote: 'Exemplo sintético.',
        questions: 5,
        images: 0,
      },
    });
  });

  it('recusa no cliente arquivo vazio ou acima de 12 MiB, antes de ler', () => {
    expect(packageSizeProblem(0)).toMatch(/vazio/);
    expect(packageSizeProblem(maxPackageBytes)).toBeNull();
    expect(packageSizeProblem(maxPackageBytes + 1)).toMatch(/12,0 MiB e o limite é 12 MiB/);
  });

  it.each([
    ['UTF-8 inválido', new Uint8Array([0x7b, 0xff, 0x7d]).buffer, /UTF-8 válido/],
    ['BOM preservado', bytes('﻿' + packageText()), /JSON válido/],
    ['JSON quebrado', bytes('{"format":'), /JSON válido/],
    ['outro formato', bytes(JSON.stringify({ format: 'taken-exam-package/v2' })), /taken-exam-package\/v1/],
    ['metadados ausentes', bytes(packageText({ title: '' })), /taken-exam-package\/v1/],
    ['origem desconhecida', bytes(packageText({ answerKeySource: 'OFICIAL' })), /taken-exam-package\/v1/],
  ])('recusa %s sem enviar', (_name, input, message) => {
    const reading = readPackage(input);
    expect(reading.ok).toBe(false);
    expect(!reading.ok && reading.message).toMatch(message);
  });

  it('lê o arquivo com FileReader', async () => {
    const file = new File([packageText()], 'pacote.json', { type: 'application/json' });
    const reading = await readPackageFile(file).result;
    expect(reading.ok && reading.preview.questions).toBe(5);
  });
});
