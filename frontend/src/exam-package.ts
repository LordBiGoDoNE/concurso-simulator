// Leitura local do pacote taken-exam-package/v1 antes do envio: limite de tamanho, UTF-8 estrito e um resumo
// para a pessoa conferir. A validação completa é do servidor; aqui só se lê o que o resumo mostra.
import { isObject } from './contract';
import { answerKeySources, type AnswerKeySource } from './exam-diagnosis-api';

/** Mesmo limite do corpo no servidor (12 MiB). */
export const maxPackageBytes = 12 * 1024 * 1024;
export const packageFormat = 'taken-exam-package/v1';

export interface PackagePreview {
  title: string;
  contest: string;
  board: string;
  year: number;
  role: string;
  answerKeySource: AnswerKeySource;
  answerKeyNote: string | null;
  questions: number;
  /** Fotos das páginas da prova enviadas no pacote. */
  photos: number;
}
export type PackageReading = { ok: true; text: string; preview: PackagePreview } | { ok: false; message: string };

export const formatMiB = (bytes: number) =>
  (bytes / (1024 * 1024)).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Recusa no cliente acima do limite, sem ler o arquivo. */
export function packageSizeProblem(size: number): string | null {
  if (size === 0) return 'O arquivo está vazio. Escolha o pacote .json gerado pela skill.';
  if (size > maxPackageBytes)
    return `O arquivo tem ${formatMiB(size)} MiB e o limite é 12 MiB. Reduza as fotos das páginas com a skill e gere o pacote de novo. Nada foi enviado.`;
  return null;
}

const notPackage =
  'O arquivo não parece um pacote taken-exam-package/v1 completo. Gere-o de novo com a skill e rode o validate antes de importar. Nada foi enviado.';
const shortText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;

/** Decodifica os bytes como UTF-8 estrito (BOM preservado, para o servidor recusar como o script) e resume. */
export function readPackage(bytes: ArrayBuffer): PackageReading {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      message: 'O arquivo não está em UTF-8 válido. Gere o pacote de novo com a skill. Nada foi enviado.',
    };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {
      ok: false,
      message: 'O arquivo não é um JSON válido (confira também se não começa com BOM). Nada foi enviado.',
    };
  }
  if (!isObject(value) || Array.isArray(value) || value.format !== packageFormat)
    return { ok: false, message: notPackage };
  const exam = value.exam;
  if (
    !isObject(exam) ||
    ![exam.title, exam.contest, exam.board, exam.role].every(shortText) ||
    !Number.isSafeInteger(exam.year) ||
    !answerKeySources.includes(exam.answerKeySource as AnswerKeySource) ||
    (exam.answerKeyNote !== undefined && typeof exam.answerKeyNote !== 'string') ||
    !Array.isArray(value.questions) ||
    !Array.isArray(value.images)
  )
    return { ok: false, message: notPackage };
  return {
    ok: true,
    text,
    preview: {
      title: exam.title as string,
      contest: exam.contest as string,
      board: exam.board as string,
      year: exam.year as number,
      role: exam.role as string,
      answerKeySource: exam.answerKeySource as AnswerKeySource,
      answerKeyNote: typeof exam.answerKeyNote === 'string' ? exam.answerKeyNote : null,
      questions: value.questions.length,
      photos: value.images.length,
    },
  };
}

/** Lê o arquivo com FileReader; `abort` interrompe a leitura (troca de arquivo ou desmontagem). */
export function readPackageFile(file: File): { result: Promise<PackageReading>; abort: () => void } {
  const reader = new FileReader();
  const result = new Promise<PackageReading>((resolve, reject) => {
    reader.onload = () =>
      reader.result !== null && typeof reader.result !== 'string'
        ? resolve(readPackage(reader.result))
        : resolve({ ok: false, message: notPackage });
    reader.onerror = () => resolve({ ok: false, message: 'Não foi possível ler o arquivo. Escolha-o de novo.' });
    reader.onabort = () => reject(new DOMException('Leitura interrompida', 'AbortError'));
  });
  reader.readAsArrayBuffer(file);
  return { result, abort: () => reader.abort() };
}
